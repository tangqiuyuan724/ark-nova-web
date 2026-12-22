// 方舟的房间：一局游戏一个房间（从大创的 rooms/GameRoom.ts 搬过来改的，《实现计划-M3-联机上线》第 3 节）。
// 服务器说了算：客户端只发"我想做什么"，服务器用引擎检查、执行，先存档，再把新局面发出去。
//
// 和大创最大的不同：**按座位发**（计划 2.2 节）。大创所有人收同一份局面；方舟每一步给每个人发一份他自己的：
//   座位上的人：toPlayerView(局面, 自己的座位)，这一步的事件、指令也按他过滤
//   旁观的人：  toPlayerView(局面, null)，谁的手牌都看不到
// 随机数状态、牌库顺序、别人的手牌和终局计分卡永远不出服务器。
//
// 去掉了大创才有的：派系、轮抽、DIY、自制派系、地图选择、开局摆放替电脑放、电脑的开关和强度。
import { randomBytes, randomUUID } from "node:crypto";
import {
    applyMove,
    createGame,
    eventsForViewer,
    getLegalMoves,
    MAP_IDS,
    moveForViewer,
    pickRandomMove,
    seatsToAct,
    toPlayerView,
    validateMove,
    validateUndo,
    type GameEvent,
    type GameState,
    type Move,
    type PlayerCount,
    type RuleError,
    type Seat,
    type SetupOptions,
} from "@ark/engine";
import { Client, CloseCode, Room, validate, type Delayed } from "colyseus";
import z from "zod";
import { accounts } from "../accounts/accountStore.js";
import { forgetOutcomes } from "../admin.js";
import { MoveSchema } from "./moveSchema.js";
import { replay } from "./replay.js";
import { PlayerMeta, RoomMeta, SpectatorMeta } from "./schema/RoomMeta.js";
import { MAX_SAVED_GAMES, store, type SavedSeat } from "./store.js";

/** 一局最多几个人 */
export const MAX_PLAYERS = 4;
/** 断线以后保留多少秒让网页自动重连。超过了也没关系，还能凭账户回来 */
const RECONNECT_SECONDS = 60;
/**
 * 同一个座位在别的窗口打开了：旧连接被请出去时收到的关闭代码。
 * 前端看到它就知道"不是断线，是座位在别的窗口打开了"，不要自动重连（不然两个窗口会来回抢）
 */
export const SEAT_TAKEN = 4100;
/** 一个房间最多几个人旁观。管理员不占这个数 */
export const MAX_SPECTATORS = 20;
/** 房主关了旁观，正在看的人被请出去时收到的关闭代码。前端看到它不要自动回来 */
export const SPECTATE_OFF = 4101;
/** 座位上的真人都离开了，旁观的人被请出去时收到的关闭代码（房间跟着就关了） */
export const ROOM_EMPTY = 4102;
/** 电脑玩家在 RoomMeta.players 里的键：bot-编号（人的键是 sessionId，不会和它重复） */
const BOT_KEY = "bot-";
/** 电脑玩家的名字：电脑 1、电脑 2…… */
const BOT_NAME = "电脑";
/** 电脑每一步之前等多少毫秒：慢 / 中 / 快 */
const BOT_DELAY: Record<BotSpeed, number> = { slow: 1500, normal: 800, fast: 200 };
type BotSpeed = "slow" | "normal" | "fast";

/** 这个服务器上现在开着的房间：房间码 → 房间。同一时间、同一个房间码只能有一个房间 */
const liveRooms = new Map<string, GameRoom>();

/** 这一局的房间现在开着吗（开着的局不能删） */
export function isLive(code: string): boolean {
    return liveRooms.has(code);
}

/** 只保留最近 MAX_SAVED_GAMES 局存档，跳过当前仍开着的房间 */
function pruneOldGames(): void {
    try {
        const removed = store.pruneGames(MAX_SAVED_GAMES, new Set(liveRooms.keys()));
        if (removed.length > 0) forgetOutcomes(removed);
    } catch (e) {
        console.error("清理旧对局出错", e);
    }
}

/** 首页"正在进行的对局"里的一局 */
export interface LobbyGame {
    code: string;
    /** 走了几步 */
    steps: number;
    /** 座位上的人，按座位号排 */
    players: { seat: Seat; nickname: string; bot: boolean; connected: boolean }[];
    /** 现在该谁做事 */
    acting: Seat[];
    /** 几个人在看 */
    spectators: number;
    /** 允许旁观吗。不允许的，只有管理员和座位上的人自己看得到这一行 */
    allowSpectate: boolean;
    /** 看的这个人在这一局有座位（按钮是"回到房间"） */
    mine: boolean;
}

/**
 * 现在开着、正在打的对局（首页"正在进行的对局"）：最近有人走的排前面。
 * 只列开了局、没打完、没弃局、座位上至少有一个真人在线的。不让旁观的局只有管理员和座位上的人自己看得到
 */
export function lobbyGames(viewer: { id: string; admin: boolean }): LobbyGame[] {
    return [...liveRooms.values()]
        .map((room) => ({ room, game: room.lobbyInfo(viewer.id) }))
        .filter((x): x is { room: GameRoom; game: LobbyGame } => x.game !== null && (x.game.allowSpectate || x.game.mine || viewer.admin))
        .sort((a, b) => b.room.lastActivity - a.room.lastActivity)
        .map((x) => x.game);
}

/**
 * 创建房间时的参数：
 * resume 是要重建的房间码（服务器重启、所有人都离开以后，凭存档把这一局建回来）；
 * bot 是"和电脑打"：建好房间先坐一个电脑
 */
const CreateOptions = z.object({
    resume: z.string().regex(/^[A-Z2-9]{5}$/).optional(),
    bot: z.boolean().optional(),
    // 重建房间时看是谁要建：这一局座位上的人才能把房间建回来。和加入时带的是同一份参数
    seatToken: z.string().max(64).optional(),
    session: z.string().max(200).optional(),
});

/**
 * 加入时带的参数（照大创）。
 * session：登录的会话令牌。放在加入的参数里（走请求体），不放在连接地址里。**坐下、旁观都要登录**（你 12-17 定的）。
 *   这个账户在这一局有座位，哪台设备都回到那个座位。
 * seatToken：浏览器自己生成的一串随机字符，存档里座位靠它对上号；没带就服务器生成
 * spectate：旁观，有空座位也不坐。不写的话：能坐就坐，坐不了（开局了、满了）就旁观
 */
const JoinOptions = z.object({
    seatToken: z.string().min(16).max(64).optional(),
    session: z.string().max(200).optional(),
    spectate: z.boolean().optional(),
});

/** 房主开局时选：推广牌（默认不加）、地图（M5-6：都用同一张 map / 每人开局后自己选 chooseMaps / 随机发 randomMaps；maps 是直接给每人一张）、电脑走得多快、允不允许旁观 */
const MapId = z.string().refine((id) => MAP_IDS.includes(id));
const StartMessage = z.object({
    promo: z.boolean().optional(),
    /** 海洋世界扩展（M7） */
    marine: z.boolean().optional(),
    variantCards: z.boolean().optional(),
    map: MapId.optional(),
    maps: z.array(MapId).max(4).optional(),
    randomMaps: z.boolean().optional(),
    chooseMaps: z.boolean().optional(),
    botSpeed: z.enum(["slow", "normal", "fast"]).optional(),
    allowSpectate: z.boolean().optional(),
});

/** 房主开、关旁观：开局前、开局后都能改 */
const SetSpectateMessage = z.object({ allow: z.boolean() });

/** 房主加一个电脑：不用带什么 */
const AddBotMessage = z.object({}).optional();

/** 房主移走一个电脑：它坐的座位号 */
const RemoveBotMessage = z.object({ seat: z.number().int().min(0) });

/** "move" 的消息：指令 + 客户端看到的局面版本号 */
const MoveMessage = z.object({
    move: MoveSchema,
    version: z.number().int().min(0),
});

/** "undo" 的消息：客户端看到的局面版本号。撤销的是这个版本的最后一步 */
const UndoMessage = z.object({ version: z.number().int().min(0) });

/** 房间聊天：单条最多 200 字，房间里保留最近 100 条（不进存档） */
export const MAX_CHAT_LENGTH = 200;
const MAX_CHAT = 100;
const CHAT_COOLDOWN_MS = 300;
const ChatMessage = z.object({ text: z.string().trim().min(1).max(MAX_CHAT_LENGTH) });

export interface ChatItem {
    id: number;
    name: string;
    /** 座位号；旁观者为 null */
    seat: Seat | null;
    text: string;
    at: number;
}

/** 执行过的一步：谁、什么指令、引擎说发生了什么。前端拿来写日志 */
export interface LoggedStep {
    seat: Seat;
    move: Move;
    events: GameEvent[];
}

/**
 * 每执行一步给每个人发一次（按座位过滤过的）：新的局面和刚执行的那一步。开局那一次 step 是 null。
 * you：收到的人坐哪个座位；旁观的人是 null
 */
export interface Snapshot {
    state: GameState;
    step: LoggedStep | null;
    you: Seat | null;
}

/** 撤销以后给每个人发一次：退回去以后的局面。前端把日志的最后一步去掉 */
export interface Undone {
    state: GameState;
}

/** "sync" 的回复：现在的局面（还没开局是 null）、从开局到现在的每一步（都按这个人过滤过），他坐哪个座位，以及最近聊天 */
export interface SyncReply {
    state: GameState | null;
    steps: LoggedStep[];
    you: Seat | null;
    chat: ChatItem[];
}

/** 一步按座位过滤：别人留了、弃了哪几张，抽到的是什么，都换成看不到的 */
export function stepForViewer(step: LoggedStep, viewer: Seat | null): LoggedStep {
    return { seat: step.seat, move: moveForViewer(step.move, step.seat, viewer), events: eventsForViewer(step.events, viewer) };
}

// 生成 5 位房间码（去掉了容易看错的 I、O、0、1）。不能和开着的房间、存档里的重复
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function makeRoomCode(): string {
    let code: string;
    do {
        code = "";
        for (let i = 0; i < 5; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    } while (liveRooms.has(code) || store.has(code));
    return code;
}

export class GameRoom extends Room<{ state: RoomMeta }> {
    /** 测试用：不是 null 时电脑每一步都等这么多毫秒，不看房主选的速度。测试里改成 0 */
    static botDelayMs: number | null = null;
    // 4 个座位，再给断线的人留 4 个名额（断线的人在等重连的时候也占一个名额，房间满了会被自动锁上）。
    // 旁观的人另算：最多 20 个，再给管理员留 2 个。座位和旁观各有几个人由房间自己数（onJoin）
    maxClients = MAX_PLAYERS * 2 + MAX_SPECTATORS + 2;
    state = new RoomMeta();
    /** 最近一次有人走（或者开局、重建）是什么时候。首页"正在进行的对局"按它排 */
    lastActivity = Date.now();

    private game: GameState | null = null;
    /** 从开局到现在执行过的每一步（完整的，发出去之前按座位过滤） */
    private steps: LoggedStep[] = [];
    /** 座位令牌 → 现在坐在这个座位上的 sessionId。只存在服务器上，不同步给客户端 */
    private tokens = new Map<string, string>();
    /** 座位令牌 → 坐下的账户编号 */
    private seatAccounts = new Map<string, string>();
    /** 等着让电脑走下一步的计时器；没有在等是 null */
    private botTimer: Delayed | null = null;
    /** 旁观的人：sessionId → 是哪个账户、是不是管理员。名字在 state.spectators 里（同步给大家看） */
    private watchers = new Map<string, { accountId: string; admin: boolean }>();
    /** 刚被请出去、连接还没关完的旁观的人（onDrop、onLeave 里认出来，不当成玩家掉线） */
    private leaving = new Set<string>();
    /** 房间聊天记录（只在内存里留最近 100 条） */
    private chat: ChatItem[] = [];
    private chatSeq = 0;
    private lastChatAt = new Map<string, number>();

    messages = {
        // 房主开始游戏
        start: validate(StartMessage, (client, msg, ctx) => {
            if (client.sessionId !== this.state.hostSessionId) return ctx.reject("not-host");
            if (this.state.phase !== "waiting") return ctx.reject("already-started");
            if (this.state.players.size < 2) return ctx.reject("need-2-players");
            this.state.botSpeed = msg.botSpeed ?? "normal";
            if (msg.allowSpectate !== undefined) this.setAllowSpectate(msg.allowSpectate);

            // 等人的时候有人走了，座位号会有空当（比如 0、2）。引擎要求座位号是 0、1、2……，重新排一遍
            [...this.state.players.values()]
                .sort((a, b) => a.seat - b.seat)
                .forEach((player, i) => (player.seat = i));

            // 推广牌没勾就不写，和本地试玩一样
            // 每人一张的：按座位顺序（排过号的），张数要和人数一样
            if (msg.maps !== undefined && msg.maps.length !== this.state.players.size) return ctx.reject("bad-maps");
            const options: SetupOptions = {
                playerCount: this.state.players.size as PlayerCount,
                ...(msg.promo === true ? { promo: true } : {}),
                ...(msg.marine === true ? { marine: true } : {}),
                ...(msg.variantCards === true ? { variantCards: true } : {}),
                ...(msg.chooseMaps === true ? { chooseMaps: true } : msg.randomMaps === true ? { randomMaps: true } : msg.maps !== undefined ? { maps: msg.maps } : msg.map !== undefined && msg.map !== "mA" ? { map: msg.map } : {}),
            };
            const seed = randomUUID(); // 种子随机生成，存进存档，重放时用同一个
            const game = createGame(options, seed);
            // 先存档，存成功了才算开局
            try {
                store.createGame(this.roomId, options, seed, this.savedSeats(), this.state.allowSpectate);
            } catch (e) {
                console.error(e);
                return ctx.reject("save-failed");
            }
            pruneOldGames();
            this.game = game;
            this.state.phase = "playing";
            this.lastActivity = Date.now();
            this.syncMeta();
            this.sendViews(null);
            this.scheduleBot();
            return { ok: true };
        }),

        // 房主开、关旁观。开局前只记在房间里（开局时存档）；开局后马上写进存档
        setSpectate: validate(SetSpectateMessage, (client, msg, ctx) => {
            if (client.sessionId !== this.state.hostSessionId) return ctx.reject("not-host");
            if (msg.allow !== this.state.allowSpectate && this.state.phase !== "waiting") {
                try {
                    store.setAllowSpectate(this.roomId, msg.allow);
                } catch (e) {
                    console.error(e);
                    return ctx.reject("save-failed");
                }
            }
            this.setAllowSpectate(msg.allow);
            return { ok: true };
        }),

        // 房主加一个电脑（随机走，你 12-17 定的）：坐在第一个空座位上。只能在开局前
        addBot: validate(AddBotMessage, (client, _msg, ctx) => {
            if (client.sessionId !== this.state.hostSessionId) return ctx.reject("not-host");
            if (this.state.phase !== "waiting") return ctx.reject("already-started");
            if (this.state.players.size >= MAX_PLAYERS) return ctx.reject("room-full");
            this.addBot(this.nextFreeSeat());
            return { ok: true };
        }),

        // 房主移走一个电脑。只能在开局前
        removeBot: validate(RemoveBotMessage, (client, msg, ctx) => {
            if (client.sessionId !== this.state.hostSessionId) return ctx.reject("not-host");
            if (this.state.phase !== "waiting") return ctx.reject("already-started");
            const key = this.botKeyAt(msg.seat);
            if (key === undefined) return ctx.reject("not-a-bot");
            this.state.players.delete(key);
            return { ok: true };
        }),

        // 玩家的指令。validate() 先用 zod 检查格式，格式不对直接拒绝，不会进到这里
        move: validate(MoveMessage, (client, msg, ctx) => {
            if (!this.game) return ctx.reject("not-started");
            const player = this.state.players.get(client.sessionId);
            if (!player) return ctx.reject("not-seated");
            const error = this.staleCheck(player.seat, msg.version) ?? this.play(player.seat, msg.move);
            if (error) return ctx.reject(error);
            return { version: this.game.version };
        }),

        // 撤销自己走的最后一步（规矩见引擎的 undo.ts）
        undo: validate(UndoMessage, (client, msg, ctx) => {
            if (!this.game) return ctx.reject("not-started");
            const player = this.state.players.get(client.sessionId);
            if (!player) return ctx.reject("not-seated");
            if (msg.version !== this.game.version) return ctx.reject("stale-version");

            const error = validateUndo(this.game, player.seat, this.steps.at(-1));
            if (error) return ctx.reject(error);

            // 先从存档里删掉最后一步，删成功了再用存档重放出撤销以后的局面
            try {
                store.removeLastMove(this.roomId, this.game.version);
            } catch (e) {
                console.error(e);
                return ctx.reject("save-failed");
            }
            const { state, steps } = replay(store.load(this.roomId)!);
            this.game = state;
            this.steps = steps;
            this.syncMeta();
            for (const c of this.clients) c.send("undone", { state: toPlayerView(state, this.viewerOf(c.sessionId)) } satisfies Undone);
            this.scheduleBot();
            return { version: state.version };
        }),

        // 房间聊天（开局前、开局后、旁观都能发）
        chat: validate(ChatMessage, (client, msg, ctx) => {
            const player = this.state.players.get(client.sessionId);
            const spec = this.state.spectators.get(client.sessionId);
            if (!player && !spec) return ctx.reject("not-in-room");
            const now = Date.now();
            const prev = this.lastChatAt.get(client.sessionId) ?? 0;
            if (now - prev < CHAT_COOLDOWN_MS) return ctx.reject("too-fast");
            this.lastChatAt.set(client.sessionId, now);
            const item: ChatItem = {
                id: ++this.chatSeq,
                name: player?.nickname ?? spec!.nickname,
                seat: player ? (player.seat as Seat) : null,
                text: msg.text,
                at: now,
            };
            this.chat.push(item);
            if (this.chat.length > MAX_CHAT) this.chat.shift();
            this.broadcast("chat", item);
            return { ok: true };
        }),

        // 客户端加入、重连以后用它拿到现在的局面和全部日志（都按他过滤过）
        sync: (client: Client): SyncReply => {
            const you = this.viewerOf(client.sessionId);
            return {
                state: this.game ? toPlayerView(this.game, you) : null,
                steps: this.steps.map((s) => stepForViewer(s, you)),
                you,
                chat: [...this.chat],
            };
        },
    };

    onCreate(options: unknown) {
        const { resume, bot, seatToken, session } = CreateOptions.parse(options ?? {});
        if (resume !== undefined) {
            this.resume(resume, { seatToken, session });
        } else {
            this.roomId = makeRoomCode();
            // 和电脑打：电脑先坐在 1 号座位，创建的人进来坐 0 号
            if (bot === true) this.addBot(1);
        }
        liveRooms.set(this.roomId, this);
    }

    onDispose() {
        if (liveRooms.get(this.roomId) === this) liveRooms.delete(this.roomId);
        pruneOldGames();
    }

    /**
     * 用存档把这一局建回来：局面用种子和指令重放；座位都在，所有人先算离线，
     * 每个座位先用一个假的 sessionId 占着，等这个人回来（onJoin → takeOverSeat）
     */
    private resume(code: string, by: { seatToken?: string; session?: string }) {
        if (liveRooms.has(code)) throw new Error("room-exists"); // 别人已经建回来了，直接加入就行
        const saved = store.load(code);
        if (saved === null) throw new Error("not-found");
        if (store.abandonedAt(code) !== null) throw new Error("abandoned");
        // 只有这一局座位上的人能把房间建回来：凭账户，或者凭座位令牌
        const account = by.session === undefined ? null : accounts.sessionAccount(by.session);
        const seated =
            (account !== null && store.seatOf(code, account.id) !== null) ||
            (by.seatToken !== undefined && by.seatToken !== "" && saved.seats.some((s) => s.bot !== true && s.seatToken === by.seatToken));
        if (!seated) throw new Error("not-live");
        const { state, steps } = replay(saved);
        const owners = new Map(store.gamePlayers(code).map((p) => [p.seat, p.accountId]));
        this.roomId = code;
        this.game = state;
        this.steps = steps;
        for (const seat of saved.seats) {
            if (seat.bot === true) {
                this.addBot(seat.seat, seat.nickname);
                continue;
            }
            const player = new PlayerMeta();
            player.nickname = seat.nickname;
            player.seat = seat.seat;
            player.connected = false;
            const placeholder = `saved-seat-${seat.seat}`;
            this.state.players.set(placeholder, player);
            this.tokens.set(seat.seatToken, placeholder);
            // 座位归谁看 game_players（管理员指过的在那里），存档的座位里记的是开局那一刻的
            const accountId = owners.get(seat.seat) ?? null;
            if (accountId !== null) this.seatAccounts.set(seat.seatToken, accountId);
            if (seat.host === true) this.state.hostSessionId = placeholder;
        }
        this.state.phase = "playing";
        this.state.allowSpectate = store.allowSpectate(code);
        this.syncMeta();
        this.scheduleBot(); // 轮到电脑的时候存的档：建回来以后电脑接着走
        console.log(`房间 ${code} 从存档重建：${saved.moves.length} 步`);
    }

    onJoin(client: Client, options: unknown) {
        const { seatToken: given, session, spectate } = JoinOptions.parse(options ?? {}); // 不合法会抛错，加入失败
        // 坐下、旁观都要登录。带了令牌却认不出来（过期了、退出了、账户停用了）：让网页重新登录
        const account = session === undefined ? null : accounts.sessionAccount(session);
        if (account === null) throw new Error(session === undefined ? "login-required" : "login-expired");

        // 1. 这个账户在这一局有座位：回到那个座位（哪台设备都行；别的设备上开着的那个被请出去）
        const token = this.tokenOfAccount(account.id);
        if (token !== undefined) {
            this.takeOverSeat(client, token, this.tokens.get(token)!);
            return;
        }

        // 2. 旁观：点了"旁观"进来的；或者坐不了（开局了、满了）。不占座位
        if (spectate === true || this.state.phase !== "waiting" || this.state.players.size >= MAX_PLAYERS) {
            this.addSpectator(client, account, spectate !== true && this.state.phase === "waiting" ? "room-full" : "no-spectate");
            return;
        }

        // 3. 新坐下：只能在开局前
        let seatToken = given ?? randomBytes(24).toString("hex");
        while (this.tokens.has(seatToken)) seatToken = randomBytes(24).toString("hex");
        const player = new PlayerMeta();
        player.nickname = account.nickname;
        player.seat = this.nextFreeSeat();
        this.state.players.set(client.sessionId, player);
        this.tokens.set(seatToken, client.sessionId);
        this.seatAccounts.set(seatToken, account.id);
        if (!this.state.hostSessionId) this.state.hostSessionId = client.sessionId;
        console.log(`${account.nickname} 加入房间 ${this.roomId}，座位 ${player.seat}`);
    }

    // 非主动断线（网络抖动、合上笔记本、刷新页面……）
    onDrop(client: Client, _code: CloseCode) {
        // 旁观的人断线不留名额（接着就会走到 onLeave），回来重新进
        if (this.watchers.has(client.sessionId) || this.leaving.has(client.sessionId)) return;
        const player = this.state.players.get(client.sessionId);
        if (player) player.connected = false;
        this.allowReconnection(client, RECONNECT_SECONDS).catch(() => {});
    }

    onReconnect(client: Client) {
        const player = this.state.players.get(client.sessionId);
        // 断线的这段时间里，座位已经被同一个账户的新连接接走了：这个旧连接不要了
        if (!player) {
            client.leave(SEAT_TAKEN);
            return;
        }
        player.connected = true;
    }

    // 真正离开（主动离开，或者重连超时）
    onLeave(client: Client, _code: CloseCode) {
        if (this.leaving.delete(client.sessionId)) return;
        if (this.watchers.delete(client.sessionId)) {
            this.state.spectators.delete(client.sessionId);
            return;
        }
        const player = this.state.players.get(client.sessionId);
        if (!player) return; // 座位已经被同一个账户的新连接接走了

        if (this.state.phase === "waiting") {
            // 开局前走了：让出座位，令牌作废
            this.state.players.delete(client.sessionId);
            for (const [token, sessionId] of this.tokens) {
                if (sessionId === client.sessionId) {
                    this.tokens.delete(token);
                    this.seatAccounts.delete(token);
                }
            }
            if (this.state.hostSessionId === client.sessionId) {
                // 房主走了，把房主交给剩下的第一个人（电脑不能当房主）
                const first = [...this.state.players.keys()].find((id) => !id.startsWith(BOT_KEY));
                this.state.hostSessionId = first ?? "";
            }
        } else {
            // 开局后：保留座位，等这个人回来
            player.connected = false;
        }
        this.dismissIfNobodySeated();
    }

    // ---------- 旁观 ----------

    /**
     * 进来旁观：不占座位，只能看（发指令会被拒绝：他不在座位上），看到的是公开信息。
     * 房主关了旁观就进不来，管理员除外；最多 MAX_SPECTATORS 个，管理员不占这个数。
     * 同一个账户再开一个窗口来看：旧的那个请出去（一个账户只占一个名额）
     */
    private addSpectator(client: Client, account: { id: string; nickname: string; admin: boolean }, refused: "room-full" | "no-spectate") {
        if (!this.state.allowSpectate && !account.admin) throw new Error(refused);
        for (const [sessionId, w] of this.watchers) {
            if (w.accountId === account.id) this.dismiss(sessionId, SEAT_TAKEN);
        }
        const others = [...this.watchers.values()].filter((w) => !w.admin).length;
        if (!account.admin && others >= MAX_SPECTATORS) throw new Error("spectators-full");
        const spectator = new SpectatorMeta();
        spectator.nickname = account.nickname;
        this.watchers.set(client.sessionId, { accountId: account.id, admin: account.admin });
        this.state.spectators.set(client.sessionId, spectator);
        console.log(`${account.nickname} 进房间 ${this.roomId} 旁观`);
    }

    /** 开、关旁观。关掉时正在看的人请出去（管理员留着） */
    private setAllowSpectate(allow: boolean) {
        this.state.allowSpectate = allow;
        if (allow) return;
        for (const [sessionId, w] of this.watchers) {
            if (!w.admin) this.dismiss(sessionId, SPECTATE_OFF);
        }
    }

    /** 座位上有没有真人在线 */
    private anyoneSeated(): boolean {
        return [...this.state.players.values()].some((p) => !p.bot && p.connected);
    }

    /**
     * 座位上的真人都走了（离开了、掉线太久）：旁观的人也请出去，房间跟着就关了。
     * 不然只要有一个人开着旁观的页面，这个没人在打的房间就一直关不掉
     */
    private dismissIfNobodySeated() {
        if (this.anyoneSeated()) return;
        for (const sessionId of [...this.watchers.keys()]) this.dismiss(sessionId, ROOM_EMPTY);
    }

    /** 把一个旁观的人请出去：名单里马上去掉，连接带着 code 关上（前端看 code 知道为什么） */
    private dismiss(sessionId: string, code: number) {
        this.watchers.delete(sessionId);
        this.state.spectators.delete(sessionId);
        const client = this.clients.getById(sessionId);
        if (client === undefined) return;
        this.leaving.add(sessionId);
        client.leave(code);
    }

    /** 首页"正在进行的对局"里这一局的那一行；没开局、打完了、弃局了、座位上没有真人在线的不列，返回 null */
    lobbyInfo(accountId: string): LobbyGame | null {
        const game = this.game;
        if (game === null || this.state.phase !== "playing" || store.abandonedAt(this.roomId) !== null) return null;
        if (!this.anyoneSeated()) return null;
        const players = [...this.state.players.values()]
            .sort((a, b) => a.seat - b.seat)
            .map((p) => ({ seat: p.seat, nickname: p.nickname, bot: p.bot, connected: p.connected }));
        return {
            code: this.roomId,
            steps: game.version,
            players,
            acting: [...this.state.acting],
            spectators: this.state.spectators.size,
            allowSpectate: this.state.allowSpectate,
            mine: [...this.seatAccounts.values()].includes(accountId) || store.seatOf(this.roomId, accountId) !== null,
        };
    }

    /** 这个账户在这一局坐的座位的令牌；没坐是 undefined。房间里找不到再看存档（管理员指过的） */
    private tokenOfAccount(accountId: string): string | undefined {
        for (const [token, id] of this.seatAccounts) if (id === accountId && this.tokens.has(token)) return token;
        if (this.state.phase === "waiting") return undefined;
        const seat = store.seatOf(this.roomId, accountId);
        if (seat === null) return undefined;
        for (const [token, sessionId] of this.tokens) {
            if (this.state.players.get(sessionId)?.seat === seat) {
                this.seatAccounts.set(token, accountId);
                return token;
            }
        }
        return undefined;
    }

    /** 回到座位：座位从旧的 sessionId 挪到新的 sessionId 名下 */
    private takeOverSeat(client: Client, seatToken: string, oldSessionId: string) {
        const old = this.state.players.get(oldSessionId)!;
        const player = new PlayerMeta();
        player.nickname = old.nickname;
        player.seat = old.seat;
        player.connected = true;
        this.state.players.delete(oldSessionId);
        this.state.players.set(client.sessionId, player);
        this.tokens.set(seatToken, client.sessionId);
        // 房主回来了；或者房间是重建的、房主还没回来：第一个回来的人当房主
        if (this.state.hostSessionId === oldSessionId || !this.state.players.has(this.state.hostSessionId)) {
            this.state.hostSessionId = client.sessionId;
        }
        // 旧的连接还开着（比如另一个标签页开着同一个座位）：请它离开
        this.clients.getById(oldSessionId)?.leave(SEAT_TAKEN);
        console.log(`${player.nickname} 回到房间 ${this.roomId}，座位 ${player.seat}`);
    }

    /** 存档用：每个座位上是谁、令牌是什么、归哪个账户。电脑没有令牌，记一个 bot */
    private savedSeats(): SavedSeat[] {
        const seats: SavedSeat[] = [...this.tokens].map(([seatToken, sessionId]) => {
            const player = this.state.players.get(sessionId)!;
            const accountId = this.seatAccounts.get(seatToken);
            return {
                seat: player.seat,
                nickname: player.nickname,
                seatToken,
                ...(sessionId === this.state.hostSessionId ? { host: true } : {}),
                ...(accountId !== undefined ? { accountId } : {}),
            };
        });
        for (const bot of this.bots()) seats.push({ seat: bot.seat, nickname: bot.nickname, seatToken: "", bot: true });
        return seats.sort((a, b) => a.seat - b.seat);
    }

    private nextFreeSeat(): number {
        const taken = new Set([...this.state.players.values()].map((p) => p.seat));
        let seat = 0;
        while (taken.has(seat)) seat++;
        return seat;
    }

    /** 把局面里大家都要看的几样同步到 RoomMeta：版本号、现在该谁做事、打完了没有 */
    private syncMeta() {
        if (!this.game) return;
        this.state.version = this.game.version;
        const acting = this.game.phase === "ended" ? [] : seatsToAct(this.game);
        this.state.acting.splice(0, this.state.acting.length, ...acting);
        if (this.game.phase === "ended") this.state.phase = "ended";
    }

    /** 这个连接看到的是哪个座位：坐着的人是他的座位，旁观的人是 null */
    private viewerOf(sessionId: string): Seat | null {
        return this.state.players.get(sessionId)?.seat ?? null;
    }

    // ---------- 走一步（人和电脑都从这里走） ----------

    /**
     * 版本号对不上（这中间别人走了一步）：中间这几步里**有他自己走的**才退回（他是照着旧局面点的，比如手快点了两下）；
     * 全是别人走的，就在新局面上照样验、照样执行（计划第 3 节），大家同时做决定时不会互相挡
     */
    private staleCheck(seat: Seat, version: number): "stale-version" | null {
        const now = this.game!.version;
        if (version === now) return null;
        if (version > now) return "stale-version";
        const since = this.steps.slice(version);
        return since.some((s) => s.seat === seat) || since.length !== now - version ? "stale-version" : null;
    }

    /**
     * seat 走一步 move：引擎检查、执行，存档，按座位发出去。走不了返回拒绝原因，什么都不变。
     * 走完如果轮到电脑了，排上电脑的下一步
     */
    private play(seat: Seat, move: Move): RuleError | "save-failed" | null {
        const game = this.game!;
        const error = validateMove(game, seat, move);
        if (error) return error;

        const { state, events } = applyMove(game, seat, move);
        // 先存档，存成功了这一步才算数；存不了就当没发生过
        try {
            store.appendMove(this.roomId, state.version, seat, move);
        } catch (e) {
            console.error(e);
            return "save-failed";
        }
        const step: LoggedStep = { seat, move, events };
        this.game = state;
        this.lastActivity = Date.now();
        this.steps.push(step);
        this.syncMeta();
        this.sendViews(step);
        this.scheduleBot();
        return null;
    }

    /** 按座位发：每个连着的人收到他自己的那一份局面和这一步（计划 2.2 节） */
    private sendViews(step: LoggedStep | null) {
        if (!this.game) return;
        for (const client of this.clients) {
            const you = this.viewerOf(client.sessionId);
            const snapshot: Snapshot = {
                state: toPlayerView(this.game, you),
                step: step === null ? null : stepForViewer(step, you),
                you,
            };
            client.send("snapshot", snapshot);
        }
    }

    // ---------- 电脑玩家（房主加的，随机走，M1 那个） ----------

    /** 电脑坐到 seat 号座位上。电脑一直算在线，没有令牌。名字不给的话起"电脑 N" */
    private addBot(seat: Seat, nickname?: string) {
        const names = new Set(this.bots().map((b) => b.nickname));
        let n = 1;
        while (names.has(`${BOT_NAME} ${n}`)) n++;
        let k = 0;
        while (this.state.players.has(`${BOT_KEY}${k}`)) k++;
        const bot = new PlayerMeta();
        bot.nickname = nickname ?? `${BOT_NAME} ${n}`;
        bot.seat = seat;
        bot.bot = true;
        this.state.players.set(`${BOT_KEY}${k}`, bot);
    }

    /** 房间里所有的电脑 */
    private bots(): PlayerMeta[] {
        return [...this.state.players.values()].filter((p) => p.bot);
    }

    /** 坐在 seat 号座位上的电脑的键；那里不是电脑返回 undefined */
    private botKeyAt(seat: Seat): string | undefined {
        return [...this.state.players.entries()].find(([, p]) => p.bot && p.seat === seat)?.[0];
    }

    /**
     * 局面变了以后调用：该做事的人里有电脑，就过一会儿让第一个电脑走一步。
     * 几个电脑连着做事时，一个走完 play 里又调用这里，下一个接着走。
     * 先取消还没走的那一步：撤销以后局面变了，要重新看轮到谁
     */
    private scheduleBot() {
        this.botTimer?.clear();
        this.botTimer = null;
        if (!this.game || this.game.phase === "ended") return;
        // 轮到好几个电脑时挑一个真有指令能走的（12-18 14:13：挑到没指令的那个就停了，别的电脑也不走）
        const seat = [...this.state.acting].find((s) => this.botKeyAt(s) !== undefined && getLegalMoves(toPlayerView(this.game!, s), s).length > 0);
        if (seat === undefined) return;
        const delay = GameRoom.botDelayMs ?? BOT_DELAY[this.state.botSpeed as BotSpeed] ?? BOT_DELAY.normal;
        this.botTimer = this.clock.setTimeout(() => this.botMove(seat), delay);
    }

    /** 电脑走一步：从能走的指令里随机挑一条（引擎的 pickRandomMove）。电脑也只看自己座位的视图 */
    private botMove(seat: Seat) {
        this.botTimer = null;
        const view = toPlayerView(this.game!, seat);
        const moves = getLegalMoves(view, seat);
        if (moves.length === 0) {
            console.error(`房间 ${this.roomId}：轮到电脑，可是没有能走的指令`);
            return;
        }
        const error = this.play(seat, pickRandomMove(moves));
        // 存档失败：过一会儿再试一次；引擎不认（不应该发生）：打出来，不再试
        if (error === "save-failed") this.scheduleBot();
        else if (error) console.error(`房间 ${this.roomId}：电脑走的一步被拒绝了：${error}`);
    }
}

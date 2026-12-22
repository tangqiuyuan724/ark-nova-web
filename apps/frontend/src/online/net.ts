// 联机：所有和服务器打交道的代码都在这里（照大创的 net.ts 改的）。页面只读 useOnline、调用这里的函数。
//
// 局面怎么到网页：
//  - 加入、重连以后，发一个 "sync" 请求，拿到现在的局面和从开局到现在的每一步（日志）
//  - 之后每有人走一步，服务器给每个人发一次 "snapshot"：新局面（按座位过滤过的）+ 刚走的那一步
//  - 中间漏了（比如断线的时候别人走了几步），版本号对不上，就再 sync 一次
//  - 有人撤销了一步，服务器发 "undone"：退回去以后的局面，日志去掉最后一步
//
// 开了局以后，局面、日志放进桌面用的 store（local/localGame.ts 的 showOnline），桌面照本地试玩那样画；
// 桌面上点的指令、撤销、退出，通过 online 那几个函数回到这里发给服务器。
//
// 座位：要登录才能坐、才能看（你 12-17 定的）。服务器认账户：这个账户在这一局有座位，哪台设备打开都回到那个座位。
// 座位令牌（seatToken）是备用的：浏览器自己生成一串随机字符，存档里记着，账户对不上时凭它认座位。
//
// 房间没了也能回来：开了局的房间服务器都有存档。服务器重启过、所有人都离开过，
// 房间码就找不到房间了，这时带上 resume 让服务器凭存档把房间建回来（joinOrResume）。
// 被意外断开（服务器重启、断线太久）以后，网页自己隔一会儿试一次，直到回到房间（autoRejoin）。
//
// 旁观：不占座位，只收公开的局面、不能发指令。房间开了局或者坐满了，打开链接就是旁观（服务器决定）。
import { ColyseusSDK, type Room } from "@colyseus/sdk";
import type { Move, Seat } from "@ark/engine";
import { create } from "zustand";

import { RULE_ERROR_TEXT } from "../local/labels";
import { showOnline, useLocalGame, type Step } from "../local/localGame";
import type { MapOptions } from "../local/mapSetup";
import { openAccountDialog, sessionToken, loginExpired, useAccount } from "../app/account";
import { navigate } from "../app/router";
import type { BotSpeed, ChatItem, LoggedStep, RoomMetaJson, Snapshot, SyncReply, Undone } from "./types";

/**
 * 游戏服务器的地址：
 *  - 开发时（npm run dev）：网页在 3000 端口，服务器在同一台电脑的 2567 端口。
 *    网页走 /colyseus，由 Vite 转给 2567（vite.config.ts），和部署以后一个样
 *  - 部署以后：网页和服务器是同一个网址，服务器挂在 /colyseus 下面，由服务器上的 Caddy 转给游戏服务器
 */
const WS = typeof location !== "undefined" && location.protocol === "https:" ? "wss" : "ws";
const SERVER_URL = typeof location !== "undefined" ? `${WS}://${location.host}/colyseus` : "ws://localhost:2567";
const sdk = new ColyseusSDK(SERVER_URL);

type GameRoom = Room;

/** 和服务器 GameRoom.ts 里的同名常数是同一个数 */
export const SEAT_TAKEN = 4100;
export const SPECTATE_OFF = 4101;
export const ROOM_EMPTY = 4102;
/** 被意外断开以后，最多自动重试多久 */
const REJOIN_FOR_MS = 2 * 60 * 1000;

interface Online {
    room: GameRoom | null;
    /** 房间码（加入成功以后才有） */
    code: string | null;
    /** 房间里大家都看得到的：座位、谁在线、谁是房主、现在该谁 */
    meta: RoomMetaJson | null;
    /** 我坐哪个座位；旁观是 null（服务器在 sync、snapshot 里告诉我） */
    you: Seat | null;
    /** 正在加入房间 */
    joining: boolean;
    /** 断线了，正在自动重连。这时页面照旧显示，但发不了指令 */
    reconnecting: boolean;
    /** 进不了房间、被请出房间时的提示（显示在房间页上） */
    error: string | null;
    /** 房间聊天消息 */
    chat: ChatItem[];
}

export const useOnline = create<Online>(() => ({
    room: null, code: null, meta: null, you: null, joining: false, reconnecting: false, error: null, chat: [],
}));

const set = useOnline.setState;
const get = useOnline.getState;

// ---------- 座位令牌 ----------

/** 每个房间一个座位令牌，存在这个浏览器里（房间码 → 令牌，最近 20 个） */
const TOKENS_KEY = "ark-seat-tokens";

function newSeatToken(): string {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function tokens(): [string, string][] {
    try {
        const list = JSON.parse(localStorage.getItem(TOKENS_KEY) ?? "[]") as unknown;
        return Array.isArray(list) ? (list as [string, string][]) : [];
    } catch {
        return [];
    }
}

/** 这个房间的座位令牌：有就用原来的，没有就新生成一个 */
function seatTokenFor(code: string): string {
    return tokens().find(([c]) => c === code)?.[1] ?? newSeatToken();
}

function rememberToken(code: string, token: string) {
    try {
        localStorage.setItem(TOKENS_KEY, JSON.stringify([[code, token], ...tokens().filter(([c]) => c !== code)].slice(0, 20)));
    } catch {
        // 存不下就算了：登录着的话服务器认账户，令牌只是备用
    }
}

// ---------- 加入、离开 ----------

/** 这一次进房间是怎么进的（自动重连照原样再进一次） */
interface Entry {
    code: string;
    seatToken: string;
    spectate: boolean;
}

/** 开一个房间。bot：首页"和电脑打"，房间里先坐一个随机走的电脑。成功了返回房间码 */
export async function createRoom(bot = false): Promise<string | null> {
    const seatToken = newSeatToken();
    const room = await connect(() => withSession((session) => sdk.create("game", { seatToken, ...session, ...(bot ? { bot: true } : {}) })));
    if (room === null) return null;
    attach(room, { code: room.roomId, seatToken, spectate: false });
    return room.roomId;
}

/**
 * 用房间码进入：能坐就坐（开局前有空座位，或者这个账户本来就坐在这一局），坐不了就旁观（服务器决定）。
 * 房间没开着（大家都离开了），就凭存档把房间建回来。spectate：只看不坐（首页"正在进行的对局"点"旁观"）
 */
export async function enterRoom(code: string, spectate = false) {
    const upper = code.trim().toUpperCase();
    if (get().room?.roomId === upper) return;
    if (get().room !== null) leaveRoom();
    const entry: Entry = { code: upper, seatToken: seatTokenFor(upper), spectate };
    set({ code: upper });
    const room = await connect(() => joinOrResume(entry));
    if (room !== null) attach(room, entry);
}

/**
 * 登录了就带上会话令牌：服务器用账户的昵称，座位上记下账户。
 * 服务器说登录过期了（login-expired）：本地退出、弹登录框
 */
async function withSession<T>(join: (session: { session?: string }) => Promise<T>): Promise<T> {
    const token = sessionToken();
    try {
        return await join(token === "" ? {} : { session: token });
    } catch (e) {
        if (errorMessage(e).includes("login-expired")) loginExpired();
        throw e;
    }
}

/** 回到一个房间：房间还开着就加入；房间没了，就让服务器凭存档把房间建回来，房间码不变 */
async function joinOrResume(entry: Entry): Promise<GameRoom> {
    const options = { seatToken: entry.seatToken, ...(entry.spectate ? { spectate: true } : {}) };
    try {
        return await withSession((session) => sdk.joinById(entry.code, { ...options, ...session }));
    } catch (e) {
        if (!errorMessage(e).includes("not found")) throw e;
    }
    // 旁观的人不能把没开着的房间建回来（服务器也不让）
    if (entry.spectate) throw new Error("not-live");
    try {
        return await withSession((session) => sdk.create("game", { seatToken: entry.seatToken, ...session, resume: entry.code }));
    } catch (e) {
        // 就在刚才，同一局的别人先把房间建回来了：加入他建的那个
        if (errorMessage(e).includes("room-exists")) return await withSession((session) => sdk.joinById(entry.code, { ...options, ...session }));
        throw e;
    }
}

/** 现在在的这一次（自动重连要用） */
let current: Entry | null = null;

async function connect(join: () => Promise<GameRoom>): Promise<GameRoom | null> {
    stopRejoin();
    set({ joining: true, error: null });
    try {
        return await join();
    } catch (e) {
        const message = errorMessage(e);
        if (message.includes("login-required")) openAccountDialog("login", "联机要先登录");
        set({ error: joinErrorText(message) });
        return null;
    } finally {
        set({ joining: false });
    }
}

/** 离开房间：回到不在房间里的样子。error 是要给人看的提示 */
function outOfRoom(error: string | null) {
    current = null;
    set({ room: null, meta: null, you: null, reconnecting: false, error, chat: [] });
    if (useLocalGame.getState().online !== null) showOnline({ start: null, state: null, steps: [], notice: null, viewer: "all", online: null });
}

/** 点"退出"、离开房间页：开局前离开就让出了座位；开局后座位还留着，从"我的对局"回来 */
export function leaveRoom() {
    const { room } = get();
    stopRejoin();
    outOfRoom(null);
    set({ code: null });
    void room?.leave();
}

/** 桌面上点"退出"：离开房间、回首页（开了局的座位还留着，从"我的对局"回来） */
function leaveToHome() {
    leaveRoom();
    navigate({ name: "home" });
}

// 加入成功后立刻注册所有监听，不要等页面挂上，否则可能漏掉第一条消息
function attach(room: GameRoom, entry: Entry) {
    current = { ...entry, code: room.roomId };
    rememberToken(room.roomId, entry.seatToken);
    set({ room, code: room.roomId, meta: null, you: null, reconnecting: false, chat: [] });
    useLocalGame.setState({ steps: [] });

    if (entry.spectate) room.reconnection.enabled = false;   // 旁观的断线不留名额：不等重连，直接重新进
    room.onStateChange((meta) => {
        set({ meta: (meta as { toJSON(): RoomMetaJson }).toJSON() });
        refreshNames();
    });
    room.onMessage("snapshot", (s: Snapshot) => onSnapshot(room, s));
    room.onMessage("undone", (u: Undone) => onUndone(room, u));
    room.onMessage("chat", (item: ChatItem) => onChat(room, item));
    room.onDrop(() => set({ reconnecting: true }));   // SDK 自己会先试着重连
    room.onReconnect(() => {
        set({ reconnecting: false });
        void sync(room);   // 断线期间可能错过了几步
    });
    room.onLeave((code) => {
        // 自己点了"退出"，或者已经换到别的房间了：不用管
        if (get().room !== room) return;
        if (code === SEAT_TAKEN) return outOfRoom("这一局在别的窗口打开了，这里就断开了。要在这个窗口接着打，点“再试一次”（那边会断开）");
        if (code === SPECTATE_OFF) return outOfRoom("房主关了旁观，这里就断开了");
        if (code === ROOM_EMPTY) return outOfRoom("座位上的人都离开了，这一局现在没有人在打。等他们回来再来看");
        // 意外断开（服务器重启了、断线太久……）：页面先照旧显示，自己隔一会儿试一次
        if (current !== null) void autoRejoin(current);
        else outOfRoom("和房间断开了");
    });
    void sync(room);
}

// ---------- 意外断开以后自动回去 ----------

/** 第几轮自动重连。点了"退出"、或者进了别的房间，旧的那一轮就作废 */
let rejoinRun = 0;

function stopRejoin() {
    rejoinRun++;
}

async function autoRejoin(entry: Entry) {
    const run = ++rejoinRun;
    set({ reconnecting: true });
    const giveUpAt = Date.now() + REJOIN_FOR_MS;
    for (let attempt = 0; Date.now() < giveUpAt; attempt++) {
        // 等 0.5、1、2、4、5、5、5……秒再试
        await new Promise((resolve) => setTimeout(resolve, Math.min(500 * 2 ** attempt, 5000)));
        if (run !== rejoinRun) return;
        try {
            const room = await joinOrResume(entry);
            if (run !== rejoinRun) {
                void room.leave();   // 等的这会儿已经点了"退出"
                return;
            }
            attach(room, entry);
            return;
        } catch (e) {
            if (run !== rejoinRun) return;
            const message = errorMessage(e);
            // 这几种再试也没用。旁观的"房间没开着"除外：可能是服务器刚重启，等座位上的人把房间建回来
            const final = ["not-found", "abandoned", "game-started", "room-full", "login-required", "not-your-seat", "no-spectate", "spectators-full"];
            if (!entry.spectate) final.push("not-live");
            if (final.some((reason) => message.includes(reason))) return outOfRoom(joinErrorText(message));
            // 其他的（服务器还没起来、房间正在关……）：等一会儿再试
        }
    }
    outOfRoom("一直连不上服务器。服务器开着的话，点“再试一次”");
}

// ---------- 局面 ----------

/**
 * 收到过几次撤销。sync 发出去以后、回复回来之前有人撤销了，回复里的局面就是撤销前的，不能用
 * （撤销以后版本号变小，光比版本号看不出来）
 */
let undoCount = 0;

/** 拿到现在的局面和全部日志 */
async function sync(room: GameRoom) {
    const undosBefore = undoCount;
    try {
        const reply: SyncReply = await room.request("sync");
        if (get().room !== room) return;
        // 等回复的时候有人撤销了：这份回复过时了，再拿一次
        if (undoCount !== undosBefore) return void sync(room);
        set({ you: reply.you, chat: reply.chat ?? [] });
        if (reply.state === null) return;   // 还没开局
        // 等回复的时候又收到了更新的 snapshot：不要用旧的盖掉新的
        const now = useLocalGame.getState().state;
        if (now !== null && useLocalGame.getState().online !== null && reply.state.version < now.version) return;
        showTable(room, reply.state, reply.steps.map(toStep), reply.you);
    } catch {
        // 正好断线了：重连以后会再 sync
    }
}

function onSnapshot(room: GameRoom, { state, step, you }: Snapshot) {
    if (get().room !== room) return;
    set({ you });
    const merged = mergeSnapshot(useLocalGame.getState().steps, state.version, step);
    if (merged === null) return void sync(room);
    showTable(room, state, merged, you);
}

function onUndone(room: GameRoom, { state }: Undone) {
    if (get().room !== room) return;
    undoCount++;
    const steps = useLocalGame.getState().steps;
    const merged = mergeUndone(steps, state.version);
    if (merged === null) return void sync(room);
    const removed = steps[steps.length - 1];
    const you = get().you;
    showTable(room, state, merged, you);
    // 别人撤销的：提示一下，免得以为日志自己少了一条
    if (removed.seat !== you) useLocalGame.setState({ notice: { kind: "info", text: `${seatName(removed.seat)}撤销了一步` } });
}

/**
 * 收到一步以后日志怎么接：版本号 = 一共走了几步。开局（step 是 null）日志清空；
 * 正好是下一步就接上；对不上说明中间漏了，返回 null（整份重新拿）
 */
export function mergeSnapshot(steps: Step[], version: number, step: LoggedStep | null): Step[] | null {
    if (step === null) return version === 0 ? [] : null;
    return version === steps.length + 1 ? [...steps, toStep(step)] : null;
}

/** 撤销以后日志怎么改：正好比现在少一步就去掉最后一步；对不上返回 null（整份重新拿） */
export function mergeUndone(steps: Step[], version: number): Step[] | null {
    return version === steps.length - 1 && steps.length > 0 ? steps.slice(0, -1) : null;
}

function toStep(s: LoggedStep): Step {
    return { seat: s.seat, move: s.move, events: s.events };
}

/** 座位上的名字：房间里登记的昵称；还没同步过来就用"玩家 N" */
function seatName(seat: Seat): string {
    const p = Object.values(get().meta?.players ?? {}).find((x) => x.seat === seat);
    return p?.nickname || `座位 ${seat + 1}`;
}

function namesFor(count: number): string[] {
    return Array.from({ length: count }, (_, i) => seatName(i as Seat));
}

/** 名字同步过来了（或者改了）：桌面上的名字跟着换 */
function refreshNames() {
    const { start, online } = useLocalGame.getState();
    if (online === null || start === null) return;
    const names = namesFor(start.playerCount);
    if (names.join("\u0000") !== start.names.join("\u0000")) useLocalGame.setState({ start: { ...start, names } });
}

/** 把局面放到桌面上（第一次放的时候挂上 online） */
function showTable(room: GameRoom, state: NonNullable<SyncReply["state"]>, steps: Step[], you: Seat | null) {
    const count = state.options.playerCount;
    const local = useLocalGame.getState();
    const first = local.online === null || local.online.you !== you;
    showOnline({
        start: { playerCount: count, names: namesFor(count), seed: room.roomId },
        state,
        steps,
        ...(first ? { viewer: you ?? "public", online: { you, send: sendMove, undo: undoMove, leave: leaveToHome }, notice: null } : {}),
    });
}

// ---------- 发指令 ----------

/** 房主开局：推广牌加不加、地图怎么分（M5-6）、电脑走得多快、允不允许旁观 */
export async function startGame(options: { promo: boolean; marine: boolean; variantCards: boolean; botSpeed: BotSpeed; allowSpectate: boolean } & MapOptions) {
    await request((room) => room.request("start", options));
}

/** 房主开、关旁观：开局前、开局后都能改。关掉时正在看的人被请出去（管理员除外） */
export async function setSpectate(allow: boolean) {
    await request((room) => room.request("setSpectate", { allow }));
}

/** 房主加一个电脑（坐到第一个空座位上） */
export async function addBot() {
    await request((room) => room.request("addBot", {}));
}

/** 房主移走坐在 seat 号座位上的电脑 */
export async function removeBot(seat: number) {
    await request((room) => room.request("removeBot", { seat }));
}

/** 开局前房主发的请求：出错了把原因写在房间页上 */
async function request(send: (room: GameRoom) => Promise<unknown>) {
    const { room, reconnecting } = get();
    if (!room) return;
    if (reconnecting) return set({ error: RECONNECTING_TEXT });
    set({ error: null });
    try {
        await send(room);
    } catch (e) {
        set({ error: requestErrorText(e) });
    }
}

/** 桌面上发出的提示（指令被拒绝了、正在重连……） */
function tableNotice(text: string) {
    useLocalGame.setState({ notice: { kind: "error", text } });
}

/** 发一条指令。带上"我是照着第几版局面点的"，服务器发现局面变了（而且中间有我自己的步）会拒绝 */
function sendMove(move: Move) {
    const { room, reconnecting } = get();
    const state = useLocalGame.getState().state;
    if (!room || !state) return;
    if (reconnecting) return tableNotice(RECONNECTING_TEXT);
    useLocalGame.setState({ notice: null });
    room.request("move", { move, version: state.version }).catch((e: unknown) => tableNotice(requestErrorText(e)));
}

/** 撤销自己走的最后一步。能不能撤由引擎的 validateUndo 判断（按钮上已经查过），服务器会再查一遍 */
function undoMove() {
    const { room, reconnecting } = get();
    const state = useLocalGame.getState().state;
    if (!room || !state) return;
    if (reconnecting) return tableNotice(RECONNECTING_TEXT);
    useLocalGame.setState({ notice: null });
    room.request("undo", { version: state.version }).catch((e: unknown) => tableNotice(requestErrorText(e)));
}

function onChat(room: GameRoom, item: ChatItem) {
    if (get().room !== room) return;
    const prev = get().chat;
    if (prev.some((x) => x.id === item.id)) return;
    set({ chat: [...prev, item].slice(-100) });
}

/** 发送一条房间聊天消息。成功返回 null，失败返回错误文案 */
export async function sendChat(text: string): Promise<string | null> {
    const { room, reconnecting } = get();
    const trimmed = text.trim();
    if (!room) return "还没连上房间";
    if (reconnecting) return RECONNECTING_TEXT;
    if (!trimmed) return null;
    try {
        await room.request("chat", { text: trimmed });
        return null;
    } catch (e) {
        const msg = errorMessage(e);
        if (msg.includes("too-fast")) return "发得太快了，稍等一下";
        return requestErrorText(e);
    }
}

export function clearError() {
    set({ error: null });
}

/**
 * 在房间里换了账户（退出、换一个登录）：离开房间，服务器按新的账户认座位要重新进。
 * 重新进由房间页做（它看到"登录着、不在房间里"就进），这里只负责离开
 */
if (typeof localStorage !== "undefined") {
    let last: string | null = useAccount.getState().account?.id ?? null;
    useAccount.subscribe((s) => {
        const id = s.account?.id ?? null;
        if (id === last || s.checking) return;
        const before = last;
        last = id;
        if (before === null || get().room === null) return;
        const code = get().code;
        leaveRoom();
        set({ code });
    });
}

// ---------- 中文提示 ----------

/** 房间自己的拒绝原因（引擎的拒绝原因在 labels.ts 的 RULE_ERROR_TEXT 里） */
const ROOM_ERROR_TEXT: Record<string, string> = {
    "not-host": "只有房主可以做",
    "not-a-bot": "这个座位上不是电脑",
    "room-full": "房间满了（最多 4 人）",
    "already-started": "游戏已经开始了",
    "need-2-players": "至少要 2 个人才能开始",
    "bad-maps": "每人一张地图，张数和人数对不上（有人进出了，重新选一下）",
    "not-started": "游戏还没开始",
    "not-seated": "你不在座位上（旁观的人只能看）",
    "stale-version": "局面刚刚变了，请再点一次",
    "save-failed": "服务器存档失败，刚才这一下没有算数。请再点一次；一直这样的话，看看服务器窗口里的报错",
};

const RECONNECTING_TEXT = "连接断了，正在重连。连上以后再点";

function errorMessage(e: unknown): string {
    return e instanceof Error ? e.message : String(e);
}

export function requestErrorText(e: unknown): string {
    const reason = (e as { reason?: string } | null)?.reason;
    if (reason) return ROOM_ERROR_TEXT[reason] ?? RULE_ERROR_TEXT[reason as keyof typeof RULE_ERROR_TEXT] ?? `服务器拒绝了：${reason}`;
    const message = errorMessage(e);
    // 发出去以后、回复之前连接断了：服务器可能执行了，也可能没有。重连以后看局面就知道
    if (message.includes("connection closed")) return "发出去以后连接断了，不知道这一下算没算。重连以后看看局面，没变的话再点一次";
    // 没有 reason：格式检查没通过（网页发的指令格式不对，一般是网页的 bug）
    return `服务器没有接受这条指令：${message.slice(0, 120)}`;
}

export function joinErrorText(message: string): string {
    if (message.includes("game-started")) return "这一局已经开始了，新的人进不来";
    if (message.includes("no-spectate")) return "这一局房主没开旁观，不在座位上的人进不来";
    if (message.includes("spectators-full")) return "这一局旁观的人满了（最多 20 人），过一会儿再来";
    if (message.includes("not-live")) return "这一局现在没有人在打（房间没开着），旁观不了";
    if (message.includes("abandoned")) return "这一局已经弃局了";
    if (message.includes("room-full")) return "房间满了（最多 4 人），房主也没开旁观";
    if (message.includes("login-required")) return "联机要先登录：点右上角“登录”，还没有账户就注册一个";
    if (message.includes("not-your-seat")) return "这一局里没有你的座位";
    if (message.includes("not found") || message.includes("not-found")) return "没有这个房间：房间码输错了，或者还没开局的房间大家都离开以后就关了";
    if (message.includes("ECONNREFUSED") || message.includes("Failed to fetch") || message.includes("NetworkError")) {
        return "连不上服务器：服务器开了吗？（npm run dev:server）";
    }
    return `进不了房间：${message}`;
}

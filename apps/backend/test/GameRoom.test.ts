// 房间的测试（照大创的 test/GameRoom.test.ts）：真的房间、假的客户端（@colyseus/testing）。
// 重点是按座位发（《实现计划-M3-联机上线》2.2 节）：随机打完整局，每个人收到的每一条消息都查一遍，
// 里面不能有他不该知道的牌、牌库的顺序、随机数状态。
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { ColyseusTestServer, boot } from "@colyseus/testing";
import {
    applyMove,
    createGame,
    getLegalMoves,
    HIDDEN,
    isKeepDecision,
    pickRandomMove,
    type GameEvent,
    type GameState,
    type Move,
    type Seat,
} from "@ark/engine";
import { matchMaker } from "colyseus";
import appConfig from "../src/app.config.js";
import { GameRoom, MAX_SPECTATORS, SEAT_TAKEN, SPECTATE_OFF, lobbyGames, type Snapshot, type SyncReply, type Undone } from "../src/rooms/GameRoom.js";
import { replay } from "../src/rooms/replay.js";
import { store } from "../src/rooms/store.js";
import { accounts } from "../src/accounts/accountStore.js";

/** 每个名字一个账户（昵称就是这个名字），记下它的会话令牌 */
const sessions = new Map<string, string>();
function sessionOf(name: string, admin = false): string {
    if (!sessions.has(name)) {
        const a = accounts.create(`${encodeURIComponent(name)}@room.test`, name, "h");
        if (admin) accounts.setAdmin(a.id, true);
        sessions.set(name, accounts.startSession(a.id));
    }
    return sessions.get(name)!;
}
/** 进房间带的参数：登录令牌、座位令牌 */
const join = (name: string, extra: Record<string, unknown> = {}) => ({ session: sessionOf(name), seatToken: `seat-token-of-${name}-xxxxxxxx`, ...extra });

/** 测试用的随机数：同一个种子每次挑的都一样 */
function randomFrom(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

/** 等到条件成立（房间里的事是异步的） */
async function until(cond: () => boolean, what: string, ms = 5000) {
    const end = Date.now() + ms;
    while (!cond()) {
        if (Date.now() > end) throw new Error(`等不到：${what}`);
        await tick(2);
    }
}

/** 等到这个房间被销毁（所有人都离开以后，房间会自己销毁） */
async function waitUntilGone(code: string) {
    for (let i = 0; i < 100; i++) {
        if ((await matchMaker.query({ roomId: code })).length === 0) return;
        await tick(20);
    }
    throw new Error(`房间 ${code} 一直没有销毁`);
}

/** 服务器上的完整局面（测试里偷看房间的私有字段，只用来核对） */
const fullOf = (room: GameRoom) => (room as unknown as { game: GameState }).game;

describe("GameRoom", () => {
    let colyseus: ColyseusTestServer<typeof appConfig>;

    beforeAll(async () => {
        colyseus = await boot(appConfig);
        GameRoom.botDelayMs = 0; // 测试里电脑不用等，马上走
    });
    afterAll(async () => {
        await colyseus.shutdown();
    });
    beforeEach(async () => {
        await colyseus.cleanup();
    });

    /** 建一个房间，按顺序加入几个人（第一个是房主） */
    async function roomWith(...names: string[]) {
        const room = (await colyseus.createRoom("game", {})) as unknown as GameRoom;
        const clients = [];
        for (const name of names) clients.push(await colyseus.connectTo(room as never, join(name)));
        return { room, clients };
    }

    /** 记下一个客户端收到的每一条局面消息，和最新的那份 */
    function record(client: { onMessage: (type: string, cb: (m: unknown) => void) => void }) {
        const log: { kind: string; body: unknown }[] = [];
        const latest: { snap: Snapshot | null } = { snap: null };
        client.onMessage("snapshot", (m) => {
            log.push({ kind: "snapshot", body: m });
            latest.snap = m as Snapshot;
        });
        client.onMessage("undone", (m) => {
            log.push({ kind: "undone", body: m });
            if (latest.snap) latest.snap = { ...latest.snap, state: (m as Undone).state, step: null };
        });
        return { log, latest };
    }

    it("房间码是 5 位", async () => {
        const room = await colyseus.createRoom("game", {});
        expect(room.roomId).toMatch(/^[A-Z2-9]{5}$/);
    });

    it("坐下要登录：没带登录令牌、令牌认不出来，都进不来", async () => {
        const room = await colyseus.createRoom("game", {});
        await expect(colyseus.connectTo(room, {})).rejects.toThrow();
        await expect(colyseus.connectTo(room, { session: "not-a-token" })).rejects.toThrow();
        // 没人进得去的空房间会自己关掉，换一个房间再坐
        const ok = await colyseus.connectTo(await colyseus.createRoom("game", {}), join("Ann"));
        expect(ok.sessionId).toBeTruthy();
    });

    it("房主开局：只有房主能开、一个人不能开；每个人收到的是自己座位的局面", async () => {
        const solo = await roomWith("Solo");
        await expect(solo.clients[0].request("start", {})).rejects.toMatchObject({ reason: "need-2-players" });

        const { room, clients: [alice, bob] } = await roomWith("Alice", "Bob");
        expect(room.state.hostSessionId).toBe(alice.sessionId);
        await expect(bob.request("start", {})).rejects.toMatchObject({ reason: "not-host" });

        const a = alice.waitForMessage("snapshot");
        const b = bob.waitForMessage("snapshot");
        await alice.request("start", {});
        const [sa, sb] = (await Promise.all([a, b])) as Snapshot[];
        expect(room.state.phase).toBe("playing");
        expect([sa.you, sb.you]).toEqual([0, 1]);
        for (const s of [sa, sb]) {
            expect(s.state.rng).toBe(0);
            expect(s.state.board.deck.every((c) => c === HIDDEN)).toBe(true);
            expect(s.step).toBeNull();
        }
        // 开局发的 8 张：自己的看得到，别人的是背面
        const mine = sa.state.pending.find((d) => d.seat === 0 && isKeepDecision(d))!;
        const theirs = sa.state.pending.find((d) => d.seat === 1 && isKeepDecision(d))!;
        expect(isKeepDecision(mine) && mine.options.every((c) => c !== HIDDEN)).toBe(true);
        expect(isKeepDecision(theirs) && theirs.options.every((c) => c === HIDDEN)).toBe(true);
        expect([...room.state.acting].sort()).toEqual([0, 1]);
        await expect(alice.request("start", {})).rejects.toMatchObject({ reason: "already-started" });
    });

    it("开局设置：推广牌勾了才加；开局和每一步都写进存档", async () => {
        const { room, clients: [alice] } = await roomWith("Pa", "Pb");
        await alice.request("start", { promo: true });
        expect(store.load(room.roomId)!.options).toEqual({ playerCount: 2, promo: true });
        const { room: plain, clients: [c] } = await roomWith("Pc", "Pd");
        await c.request("start", {});
        expect(store.load(plain.roomId)!.options).toEqual({ playerCount: 2 });
    });

    it("开局分地图（M5-6）：同一张、每人一张、随机发、开局后自己选都写进存档；张数不对、没有的地图不让开", async () => {
        const one = await roomWith("Ma", "Mb");
        await one.clients[0].request("start", { map: "m3" });
        expect(store.load(one.room.roomId)!.options).toEqual({ playerCount: 2, map: "m3" });
        const each = await roomWith("Mc", "Md");
        await expect(each.clients[0].request("start", { maps: ["m1"] })).rejects.toMatchObject({ reason: "bad-maps" });
        await expect(each.clients[0].request("start", { map: "m99" })).rejects.toBeTruthy();
        await each.clients[0].request("start", { maps: ["m1", "m4"] });
        expect(store.load(each.room.roomId)!.options).toEqual({ playerCount: 2, maps: ["m1", "m4"] });
        const rnd = await roomWith("Me", "Mf");
        await rnd.clients[0].request("start", { randomMaps: true });
        expect(store.load(rnd.room.roomId)!.options).toEqual({ playerCount: 2, randomMaps: true });
        const choose = await roomWith("Mg", "Mh");
        await choose.clients[0].request("start", { chooseMaps: true });
        expect(store.load(choose.room.roomId)!.options).toEqual({ playerCount: 2, chooseMaps: true });
    });

    it("海洋世界、变体行动卡（M7-6）：写进存档；轮抽三轮在服务器上走得通，别人手上的变体看不到，抽完排留牌", async () => {
        const { room, clients: [alice, bob] } = await roomWith("Va", "Vb");
        const ra = record(alice);
        const rb = record(bob);
        await alice.request("start", { marine: true, variantCards: true, randomMaps: true });
        expect(store.load(room.roomId)!.options).toEqual({ playerCount: 2, marine: true, variantCards: true, randomMaps: true });
        await until(() => ra.latest.snap !== null && rb.latest.snap !== null, "开局的局面");
        for (let round = 1; round <= 3; round++) {
            for (const [c, r] of [[alice, ra], [bob, rb]] as const) {
                await until(() => r.latest.snap!.state.version === room.state.version, `第 ${round} 轮的局面`);
                const snap = r.latest.snap!;
                const mine = snap.state.pending.find((x) => x.seat === snap.you && x.kind === "draftPick")!;
                const other = snap.state.pending.find((x) => x.seat !== snap.you && x.kind === "draftPick");
                if (other !== undefined && other.kind === "draftPick") expect(other.options.every((x) => x === "?")).toBe(true);
                const move = getLegalMoves(snap.state, snap.you!)[0];
                expect(move).toMatchObject({ t: "decide", id: mine.id, choice: { kind: "draftPick" } });
                await c.request("move", { move, version: room.state.version });
            }
        }
        const full = fullOf(room);
        expect(full.draft).toBeUndefined();
        expect(full.pending.every((d) => d.kind === "keepCards")).toBe(true);
        for (const p of full.players) expect(p.actionSlots.filter((x) => x.variant !== undefined)).toHaveLength(2);
    });

    it("大家同时留牌：照着同一个版本号交，谁先谁后都收；同一个人照着旧版本点第二下就退回", async () => {
        const { room, clients: [alice, bob] } = await roomWith("Ka", "Kb");
        const ra = record(alice);
        const rb = record(bob);
        await alice.request("start", {});
        await until(() => ra.latest.snap !== null && rb.latest.snap !== null, "开局的局面");
        const keepOf = (s: Snapshot): Move => {
            const d = s.state.pending.find((x) => x.seat === s.you && isKeepDecision(x))!;
            return { t: "keepCards", keep: isKeepDecision(d) ? d.options.slice(0, 4) : [] };
        };
        const ka = keepOf(ra.latest.snap!);
        const kb = keepOf(rb.latest.snap!);
        await alice.request("move", { move: ka, version: 0 });
        // Bob 还照着版本 0 交：中间那一步是 Alice 走的，照样收
        await bob.request("move", { move: kb, version: 0 });
        expect(room.state.version).toBe(2);
        expect(fullOf(room).phase).toBe("actions");
        // Alice 照着版本 0 再点一次：中间有她自己走的一步，退回
        await expect(alice.request("move", { move: ka, version: 0 })).rejects.toMatchObject({ reason: "stale-version" });
        // 格式不对：zod 直接拒绝
        await expect(alice.request("move", { move: { t: "fly" }, version: 2 } as never)).rejects.toThrow();
    });

    it("撤销：自己走的不翻牌的一步能撤，大家收到退回去的局面、存档里也删了；别人的、抽了牌的撤不了", async () => {
        const { room, clients: [alice, bob] } = await roomWith("Ua", "Ub");
        const ra = record(alice);
        const rb = record(bob);
        await alice.request("start", {});
        await until(() => ra.latest.snap !== null && rb.latest.snap !== null, "开局");
        // 两个人留牌（留前 4 张）
        for (const [c, r] of [[alice, ra], [bob, rb]] as const) {
            const s = r.latest.snap!;
            const d = s.state.pending.find((x) => x.seat === s.you && isKeepDecision(x))!;
            await c.request("move", { move: { t: "keepCards", keep: isKeepDecision(d) ? d.options.slice(0, 4) : [] }, version: room.state.version });
        }
        // 留完牌那一步翻开了展示区：撤销不了
        const last = [alice, bob][fullOf(room).turn === 0 ? 1 : 0];
        await expect(last.request("undo", { version: room.state.version })).rejects.toBeTruthy();

        const turn = fullOf(room).turn as Seat;
        const [me, other] = turn === 0 ? [alice, bob] : [bob, alice];
        const view = (turn === 0 ? ra : rb).latest.snap!.state;
        const build = getLegalMoves(view, turn).find((m) => m.t === "build")!;
        const before = room.state.version;
        await me.request("move", { move: build, version: before });
        expect(room.state.version).toBe(before + 1);

        await expect(other.request("undo", { version: before + 1 })).rejects.toMatchObject({ reason: "not-your-step" });
        await expect(me.request("undo", { version: before })).rejects.toMatchObject({ reason: "stale-version" });
        const undone = other.waitForMessage("undone");
        await me.request("undo", { version: before + 1 });
        const u = (await undone) as Undone;
        expect(u.state.version).toBe(before);
        expect(room.state.version).toBe(before);
        expect(store.load(room.roomId)!.moves.length).toBe(before);

        // 卡牌行动抽了牌：撤销不了
        await me.request("move", { move: { t: "cards", x: 0 }, version: before });
        await expect(me.request("undo", { version: before + 1 })).rejects.toMatchObject({ reason: "reveals-info" });
    });

    it("开局前走了就让出座位，房主交给下一个人", async () => {
        const { room, clients: [alice, bob] } = await roomWith("La", "Lb");
        await alice.leave();
        await until(() => room.state.players.size === 1, "Alice 让出座位");
        expect(room.state.hostSessionId).toBe(bob.sessionId);
    });

    it("开局后新来的人是旁观：看到公开的局面（谁的手牌都看不到），发指令被拒绝；房主关了旁观就被请出去", async () => {
        const { room, clients: [alice] } = await roomWith("Sa", "Sb");
        await alice.request("start", {});
        const watcher = await colyseus.connectTo(room as never, join("Watcher"));
        expect(room.state.spectators.size).toBe(1);
        const reply = (await watcher.request("sync")) as SyncReply;
        expect(reply.you).toBeNull();
        expect(reply.state!.players.every((p) => p.hand.every((c) => c === HIDDEN))).toBe(true);
        expect(reply.state!.pending.every((d) => !isKeepDecision(d) || d.options.every((c) => c === HIDDEN))).toBe(true);
        await expect(watcher.request("move", { move: { t: "endTurn" }, version: 0 })).rejects.toMatchObject({ reason: "not-seated" });

        const closed = new Promise<number>((resolve) => watcher.onLeave((code: number) => resolve(code)));
        await alice.request("setSpectate", { allow: false });
        expect(await closed).toBe(SPECTATE_OFF);
        await expect(colyseus.connectTo(room as never, join("Watcher2"))).rejects.toThrow();
        // 管理员关了也能看
        await colyseus.connectTo(room as never, { session: sessionOf("Boss", true) });
        expect(room.state.spectators.size).toBe(1);
        expect(MAX_SPECTATORS).toBe(20);
    });

    it("同一个账户又连进来一次：回到原来的座位，旧的连接被请出去（SEAT_TAKEN）", async () => {
        const { room, clients: [alice] } = await roomWith("Ta", "Tb");
        await alice.request("start", {});
        const closed = new Promise<number>((resolve) => alice.onLeave((code: number) => resolve(code)));
        const again = await colyseus.connectTo(room as never, join("Ta"));
        expect(await closed).toBe(SEAT_TAKEN);
        const reply = (await again.request("sync")) as SyncReply;
        expect(reply.you).toBe(0);
    });

    it("房主加电脑、移走电脑：电脑 1、电脑 2 坐在空座位上；不是房主、开局以后、坐满了都不行", async () => {
        const { room, clients: [alice, bob] } = await roomWith("Ba", "Bb");
        await expect(bob.request("addBot", {})).rejects.toMatchObject({ reason: "not-host" });
        await alice.request("addBot", {});
        await alice.request("addBot", {});
        const names = [...room.state.players.values()].sort((a, b) => a.seat - b.seat).map((p) => `${p.seat}:${p.nickname}`);
        expect(names).toEqual(["0:Ba", "1:Bb", "2:电脑 1", "3:电脑 2"]);
        await expect(alice.request("addBot", {})).rejects.toMatchObject({ reason: "room-full" });
        await alice.request("removeBot", { seat: 2 });
        await expect(alice.request("removeBot", { seat: 1 })).rejects.toMatchObject({ reason: "not-a-bot" });
        await alice.request("start", {});
        await expect(alice.request("addBot", {})).rejects.toMatchObject({ reason: "already-started" });
    });

    it("所有人都离开以后，凭账户把这一局建回来，接着打；不是这一局的人建不回来", async () => {
        const { room, clients: [alice, bob] } = await roomWith("Ra", "Rb");
        await alice.request("start", {});
        const code = room.roomId;
        await alice.leave();
        await bob.leave();
        await waitUntilGone(code);

        await expect(colyseus.sdk.create("game", { resume: code, session: sessionOf("Stranger") })).rejects.toThrow();
        const back = await colyseus.sdk.create("game", { resume: code, ...join("Rb") });
        const reply = (await back.request("sync")) as SyncReply;
        expect(reply.you).toBe(1);
        expect(reply.state!.version).toBe(0);
        await back.leave();
    });

    it("掉线（合上笔记本、断网）：座位标成不在线；60 秒里凭重连令牌回来，再要一次局面就能接着打（M3-2）", async () => {
        const { room, clients: [alice, bob] } = await roomWith("Da", "Db");
        const rb = record(bob);
        await alice.request("start", {});
        await until(() => rb.latest.snap !== null, "开局");
        const bobMeta = () => [...room.state.players.values()].find((p) => p.nickname === "Db")!;
        // Bob 掉线（不是自己点离开）：服务器留着座位，标成不在线
        await bob.leave(false);
        await until(() => !bobMeta().connected, "Bob 标成不在线");
        // 他掉线的时候 Alice 留了牌：Bob 收不到这条消息
        const snapA = ((await alice.request("sync")) as SyncReply).state!;
        const d = snapA.pending.find((x) => x.seat === 0 && isKeepDecision(x))!;
        await alice.request("move", { move: { t: "keepCards", keep: isKeepDecision(d) ? d.options.slice(0, 4) : [] }, version: 0 });
        // 60 秒里凭重连令牌回来（网页里 SDK 自动做的就是这个）：还是原来的 sessionId，座位又在线了
        const token = bob.reconnectionToken;
        const again = await colyseus.sdk.reconnect(token);
        expect(again.sessionId).toBe(bob.sessionId);
        await until(() => bobMeta().connected, "Bob 重连回来");
        const reply = (await again.request("sync")) as SyncReply;
        expect(reply.you).toBe(1);
        expect(reply.state!.version).toBe(1);
        expect(reply.steps).toHaveLength(1);
        expect(reply.steps[0].move).toEqual({ t: "keepCards", keep: [HIDDEN, HIDDEN, HIDDEN, HIDDEN] }); // Alice 留了哪几张，Bob 看不到
    }, 20_000);

    it("打到一半服务器重启（房间被关掉）：凭存档建回来，电脑接着走，再走一阵和存档重放的一样（M3-2）", async () => {
        const { room, clients: [alice] } = await roomWith("Za");
        await alice.request("addBot", {});
        await alice.request("start", {});
        const code = room.roomId;
        // 走一阵：Alice 留牌、随机走几步，电脑自己走
        const random = randomFrom(7);
        const playSome = async (client: typeof alice, r: ReturnType<typeof record>, rm: GameRoom, until_: () => boolean) => {
            const end = Date.now() + 120_000;
            while (!until_()) {
                if (Date.now() > end) throw new Error(`打不下去：第 ${rm.state.version} 步`);
                const snap = r.latest.snap;
                if (snap === null || snap.state.version !== rm.state.version || !rm.state.acting.includes(snap.you!)) {
                    await tick(1);
                    continue;
                }
                try {
                    await client.request("move", { move: pickRandomMove(getLegalMoves(snap.state, snap.you!), random), version: snap.state.version });
                } catch (e) {
                    if ((e as { reason?: string }).reason !== "stale-version") throw e;
                }
            }
        };
        const ra = record(alice);
        await until(() => ra.latest.snap !== null, "开局");
        await playSome(alice, ra, room, () => room.state.version >= 60);

        // "重启"：房间直接关掉（连着的人被断开），内存里什么都不剩，只剩存档
        await room.disconnect();
        await waitUntilGone(code);
        // 关掉以后再数存档里的步数：电脑可能在关掉前又走了一两步（机器慢时会这样，12-19）
        const before = store.load(code)!.moves.length;
        expect(before).toBeGreaterThanOrEqual(60);

        // Alice 回来：凭账户建回房间，还坐原来的座位，局面就是关掉之前那一步
        const back = await colyseus.sdk.create("game", { resume: code, ...join("Za") });
        const rebuilt = (await matchMaker.getLocalRoomById(code)) as unknown as GameRoom;
        const rr = record(back);
        const reply = (await back.request("sync")) as SyncReply;
        expect(reply.you).toBe(0);
        expect(reply.state!.version).toBe(before);
        expect(reply.steps).toHaveLength(before);
        rr.latest.snap = { state: reply.state!, step: null, you: reply.you };
        // 接着走 60 步（以前是打完整局，太慢；打完整局的在下面那个测试里）：局面和存档重放出来的一样
        await playSome(back as unknown as typeof alice, rr, rebuilt, () => rebuilt.state.version >= before + 60 || rebuilt.state.phase === "ended");
        await back.leave();
        await tick(20);
        expect(replay(store.load(code)!).state).toEqual(fullOf(rebuilt));
    }, 180_000);

    it("正在进行的对局：开了局、有人在线的才列；关了旁观的只有座位上的人、管理员看得到（M3-2）", async () => {
        const { room, clients: [alice] } = await roomWith("Ea", "Eb");
        const idOf = (name: string) => accounts.sessionAccount(sessionOf(name))!.id;
        expect(lobbyGames({ id: idOf("Ea"), admin: false }).some((g) => g.code === room.roomId)).toBe(false); // 还没开局
        await alice.request("start", {});
        const forA = lobbyGames({ id: idOf("Ea"), admin: false }).find((g) => g.code === room.roomId)!;
        expect(forA).toMatchObject({ mine: true, allowSpectate: true, spectators: 0 });
        expect(forA.players.map((p) => p.nickname)).toEqual(["Ea", "Eb"]);
        expect([...forA.acting].sort()).toEqual([0, 1]);
        const stranger = { id: idOf("Ec"), admin: false };
        expect(lobbyGames(stranger).find((g) => g.code === room.roomId)?.mine).toBe(false);
        await alice.request("setSpectate", { allow: false });
        expect(lobbyGames(stranger).some((g) => g.code === room.roomId)).toBe(false);
        expect(lobbyGames({ id: stranger.id, admin: true }).some((g) => g.code === room.roomId)).toBe(true);
    });

    it("弃了的局建不回来（M3-2）", async () => {
        const { room, clients: [alice, bob] } = await roomWith("Ya", "Yb");
        await alice.request("start", {});
        const code = room.roomId;
        await alice.leave();
        await bob.leave();
        await waitUntilGone(code);
        store.abandon(code);
        await expect(colyseus.sdk.create("game", { resume: code, ...join("Ya") })).rejects.toThrow();
    });

    it("房间聊天：座位上的人和旁观的人都能发，大家都能收到，sync 带回历史消息", async () => {
        const { room, clients: [alice, bob] } = await roomWith("Ca", "Cb");
        const watcher = await colyseus.connectTo(room as never, join("Cw", { spectate: true }));
        const gotA: unknown[] = [];
        const gotB: unknown[] = [];
        const gotW: unknown[] = [];
        alice.onMessage("chat", (m) => gotA.push(m));
        bob.onMessage("chat", (m) => gotB.push(m));
        watcher.onMessage("chat", (m) => gotW.push(m));

        await alice.request("chat", { text: "  大家好  " });
        await watcher.request("chat", { text: "来看看" });
        await until(() => gotA.length === 2 && gotB.length === 2 && gotW.length === 2, "聊天消息");
        expect(gotB).toMatchObject([
            { name: "Ca", seat: 0, text: "大家好" },
            { name: "Cw", seat: null, text: "来看看" },
        ]);
        const synced = (await bob.request("sync")) as { chat: { text: string; seat: number | null }[] };
        expect(synced.chat.map((m) => [m.seat, m.text])).toEqual([
            [0, "大家好"],
            [null, "来看看"],
        ]);
        // 空消息拒收；连发太快拒收
        await expect(alice.request("chat", { text: "   " })).rejects.toThrow();
        await expect(alice.request("chat", { text: "再发一条" })).rejects.toMatchObject({ reason: "too-fast" });
    });

    // 平时打 200 步就停（12-17 你说测试太慢）；ARK_LONG_TESTS=1（npm run test:long）时打完整局，连终局翻开的牌一起查
    const LONG = process.env.ARK_LONG_TESTS === "1";
    it(`随机打${LONG ? "完整局" : " 200 步"}（2 个人 + 2 个电脑 + 1 个旁观）：每个人收到的消息里没有他不该知道的牌；存档重放出一样的结果`, async () => {
        const { room, clients: humans } = await roomWith("Ga", "Gb");
        await humans[0].request("addBot", {});
        await humans[0].request("addBot", {});
        const watcher = await colyseus.connectTo(room as never, join("Gw", { spectate: true }));
        const all = [...humans, watcher];
        const recs = all.map((c) => record(c));
        await humans[0].request("start", {});
        await until(() => recs.every((r) => r.latest.snap !== null), "开局的局面");

        // 两个人只照着自己收到的局面走（和网页一样）：在自己的视图上列走法、随机挑一条
        const random = randomFrom(42);
        const deadline = Date.now() + 120_000;
        const done = () => room.state.phase === "ended" || (!LONG && room.state.version >= 200);
        while (!done()) {
            if (Date.now() > deadline) throw new Error(`打不完：第 ${room.state.version} 步`);
            let acted = false;
            for (let i = 0; i < humans.length; i++) {
                const snap = recs[i].latest.snap!;
                const seat = snap.you!;
                if (snap.state.version !== room.state.version || !room.state.acting.includes(seat)) continue;
                const moves = getLegalMoves(snap.state, seat);
                if (moves.length === 0) continue;
                try {
                    await humans[i].request("move", { move: pickRandomMove(moves, random), version: snap.state.version });
                    acted = true;
                } catch (e) {
                    // 电脑刚好抢先走了一步、局面变了：等新的局面再挑
                    if ((e as { reason?: string }).reason !== "stale-version") throw e;
                }
            }
            if (!acted) await tick(1);
        }
        // 停下来：人不走了，电脑也会停在轮到人的时候
        await tick(50);
        if (LONG) expect(fullOf(room).phase).toBe("ended");

        // 存档重放出一样的局面
        const saved = store.load(room.roomId)!;
        expect(replay(saved).state).toEqual(fullOf(room));

        // 每个人最后再要一次全部日志，也算进去查
        for (let i = 0; i < all.length; i++) recs[i].log.push({ kind: "sync", body: await all[i].request("sync") });
        const checked = checkNoLeaks(saved.options, saved.seed, saved.moves, [0, 1, null], recs.map((r) => r.log));
        expect(checked).toBeGreaterThan(100);
    }, 180_000);
});

/**
 * 查消息里有没有漏牌（计划 2.2 节的专门测试）。不靠视图函数本身：从存档一步步重放出完整局面，自己算
 * "到第 k 步为止，这个人有正当理由知道哪些牌"：
 *   公开过的（翻开的展示区、打出来的动物 / 赞助商 / 项目、协会板上的项目、狩猎翻开的），自己手上、自己的终局计分卡、开局发给自己的 8 张、
 *   自己的动物能力抽出来的（洞察力、食腐、抵抗）、自己育儿袋压着的
 * 发给他的第 k 版的消息里，出现了别的牌（在别人手上、牌库、弃牌堆、别人的终局计分卡里，又从没公开过）就算漏了。
 * 另外每条局面消息：随机数状态是 0、牌库全是背面、别人的手牌全是背面。返回查了几条消息
 */
function checkNoLeaks(
    options: Parameters<typeof createGame>[0],
    seed: string,
    moves: { seat: Seat; move: Move }[],
    viewers: (Seat | null)[],
    logs: { kind: string; body: unknown }[][],
): number {
    // 每一版的完整局面，和走到这一版那一步引擎报的事件（M4-2：狩猎翻开的牌只在事件里公开过）
    const states: GameState[] = [createGame(options, seed)];
    const eventsAt: GameEvent[][] = [[]];
    for (const { seat, move } of moves) {
        const r = applyMove(states.at(-1)!, seat, move);
        states.push(r.state);
        eventsAt.push(r.events);
    }

    const cardsIn = (s: GameState): Set<string> => {
        const out = new Set<string>();
        const add = (ids: readonly (string | null)[]) => ids.forEach((c) => c !== null && c !== HIDDEN && out.add(c));
        add(s.board.deck);
        add(s.board.discard);
        add(s.board.display);
        add(s.board.finalScoringDeck);
        s.players.forEach((p) => (add(p.hand), add(p.finalScoring)));
        s.pending.forEach((d) => isKeepDecision(d) && add(d.options));
        return out;
    };
    const allCards = cardsIn(states[0]);

    /** 第 k 版时 viewer 有理由知道的牌（到 k 为止累计） */
    const known = viewers.map(() => new Set<string>());
    const knownAt: Set<string>[][] = viewers.map(() => []);
    states.forEach((s, k) => {
        const pub = new Set<string>();
        if (s.board.displayRevealed) s.board.display.forEach((c) => c !== null && pub.add(c));
        s.players.forEach((p) => {
            p.animals.forEach((a) => pub.add(a.card));
            p.sponsors.forEach((c) => pub.add(c));
            if (s.phase === "ended") p.finalScoring.forEach((c) => pub.add(c));
        });
        s.board.projects.forEach((p) => pub.add(p.card));
        s.board.baseProjects.forEach((p) => pub.add(p.card));
        // 动物能力（M4-2）：狩猎翻开的、留下 / 弃掉的大家都看得到；洞察力、食腐、抵抗抽出来的只有本人；
        // 物种大学翻到进手牌的那张公开，塞回牌库底的仍只有本人看得到
        const lookedBy = (e: GameEvent): { to: Seat | null; cards: string[] }[] => {
            if (e.type === "lookedAtCards") {
                if (e.until?.found && e.until.publicFound) {
                    return [
                        { to: e.privateTo, cards: e.cards.slice(0, -1) },
                        { to: null, cards: [e.cards.at(-1)!] },
                    ];
                }
                return [{ to: e.privateTo, cards: e.cards }];
            }
            if (e.type === "choseCards") return [{ to: e.privateTo, cards: [...e.kept, ...e.discarded] }];
            return [];
        };
        const looked = eventsAt[k].flatMap((e) => lookedBy(e));
        looked.forEach((l) => l.to === null && l.cards.forEach((c) => pub.add(c)));
        viewers.forEach((v, i) => {
            pub.forEach((c) => known[i].add(c));
            if (v !== null) {
                const p = s.players[v];
                p.hand.forEach((c) => known[i].add(c));
                p.finalScoring.forEach((c) => known[i].add(c));
                p.animals.forEach((a) => a.under?.forEach((c) => known[i].add(c)));
                s.pending.forEach((d) => d.seat === v && (isKeepDecision(d) || d.kind === "chooseCards") && d.options.forEach((c) => known[i].add(c)));
                looked.forEach((l) => l.to === v && l.cards.forEach((c) => known[i].add(c)));
            }
            knownAt[i][k] = new Set(known[i]);
        });
    });

    const strings = (o: unknown, out: Set<string>) => {
        if (typeof o === "string") out.add(o);
        else if (Array.isArray(o)) o.forEach((x) => strings(x, out));
        else if (o !== null && typeof o === "object") Object.values(o).forEach((x) => strings(x, out));
        return out;
    };

    let checked = 0;
    logs.forEach((log, i) => {
        const v = viewers[i];
        for (const { kind, body } of log) {
            const state = (body as { state: GameState | null }).state;
            // 这条消息是第几版的：局面消息看局面；日志（sync）看最后一版
            const k = state?.version ?? states.length - 1;
            const ok = knownAt[i][Math.min(k, states.length - 1)];
            const leaked = [...strings(body, new Set())].filter((x) => allCards.has(x) && !ok.has(x));
            expect(leaked, `${v === null ? "旁观的人" : `座位 ${v}`}收到的 ${kind}（第 ${k} 版）里有不该知道的牌`).toEqual([]);
            if (state !== null) {
                expect(state.rng).toBe(0);
                expect(state.board.deck.every((c) => c === HIDDEN)).toBe(true);
                state.players.forEach((p) => p.seat !== v && expect(p.hand.every((c) => c === HIDDEN)).toBe(true));
            }
            checked++;
        }
    });
    return checked;
}

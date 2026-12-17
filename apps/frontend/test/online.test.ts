// M3-3：联机模式下的桌面 store（指令、撤销交给服务器）、日志怎么接、路由、我的对局怎么排。
// 真的连服务器的部分（net.ts 的加入、重连）在浏览器里试过，见《改动说明-M3-3》。
import { applyMove, createGame, getLegalMoves, seatsToAct, toPlayerView, type GameState, type Move, type Seat } from "@ark/engine";
import { beforeEach, describe, expect, it } from "vitest";

import { href, parseRoute } from "../src/app/router";
import { leaveGame, send, setStorage, showOnline, undo, undoBlocked, useLocalGame, type OnlineLink, type Step } from "../src/local/localGame";
import { sortMyGames } from "../src/online/lists";
import { joinErrorText, mergeSnapshot, mergeUndone, requestErrorText } from "../src/online/net";
import type { MyGame } from "../src/online/types";

const g = () => useLocalGame.getState();

/** 假的联机：记下发了什么 */
function fakeLink(you: Seat | null) {
    const sent: Move[] = [];
    const calls = { undo: 0, leave: 0 };
    const link: OnlineLink = { you, send: (m) => void sent.push(m), undo: () => void calls.undo++, leave: () => void calls.leave++ };
    return { link, sent, calls };
}

/** 开一局 2 人局，摆成 you 座位看到的样子（和服务器发来的一样） */
function onlineTable(you: Seat | null, state: GameState = createGame({ playerCount: 2 }, "online-test"), steps: Step[] = []) {
    const f = fakeLink(you);
    showOnline({ start: { playerCount: 2, names: ["甲", "乙"], seed: "ABCDE" }, state: toPlayerView(state, you), steps, viewer: you ?? "public", online: f.link, notice: null });
    return f;
}

beforeEach(() => {
    setStorage(null);
    leaveGame();
});

describe("联机时的桌面", () => {
    it("指令先在自己的视图上查，过了才发给服务器，本地局面不动", () => {
        const f = onlineTable(0);
        const before = g().state;
        const move = getLegalMoves(g().state!, 0)[0];
        expect(send(0, move)).toBe(true);
        expect(f.sent).toEqual([move]);
        expect(g().state).toBe(before);
        expect(g().steps).toEqual([]);
    });

    it("查不过的不发，提示条上写原因", () => {
        const f = onlineTable(0);
        expect(send(0, { t: "endTurn" })).toBe(false);
        expect(f.sent).toEqual([]);
        expect(g().notice?.kind).toBe("error");
    });

    it("旁观的人发不了指令", () => {
        const f = onlineTable(null);
        const anyone = seatsToAct(g().state!)[0];
        expect(send(anyone, getLegalMoves(g().state!, anyone)[0])).toBe(false);
        expect(f.sent).toEqual([]);
    });

    it("撤销按引擎的规矩：自己的、没翻出新牌的那一步能撤；别人的不行；旁观不行", () => {
        let state = createGame({ playerCount: 2 }, "online-undo");
        const move = getLegalMoves(state, 1)[0];
        const r = applyMove(state, 1, move);
        state = r.state;
        const steps: Step[] = [{ seat: 1, move, events: r.events }];

        onlineTable(1, state, steps);
        expect(undoBlocked(g())).toBeNull();
        onlineTable(0, state, steps);
        expect(undoBlocked(g())).toBe("最后一步不是你走的，撤销不了");
        onlineTable(null, state, steps);
        expect(undoBlocked(g())).toBe("旁观的人不能撤销");
        onlineTable(1, state, []);
        expect(undoBlocked(g())).toBe("还没有能撤销的");
    });

    it("撤销、退出交给服务器", () => {
        const f = onlineTable(0);
        undo();
        expect(f.calls.undo).toBe(1);
        leaveGame();
        expect(f.calls.leave).toBe(1);
        expect(g().online).toBeNull();
        expect(g().state).toBeNull();
    });

    it("联机的局不存进本地试玩的存档", () => {
        const saved = new Map<string, string>();
        setStorage({ getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => void saved.set(k, v), removeItem: (k) => void saved.delete(k) });
        onlineTable(0);
        send(0, getLegalMoves(g().state!, 0)[0]);
        expect(saved.size).toBe(0);
    });

    it("本地试玩照旧：随时能撤", () => {
        expect(undoBlocked({ state: null, steps: [], auto: null, online: null })).toBe("还没有能撤销的");
    });
});

describe("日志怎么接", () => {
    const step = (seat: Seat) => ({ seat, move: { t: "endTurn" } as Move, events: [] });
    const steps = (n: number): Step[] => Array.from({ length: n }, () => step(0));

    it("开局：清空", () => {
        expect(mergeSnapshot(steps(3), 0, null)).toEqual([]);
    });
    it("正好是下一步：接上", () => {
        expect(mergeSnapshot(steps(2), 3, step(1))).toHaveLength(3);
    });
    it("中间漏了、版本号对不上：整份重新拿（null）", () => {
        expect(mergeSnapshot(steps(2), 5, step(1))).toBeNull();
        expect(mergeSnapshot(steps(2), 2, step(1))).toBeNull();
    });
    it("撤销：正好少一步就去掉最后一步，对不上重新拿", () => {
        expect(mergeUndone(steps(3), 2)).toHaveLength(2);
        expect(mergeUndone(steps(3), 1)).toBeNull();
        expect(mergeUndone([], 0)).toBeNull();
    });
});

describe("中文提示", () => {
    it("服务器的拒绝原因：房间的、引擎的、不认识的", () => {
        expect(requestErrorText({ reason: "not-host" })).toBe("只有房主可以做");
        expect(requestErrorText({ reason: "not-your-step" })).toBe("最后一步不是你走的，撤销不了");
        expect(requestErrorText({ reason: "what" })).toBe("服务器拒绝了：what");
    });
    it("进不了房间", () => {
        expect(joinErrorText("login-required")).toContain("先登录");
        expect(joinErrorText("room \"ABCDE\" not found")).toContain("没有这个房间");
        expect(joinErrorText("Failed to fetch")).toContain("连不上服务器");
    });
});

describe("路由", () => {
    it("认得出每一页，认不出的回首页", () => {
        expect(parseRoute("")).toEqual({ name: "home" });
        expect(parseRoute("#/")).toEqual({ name: "home" });
        expect(parseRoute("#/room/abcde")).toEqual({ name: "room", code: "ABCDE" });
        expect(parseRoute("#/room/ABCDE/watch")).toEqual({ name: "room", code: "ABCDE", watch: true });
        expect(parseRoute("#/room/AB")).toEqual({ name: "home" });
        expect(parseRoute("#/codex/animals")).toEqual({ name: "codex" });
        expect(parseRoute("#/local")).toEqual({ name: "local" });
        expect(parseRoute("#/about")).toEqual({ name: "about" });
        expect(parseRoute("#/dev/maps")).toEqual({ name: "maps" });
        expect(parseRoute("#/nope")).toEqual({ name: "home" });
    });
    it("网址来回转一遍不变", () => {
        for (const r of [{ name: "home" }, { name: "room", code: "XY2Z9" }, { name: "room", code: "XY2Z9", watch: true }, { name: "local" }, { name: "about" }] as const) {
            expect(parseRoute(href(r))).toEqual(r);
        }
    });
});

describe("我的对局怎么排", () => {
    const game = (code: string, o: Partial<MyGame> & { status?: "ended" | "playing"; acting?: Seat[] }): MyGame => ({
        code,
        createdAt: "2026-12-17T01:00:00Z",
        lastMoveAt: null,
        steps: 3,
        seats: [],
        abandonedAt: null,
        mySeat: 0,
        hidden: false,
        live: false,
        humans: 2,
        canAbandon: false,
        canDelete: false,
        ...o,
        outcome: { status: o.status ?? "playing", scores: [], ranks: [], acting: o.acting ?? [] },
    });

    it("轮到我的最前，没打完的其次，打完、弃了的在后面；隐藏的不列", () => {
        const list = sortMyGames([
            game("DONE1", { status: "ended", lastMoveAt: "2026-12-17T09:00:00Z" }),
            game("WAIT1", { acting: [1], lastMoveAt: "2026-12-17T08:00:00Z" }),
            game("TURN1", { acting: [0], lastMoveAt: "2026-12-17T02:00:00Z" }),
            game("WAIT2", { acting: [1], lastMoveAt: "2026-12-17T08:30:00Z" }),
            game("ABND1", { abandonedAt: "2026-12-17T05:00:00Z", acting: [0] }),
            game("HIDE1", { hidden: true, acting: [0] }),
        ]);
        expect(list.map((x) => x.code)).toEqual(["TURN1", "WAIT2", "WAIT1", "DONE1", "ABND1"]);
    });
});

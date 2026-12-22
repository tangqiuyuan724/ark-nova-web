// M7-5 变体行动卡：开局轮抽
import { describe, expect, it } from "vitest";
import {
    applyMove,
    checkInvariants,
    createGame,
    draftKeepPairs,
    getLegalMoves,
    pickRandomMove,
    seatsToAct,
    toPlayerView,
    validateMove,
    VARIANT_CARDS,
    variantType,
    type Decision,
    type GameState,
    type Move,
    type Seat,
} from "../../src/ark/index.js";
import { seeded, started } from "../helpers.js";

type Pick = Extract<Decision, { kind: "draftPick" }>;
const picks = (s: GameState) => s.pending.filter((d): d is Pick => d.kind === "draftPick");
const go = (s: GameState, seat: Seat, move: Move) => {
    const err = validateMove(s, seat, move);
    if (err !== null) throw new Error(`${err}：${JSON.stringify(move)}`);
    const r = applyMove(s, seat, move);
    expect(checkInvariants(r.state)).toEqual([]);
    return r.state;
};
const pick = (s: GameState, d: Pick, cards: string[]) => go(s, d.seat, { t: "decide", id: d.id, choice: { kind: "draftPick", cards } });

describe("变体行动卡轮抽（M7-5）", () => {
    it("20 张，每种 4 张", () => {
        expect(VARIANT_CARDS).toHaveLength(20);
        expect(VARIANT_CARDS.filter((c) => variantType(c) === "build")).toEqual(["build_1", "build_2", "build_3", "build_4"]);
    });

    it("每人发 3 张，留 1 传 2，留 1 传 1，最后 3 张留 2 张不同种；换掉同种的基础卡，位置不动", () => {
        let s = createGame({ playerCount: 3, variantCards: true }, "m75-a");
        expect(s.phase).toBe("setup");
        expect(s.pending.every((d) => d.kind === "draftPick")).toBe(true);
        const r1 = picks(s);
        expect(r1.map((d) => d.options.length)).toEqual([3, 3, 3]);
        const seen = new Set(r1.flatMap((d) => d.options));
        expect(seen.size).toBe(9);
        const order = s.turnOrder;
        const kept1 = new Map<Seat, string>();
        for (const d of r1) {
            kept1.set(d.seat, d.options[0]);
            s = pick(s, d, [d.options[0]]);
        }
        // 第 2 轮：收到上家（座次前一个）挑剩的 2 张
        const r2 = picks(s);
        for (const d of r2) {
            const from = order[(order.indexOf(d.seat) + order.length - 1) % order.length];
            const theirs = r1.find((x) => x.seat === from)!.options.slice(1);
            expect(d.options).toEqual(theirs);
        }
        for (const d of r2) s = pick(s, d, [d.options[0]]);
        const r3 = picks(s);
        for (const d of r3) {
            expect(d.options.length).toBeGreaterThanOrEqual(3);
            expect(d.options).toContain(kept1.get(d.seat));
        }
        const before = s.players.map((p) => p.actionSlots.map((c) => c.type));
        const chosen = new Map<Seat, string[]>();
        for (const d of r3) {
            const pair = draftKeepPairs(d.options)[0];
            chosen.set(d.seat, pair);
            s = pick(s, d, pair);
        }
        // 抽完了：排留牌，基础卡换成变体
        expect(s.draft).toBeUndefined();
        expect(s.pending.every((d) => d.kind === "keepCards")).toBe(true);
        for (const p of s.players) {
            expect(p.actionSlots.map((c) => c.type)).toEqual(before[p.seat]);
            const vs = p.actionSlots.filter((c) => c.variant !== undefined).map((c) => `${c.type}_${c.variant}`);
            expect(vs.sort()).toEqual([...chosen.get(p.seat)!].sort());
        }
    });

    it("同一轮大家都挑完才传；挑同种两张不行", () => {
        let s = createGame({ playerCount: 2, variantCards: true }, "m75-b");
        const [a, b] = picks(s);
        s = pick(s, a, [a.options[0]]);
        expect(picks(s)).toHaveLength(1);
        s = pick(s, b, [b.options[1]]);
        expect(picks(s).every((d) => d.round === 2)).toBe(true);
        for (const d of picks(s)) s = pick(s, d, [d.options[0]]);
        const d = picks(s)[0];
        expect(d.round).toBe(3);
        const same = d.options.find((x, i) => d.options.some((y, j) => j !== i && variantType(x) === variantType(y)));
        if (same !== undefined) {
            const other = d.options.find((y) => y !== same && variantType(y) === variantType(same))!;
            expect(validateMove(s, d.seat, { t: "decide", id: d.id, choice: { kind: "draftPick", cards: [same, other] } })).toBe("wrong-choice");
        }
        expect(validateMove(s, d.seat, { t: "decide", id: d.id, choice: { kind: "draftPick", cards: [d.options[0]] } })).toBe("wrong-count");
    });

    it("3 张同种：补一张别的种类", () => {
        let s = createGame({ playerCount: 2, variantCards: true }, "m75-c");
        // 手动搭：两人第 1 轮都是动物卡
        const ds = picks(s);
        const all = [...ds[0].options, ...ds[1].options, ...s.draft!.pool];
        const animals = ["animals_1", "animals_2", "animals_3", "animals_4"];
        const rest = all.filter((c) => !animals.includes(c));
        ds[0].options = ["animals_1", "animals_2", rest[1]];
        ds[1].options = ["animals_4", "animals_3", rest[0]];
        s.draft!.pool = rest.slice(2);
        const of = (seat: Seat) => picks(s).find((d) => d.seat === seat)!;
        const [s0, s1] = [ds[0].seat, ds[1].seat];
        s = pick(s, of(s0), [rest[1]]);
        s = pick(s, of(s1), ["animals_4"]);
        // 第 2 轮：座位 1 收到 [animals_1, animals_2]，座位 0 收到 [animals_3, rest0]
        s = pick(s, of(s1), ["animals_2"]);
        s = pick(s, of(s0), [rest[0]]);
        const r3 = of(s1);
        expect(r3.options.slice(0, 3)).toEqual(["animals_4", "animals_2", "animals_3"]);
        expect(r3.options).toHaveLength(4);
        expect(variantType(r3.options[3])).not.toBe("animals");
        expect(draftKeepPairs(r3.options).length).toBeGreaterThan(0);
    });

    it("别人看不到你挑的、手上的；不开变体时和原来一模一样", () => {
        const s = createGame({ playerCount: 2, variantCards: true }, "m75-d");
        const v = toPlayerView(s, 0);
        const theirs = v.pending.find((d) => d.seat === 1) as Pick;
        expect(theirs.options.every((c) => c === "?")).toBe(true);
        expect(v.draft!.pool.every((c) => c === "?")).toBe(true);
        expect((v.pending.find((d) => d.seat === 0) as Pick).options.every((c) => VARIANT_CARDS.includes(c))).toBe(true);
        // 收起来的留牌决定也藏起来
        expect(v.draft!.deferred.find((d) => d.seat === 1 && d.kind === "keepCards")).toBeDefined();
        const off = createGame({ playerCount: 2 }, "m75-d");
        expect(off.draft).toBeUndefined();
        expect(JSON.stringify(off.players)).not.toContain("variant");
    });

    it("随机走：从轮抽开始走 400 步，每步都合法、过不变量", () => {
        for (const n of [2, 3, 4] as const) {
            let s = createGame({ playerCount: n, variantCards: true }, `m75-walk-${n}`);
            const rnd = seeded(75 + n);
            for (let i = 0; i < 400 && s.phase !== "ended"; i++) {
                const seat = seatsToAct(s)[0];
                const moves = getLegalMoves(s, seat);
                expect(moves.length).toBeGreaterThan(0);
                s = go(s, seat, pickRandomMove(moves, rnd));
            }
            expect(s.phase).not.toBe("setup");
        }
    });

    it("开启自己选地图 + 变体行动卡：先选地图，再轮抽变体卡，最后留牌", () => {
        let s = createGame({ playerCount: 2, variantCards: true, chooseMaps: true }, "m75-map-first");
        expect(s.pending.every((d) => d.kind === "chooseMap")).toBe(true);
        expect(s.draft).toBeUndefined();
        for (const seat of s.turnOrder) {
            const d = s.pending.find((x) => x.seat === seat && x.kind === "chooseMap")!;
            s = go(s, seat, { t: "decide", id: d.id, choice: { kind: "chooseMap", map: "m1" } });
        }
        expect(s.pending.every((d) => d.kind === "draftPick")).toBe(true);
        expect(s.draft?.round).toBe(1);
        const rnd = seeded(99);
        while (s.draft) {
            const seat = seatsToAct(s)[0];
            s = go(s, seat, pickRandomMove(getLegalMoves(s, seat), rnd));
        }
        expect(s.pending.every((d) => d.kind === "keepCards")).toBe(true);
        for (const p of s.players) {
            expect(p.map).toBe("m1");
            expect(p.actionSlots.filter((c) => c.variant !== undefined)).toHaveLength(2);
        }
    });

    it("开了变体，轮抽完照常留牌开打；随机走几步不出错", () => {
        const s = started(4, "m75-e", { variantCards: true, marine: true });
        expect(s.phase).toBe("actions");
        for (const p of s.players) expect(p.actionSlots.filter((c) => c.variant !== undefined)).toHaveLength(2);
        expect(getLegalMoves(s, s.turn!).length).toBeGreaterThan(0);
    });
});

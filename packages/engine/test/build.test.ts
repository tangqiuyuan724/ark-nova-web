// M1-2：地图 A 的数据、建筑形状、放置规则、建造 I / II、放置奖励、X 标记行动、结束回合。
import { describe, expect, it } from "vitest";
import {
    applyMove,
    BUILDINGS,
    checkInvariants,
    clone,
    createGame,
    getLegalMoves,
    hexDistance,
    isKeepDecision,
    matchesShape,
    neighbors,
    nextRandom,
    orientations,
    pickRandomMove,
    seatsToAct,
    validateMove,
    validatePlacement,
    zooMap,
    type ActionType,
    type BuildSpec,
    type GameState,
    type HexId,
    type Move,
    type PlayerCount,
} from "../src/ark/index.js";
import { walkSeeds } from "./helpers.js";

function seeded(seed: number) {
    let s = seed;
    return () => {
        let r: number;
        [r, s] = nextRandom(s);
        return r;
    };
}

/** 开好一局、大家留完牌，轮到先手 */
function started(n: PlayerCount = 2, seed = "build"): GameState {
    let s = createGame({ playerCount: n }, seed);
    while (s.phase === "setup") {
        const d = s.pending.filter(isKeepDecision)[0];
        s = applyMove(s, d.seat, { t: "keepCards", keep: d.options.slice(0, 4) }).state;
    }
    return s;
}

/** 把某张行动卡挪到某个位置（0 起）、可以顺手升级 */
function putCard(s: GameState, seat: number, card: ActionType, slot: number, upgraded = false) {
    const slots = s.players[seat].actionSlots;
    const i = slots.findIndex((c) => c.type === card);
    const [c] = slots.splice(i, 1);
    c.upgraded = upgraded;
    slots.splice(slot, 0, c);
}

const MAP = zooMap("mA");
const hexOf = (pred: (h: (typeof MAP.hexes)[number]) => boolean) => MAP.hexes.filter(pred).map((h) => `${h.q},${h.r}`);
const build = (x: number, ...builds: BuildSpec[]): Move => ({ t: "build", x, builds });
const err = (s: GameState, move: Move) => validateMove(s, s.turn!, move);

describe("地图 A 的数据", () => {
    it("58 格：能盖的 42 格、岩石 7 格、水 9 格；放置奖励 12 个；要建造 II 的 2 格", () => {
        expect(MAP.hexes).toHaveLength(58);
        expect(hexOf((h) => h.terrain === "land")).toHaveLength(42);
        expect(hexOf((h) => h.terrain === "rock")).toHaveLength(7);
        expect(hexOf((h) => h.terrain === "water")).toHaveLength(9);
        expect(hexOf((h) => h.bonus !== undefined)).toHaveLength(12);
        expect(hexOf((h) => h.buildII === true)).toHaveLength(2);
        // 奖励和建造 II 都在能盖的格子上
        expect(MAP.hexes.filter((h) => (h.bonus !== undefined || h.buildII) && h.terrain !== "land")).toEqual([]);
    });

    it("开局每人地图上有一个空的 3 格饲养区和一个贩售亭", () => {
        const s = createGame({ playerCount: 3 }, "start");
        for (const p of s.players) {
            expect(p.buildings.map((b) => b.type).sort()).toEqual(["enclosure3", "kiosk"]);
            expect(p.buildings.find((b) => b.type === "enclosure3")?.occupied).toBe(false);
        }
        expect(checkInvariants(s)).toEqual([]);
    });
});

describe("建筑形状", () => {
    it("每种建筑有几种不同的摆法（转 6 个方向，特殊饲养区还能翻面）", () => {
        const n = (t: keyof typeof BUILDINGS) => orientations(BUILDINGS[t].shape, BUILDINGS[t].allowMirror).length;
        expect(n("enclosure1")).toBe(1);
        expect(n("enclosure2")).toBe(3);
        expect(n("enclosure3")).toBe(2);
        expect(n("enclosure4")).toBe(3);
        expect(n("enclosure5")).toBe(6);
        expect(n("pettingZoo")).toBe(6);
        expect(n("reptileHouse")).toBe(3);
        expect(n("largeBirdAviary")).toBe(6);
    });

    it("转过的形状认得，形状不对的不认", () => {
        // 3 格三角转 60° 以后的样子
        expect(matchesShape(["0,0", "1,-1", "1,0"], BUILDINGS.enclosure3.shape, false)).toBe(true);
        // 3 格排成一条直线不是三角
        expect(matchesShape(["0,0", "0,1", "0,2"], BUILDINGS.enclosure3.shape, false)).toBe(false);
        // 有重复格子的不认
        expect(matchesShape(["0,0", "0,0", "1,0"], BUILDINGS.enclosure3.shape, false)).toBe(false);
    });

    it("距离：相邻是 1，隔一格是 2", () => {
        expect(hexDistance("0,0", "1,0")).toBe(1);
        expect(hexDistance("0,0", "2,-1")).toBe(2);
        expect(neighbors("0,0")).toHaveLength(6);
    });
});

describe("放置规则（规则书第 10 页）", () => {
    const s = started();
    const p = s.players[s.turn!];
    const place = (b: keyof typeof BUILDINGS, hexes: HexId[], up = false) => validatePlacement(p, b, hexes, up);

    it("不能出界、不能盖岩石和水、不能盖已有的建筑", () => {
        expect(place("enclosure1", ["9,9"])).toBe("off-map");
        expect(place("enclosure1", ["1,-1"])).toBe("not-land"); // 岩石
        expect(place("enclosure1", ["2,-1"])).toBe("not-land"); // 水
        expect(place("enclosure1", ["0,3"])).toBe("covered"); // 开局的贩售亭
    });

    it("要贴着已有的建筑", () => {
        expect(place("enclosure1", ["4,0"])).toBe("not-adjacent");
        expect(place("enclosure1", ["1,2"])).toBeNull(); // 贴着开局的贩售亭
    });

    it("要建造 II 的格子、鸟禽馆和爬行馆，没升级不行", () => {
        const q = clone(p);
        // 先在旁边铺好，让 8,1 的邻居有建筑
        q.buildings.push({ type: "enclosure1", hexes: ["8,0"], occupied: false });
        expect(validatePlacement(q, "enclosure1", ["8,1"], false)).toBe("build-ii-space");
        expect(validatePlacement(q, "enclosure1", ["8,1"], true)).toBeNull();
        expect(place("reptileHouse", ["1,2", "3,1", "2,2", "1,3", "3,2"])).toBe("needs-build-ii");
    });

    it("贩售亭之间至少隔 2 格（距离 3）", () => {
        // 开局的贩售亭在 0,3
        const q = clone(p);
        q.buildings.push({ type: "enclosure1", hexes: ["1,2"], occupied: false });
        expect(validatePlacement(q, "kiosk", ["1,2"], false)).toBe("covered");
        expect(validatePlacement(q, "kiosk", ["2,1"], false)).toBe("kiosk-too-close"); // 距离 2
        q.buildings.push({ type: "enclosure1", hexes: ["2,1"], occupied: false });
        expect(validatePlacement(q, "kiosk", ["3,0"], false)).toBeNull(); // 距离 3
    });

    it("萌宠园每个动物园只能有一个", () => {
        const q = clone(p);
        q.buildings.push({ type: "pettingZoo", hexes: ["1,2", "2,1", "3,0"] });
        expect(validatePlacement(q, "pettingZoo", ["1,3", "2,2", "3,1"], false)).toBe("unique-building");
    });

    it("第一个建筑要碰到地图边（地图 A 开局就有建筑，用一张空地图试）", () => {
        const q = clone(p);
        q.buildings = [];
        expect(validatePlacement(q, "enclosure1", ["3,0"], false)).toBe("not-on-border");
        expect(validatePlacement(q, "enclosure1", ["0,2"], false)).toBeNull();
    });
});

describe("建造行动", () => {
    it("建造 I：强度 = 位置 + X 标记；每格 2 元；造完卡挪到 1 号位；做完才能结束回合", () => {
        const s = started();
        const seat = s.turn!;
        putCard(s, seat, "build", 1); // 强度 2
        expect(err(s, { t: "endTurn" })).toBe("not-acted");
        expect(err(s, build(0, { building: "enclosure3", hexes: ["1,2", "1,3", "2,2"] }))).toBe("too-big");
        s.players[seat].xTokens = 1;
        const r = applyMove(s, seat, build(1, { building: "enclosure3", hexes: ["1,2", "1,3", "2,2"] }));
        const p = r.state.players[seat];
        expect(p.money).toBe(25 - 6);
        expect(p.xTokens).toBe(0);
        expect(p.actionSlots[0].type).toBe("build");
        expect(r.events[0]).toMatchObject({ type: "action", card: "build", strength: 3, x: 1 });
        expect(err(r.state, build(0, { building: "enclosure1", hexes: ["0,2"] }))).toBe("already-acted");
        const next = applyMove(r.state, seat, { t: "endTurn" }).state;
        expect(next.turn).not.toBe(seat);
        expect(next.acted).toBe(false);
        expect(checkInvariants(next)).toEqual([]);
    });

    it("建造 I 只能造一个；钱不够不行；不能什么都不造", () => {
        const s = started();
        const seat = s.turn!;
        putCard(s, seat, "build", 4);
        expect(err(s, build(0))).toBe("nothing-to-do");
        expect(err(s, build(0, { building: "enclosure1", hexes: ["0,2"] }, { building: "pavilion", hexes: ["1,2"] }))).toBe("too-many-buildings");
        s.players[seat].money = 3;
        expect(err(s, build(0, { building: "enclosure2", hexes: ["1,2", "2,2"] }))).toBe("not-enough-money");
    });

    it("建造 II：几个不同的建筑，面积加起来 ≤ 强度；同一种不能造两个", () => {
        const s = started();
        const seat = s.turn!;
        putCard(s, seat, "build", 4, true); // 强度 5
        expect(err(s, build(0, { building: "enclosure1", hexes: ["0,2"] }, { building: "enclosure1", hexes: ["1,2"] }))).toBe("same-building-twice");
        expect(
            err(s, build(0, { building: "enclosure3", hexes: ["1,2", "1,3", "2,2"] }, { building: "enclosure3", hexes: ["2,1", "3,0", "3,1"] })),
        ).toBe("same-building-twice");
        expect(
            err(s, build(0, { building: "enclosure4", hexes: ["1,2", "2,1", "3,1", "2,2"] }, { building: "enclosure2", hexes: ["0,2", "0,1"] })),
        ).toBe("too-big");
        const r = applyMove(s, seat, build(0, { building: "enclosure2", hexes: ["1,2", "2,2"] }, { building: "pavilion", hexes: ["0,2"] }, { building: "kiosk", hexes: ["3,1"] }));
        expect(r.state.players[seat].buildings).toHaveLength(5);
        expect(r.state.players[seat].money).toBe(25 - 8);
        expect(r.state.players[seat].appeal).toBe(s.players[seat].appeal + 1); // 休憩亭 +1
    });

    it("前一个建筑盖到的钱，能给后一个付钱（一个一个造、一个一个付）", () => {
        const s = started();
        const seat = s.turn!;
        putCard(s, seat, "build", 4, true);
        // 2,3 是 5 元奖励（偏移坐标 (2,4)），贴着开局的饲养区
        expect(MAP.hexes.find((h) => h.q === 2 && h.r === 3)?.bonus).toBe("money5");
        s.players[seat].money = 2;
        const small: BuildSpec = { building: "enclosure1", hexes: ["2,3"] };
        const two: BuildSpec = { building: "enclosure2", hexes: ["1,2", "2,2"] };
        expect(err(s, build(0, small, two))).toBeNull();
        const r = applyMove(s, seat, build(0, small, two));
        expect(r.state.players[seat].money).toBe(2 - 2 + 5 - 4);
        // 反过来先造 2 格的就不够钱
        expect(err(s, build(0, two, small))).toBe("not-enough-money");
    });

    it("放置奖励：X 标记、2 声望、唤醒工人、从声望范围内的展示区拿 1 张", () => {
        const s = started();
        const seat = s.turn!;
        putCard(s, seat, "build", 4, true);
        const p = s.players[seat];
        // 先铺一条路到奖励格旁边
        p.buildings.push({ type: "enclosure1", hexes: ["0,2"], occupied: false }, { type: "enclosure2", hexes: ["1,2", "2,1"], occupied: false });
        // 0,1 X 标记；0,0 2 声望；2,1 是"拿 1 张"
        expect(MAP.hexes.find((h) => h.q === 0 && h.r === 1)?.bonus).toBe("xToken");
        expect(MAP.hexes.find((h) => h.q === 0 && h.r === 0)?.bonus).toBe("reputation2");
        const r = applyMove(s, seat, build(0, { building: "enclosure2", hexes: ["0,1", "0,0"] }));
        expect(r.state.players[seat].xTokens).toBe(1);
        expect(r.state.players[seat].reputation).toBe(3);

        // 抽 1 张（牌库，或者声望范围内的展示区）：排成待决定，做完才能结束回合；声望 1 只能拿第 1 格
        const t = started(2, "take");
        const tseat = t.turn!;
        putCard(t, tseat, "build", 4, true);
        t.players[tseat].buildings.push({ type: "enclosure1", hexes: ["1,2"], occupied: false });
        expect(MAP.hexes.find((h) => h.q === 2 && h.r === 1)?.bonus).toBe("cardInRange");
        const r2 = applyMove(t, tseat, build(0, { building: "enclosure1", hexes: ["2,1"] }));
        const d = r2.state.pending[0];
        expect(d).toMatchObject({ kind: "drawCards", seat: tseat, remaining: 1, range: 1, thenDiscard: 0 });
        expect(validateMove(r2.state, tseat, { t: "endTurn" })).toBe("decision-pending");
        const pick = (deck: number, slots: number[]) => ({ t: "decide" as const, id: d.id, choice: { kind: "drawCards" as const, deck, slots } });
        expect(validateMove(r2.state, tseat, pick(0, [1]))).toBe("out-of-range");
        expect(validateMove(r2.state, tseat, pick(1, [0]))).toBe("wrong-draw-count");
        expect(validateMove(r2.state, tseat, pick(0, []))).toBe("wrong-draw-count");
        // 也可以从牌库抽
        const top = r2.state.board.deck[0];
        const fromDeck = applyMove(r2.state, tseat, pick(1, []));
        expect(fromDeck.state.players[tseat].hand).toContain(top);
        expect(fromDeck.state.pending).toEqual([]);
        const first = r2.state.board.display[0];
        const r3 = applyMove(r2.state, tseat, pick(0, [0]));
        expect(r3.state.players[tseat].hand).toContain(first);
        expect(r3.state.board.display[0]).toBeNull();
        // 回合结束补展示区：后面的往前挪，最后一格从牌库补
        const deckTop = r3.state.board.deck[0];
        const r4 = applyMove(r3.state, tseat, { t: "endTurn" });
        expect(r4.state.board.display).toEqual([...r3.state.board.display.slice(1), deckTop]);
        expect(checkInvariants(r4.state)).toEqual([]);
    });

    it("盖满整张地图 +7 吸引力，只给一次", () => {
        const s = started();
        const seat = s.turn!;
        putCard(s, seat, "build", 4, true);
        const p = s.players[seat];
        const land = hexOf((h) => h.terrain === "land");
        const covered = new Set(p.buildings.flatMap((b) => b.hexes));
        const last = "4,0";
        // 除了 4,0 都盖上（一格一格的饲养区，测试里直接摆）
        for (const h of land) if (!covered.has(h) && h !== last) p.buildings.push({ type: "enclosure1", hexes: [h], occupied: false });
        const before = p.appeal;
        const r = applyMove(s, seat, build(0, { building: "pavilion", hexes: [last] }));
        expect(r.state.players[seat].appeal).toBe(before + 1 + 7);
        expect(r.state.players[seat].fullMapBonus).toBe(true);
    });
});

describe("X 标记在行动开始前花掉（规则书第 8 页）", () => {
    it("手上 5 个、用 1 个建造、盖到 +1 X 标记：最后还是 5 个（新拿的不会因为满了被丢掉）", () => {
        const s = started(2);
        const seat = s.turn!;
        putCard(s, seat, "build", 0); // 强度 1，加 1 个 X 标记 = 2
        s.players[seat].xTokens = 5;
        // "0,1" 是 +1 X 标记的格子，"0,2" 挨着开局的贩售亭
        const r = applyMove(s, seat, build(1, { building: "enclosure2", hexes: ["0,1", "0,2"] }));
        expect(r.state.players[seat].xTokens).toBe(5);
        expect(r.events[0]).toMatchObject({ type: "action", card: "build", strength: 2, x: 1 });
    });
});

describe("X 标记行动（规则书第 18 页）", () => {
    it("任选一张行动卡挪到 1 号位，拿 1 个 X 标记；已经有 5 个就不行", () => {
        const s = started();
        const seat = s.turn!;
        const card = s.players[seat].actionSlots[3].type;
        const r = applyMove(s, seat, { t: "xToken", card });
        expect(r.state.players[seat].xTokens).toBe(1);
        expect(r.state.players[seat].actionSlots[0].type).toBe(card);
        s.players[seat].xTokens = 5;
        expect(err(s, { t: "xToken", card })).toBe("x-full");
    });
});

describe("随机走", () => {
    // M1-3 有了卡牌行动，任何时候都有路可走（M1-2 时钱花光、X 标记攒满会卡住）
    it.each([2, 3, 4] as PlayerCount[])("%i 人局：随机电脑走 300 步，每一步都有路可走、都过不变量", (n) => {
        for (const seed of walkSeeds([1, 2, 3])) {
            const random = seeded(seed * 100 + n);
            let s = createGame({ playerCount: n }, `random-${n}-${seed}`);
            for (let step = 0; step < 300; step++) {
                if (s.phase === "ended") break; // 打完了（M1-8 起随机对局会打到终局）
                const seat = seatsToAct(s)[0];
                const moves = getLegalMoves(s, seat);
                expect(moves.length).toBeGreaterThan(0);
                s = applyMove(s, seat, pickRandomMove(moves, random)).state;
                expect(checkInvariants(s)).toEqual([]);
            }
            // 走了这么多步，总有人造过建筑
            expect(s.players.some((p) => p.buildings.length > 2)).toBe(true);
        }
    });
});

// 联机要用的两件事（M3-1，《实现计划-M3-联机上线》2.3、2.4 节）：
//  - 撤销的规矩（validateUndo）
//  - 前端只拿自己座位的视图：引擎的只读函数在视图上算的，要和在完整局面上算的一样
import { describe, expect, it } from "vitest";
import {
    applyMove,
    createGame,
    getLegalMoves,
    HIDDEN,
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
    type Seat,
    type SetupOptions,
} from "../src/ark/index.js";
import { LONG_TESTS, seeded, started } from "./helpers.js";

describe("撤销的规矩", () => {
    it("还没走过、游戏结束了、最后一步是别人走的：都不能撤销", () => {
        const s = started(2);
        expect(validateUndo(s, 0, undefined)).toBe("nothing-to-undo");
        expect(validateUndo(s, 0, { seat: 1, events: [] })).toBe("not-your-step");
        expect(validateUndo({ ...s, phase: "ended" }, 0, { seat: 0, events: [] })).toBe("game-over");
    });

    it("翻出新信息的一步撤销不了：抽牌、洗牌、补展示区、翻开展示区", () => {
        const s = started(2);
        const reveals: GameEvent[] = [
            { type: "drewCards", seat: 0, cards: ["A401"], privateTo: 0 },
            { type: "deckReshuffled", count: 30 },
            { type: "displayRefilled", cards: ["A401"] },
            { type: "displayRevealed", cards: ["A401"] },
        ];
        for (const e of reveals) expect(validateUndo(s, 0, { seat: 0, events: [e] }), e.type).toBe("reveals-info");
    });

    it("真打一步：建造（不翻牌）能撤销；卡牌行动抽牌以后不能", () => {
        let s = started(2, "undo");
        const seat = s.turn!;
        const build = getLegalMoves(s, seat).find((m) => m.t === "build")!;
        const built = applyMove(s, seat, build);
        expect(validateUndo(built.state, seat, { seat, events: built.events })).toBeNull();
        expect(validateUndo(built.state, 1 - seat, { seat, events: built.events })).toBe("not-your-step");

        const cards: Move = { t: "cards", x: 0 };
        expect(validateMove(s, seat, cards)).toBeNull();
        const drew = applyMove(s, seat, cards);
        expect(drew.events.some((e) => e.type === "drewCards")).toBe(true);
        expect(validateUndo(drew.state, seat, { seat, events: drew.events })).toBe("reveals-info");
        s = drew.state;
    });
});

/** 随机打一局，每一步对每个该做事的人调 check(局面, 座位) */
function randomGame(n: PlayerCount, seed: string, check: (s: GameState, seat: Seat) => void, maxSteps = 2000, opts: Omit<SetupOptions, "playerCount"> = {}) {
    const random = seeded(seed.length * 7919 + n);
    let s = createGame({ playerCount: n, ...opts }, seed);
    for (let step = 0; step < maxSteps && s.phase !== "ended"; step++) {
        const seats = seatsToAct(s);
        for (const seat of seats) check(s, seat);
        const seat = seats[Math.floor(random() * seats.length)];
        const moves = getLegalMoves(s, seat);
        const move = pickRandomMove(moves, random);
        s = applyMove(s, seat, move).state;
    }
    return s;
}

describe("前端只有自己的视图时，算出来的和完整局面一样", () => {
    // 每个能做事的人：他所有的合法走法，在视图上也合法；视图上列出来的走法和完整局面上的一样
    // 平时只打一局 3 人局；ARK_LONG_TESTS=1 时 2、3、4 人各一局
    const all: [PlayerCount, string][] = [
        [2, "view-a"],
        [3, "view-b"],
        [4, "view-c"],
    ];
    // M7-6：开着海洋世界、变体行动卡、随机地图也一样（新大学翻牌、轮抽、标示这些都要在视图上算得对）
    type Game = [PlayerCount, string, Omit<SetupOptions, "playerCount">];
    const marine: Game = [2, "view-marine-a", { marine: true, variantCards: true, randomMaps: true }];
    const games: Game[] = [...(LONG_TESTS ? all : all.slice(1, 2)).map(([n, seed]): Game => [n, seed, {}]), marine, ...(LONG_TESTS ? [[4, "view-marine-c", marine[2]] as Game] : [])];
    for (const [n, seed, opts] of games) {
        it(`${n} 人局随机打完一局，每一步都对得上${opts.marine ? "（海洋世界 + 变体行动卡）" : ""}`, () => {
            let checked = 0;
            const end = randomGame(n, seed, (s, seat) => {
                const view = toPlayerView(s, seat);
                const full = getLegalMoves(s, seat);
                const seen = getLegalMoves(view, seat);
                expect(key(seen), `第 ${s.version} 步，座位 ${seat}：视图上列出的走法不一样`).toEqual(key(full));
                for (const m of full) {
                    expect(validateMove(view, seat, m), `第 ${s.version} 步，座位 ${seat}：${JSON.stringify(m)}`).toBeNull();
                    checked++;
                }
            }, opts.marine ? 4000 : 2000, opts);
            expect(end.phase).toBe("ended");
            expect(checked).toBeGreaterThan(100);
        }, 120_000);
    }
});

const key = (moves: readonly Move[]) => moves.map((m) => JSON.stringify(m)).sort();

describe("指令按座位过滤（联机发日志用）", () => {
    it("别人留了、弃了哪几张，手动弃的哪张：换成 HIDDEN，张数还在；自己的、公开的指令不动", () => {
        const keep: Move = { t: "keepCards", keep: ["A", "B", "C", "D"] };
        expect(moveForViewer(keep, 0, 0)).toEqual(keep);
        expect(moveForViewer(keep, 0, 1)).toEqual({ t: "keepCards", keep: [HIDDEN, HIDDEN, HIDDEN, HIDDEN] });
        expect(moveForViewer(keep, 0, null)).toEqual({ t: "keepCards", keep: [HIDDEN, HIDDEN, HIDDEN, HIDDEN] });
        const discard: Move = { t: "decide", id: "d1", choice: { kind: "discardCards", cards: ["A", "B"] } };
        expect(moveForViewer(discard, 1, 0)).toEqual({ t: "decide", id: "d1", choice: { kind: "discardCards", cards: [HIDDEN, HIDDEN] } });
        const final: Move = { t: "decide", id: "d2", choice: { kind: "discardFinalScoring", card: "F001" } };
        expect(moveForViewer(final, 1, 0)).toEqual({ t: "decide", id: "d2", choice: { kind: "discardFinalScoring", card: HIDDEN } });
        const manual: Move = { t: "manual", op: { op: "discard", card: "A" } };
        expect(JSON.stringify(moveForViewer(manual, 1, 0))).not.toContain('"A"');
        const build: Move = { t: "build", x: 0, builds: [] };
        expect(moveForViewer(build, 1, 0)).toBe(build);
    });
});

// M1-8：游戏结束的两种触发、最后一回合、终局计分（M5-5 起自动算）、成绩和平分；随机电脑打完整局。
import { describe, expect, it } from "vitest";
import {
    applyMove,
    checkInvariants,
    computeResult,
    createGame,
    decisionWait,
    eventsForViewer,
    getLegalMoves,
    HIDDEN,
    markersMet,
    pickRandomMove,
    seatsToAct,
    toPlayerView,
    validateMove,
    validateUndo,
    type GameEvent,
    type GameState,
    type Move,
    type PlayerCount,
} from "../src/ark/index.js";
import { LONG_TESTS, seeded, started } from "./helpers.js";

const pendingOf = (s: GameState, kind: string) => s.pending.filter((d) => d.kind === kind);
const decide = (s: GameState, seat: number, id: string, choice: object) => applyMove(s, seat, { t: "decide", id, choice } as unknown as Move);

/** 让某人的两个标记正好碰上：保护点 10 → 目标数 94 */
function meet(s: GameState, seat: number) {
    s.players[seat].conservation = 10;
    s.players[seat].appeal = 94;
}

/** 轮到的人走一回合（X 标记行动 + 结束回合）；进了休息就把休息走完 */
function quickTurn(s: GameState, before?: (s: GameState) => void): { s: GameState; events: GameEvent[] } {
    const seat = s.turn!;
    s.players[seat].xTokens = 0;
    before?.(s);
    s = applyMove(s, seat, { t: "xToken", card: "cards" }).state;
    const r = applyMove(s, seat, { t: "endTurn" });
    s = r.state;
    // 休息里的决定都挑第一种答掉（休息完进了终局计分就停，不替人填分）
    while (s.phase === "break") {
        const who = seatsToAct(s)[0];
        s = applyMove(s, who, getLegalMoves(s, who).find((m) => m.t === "decide")!).state;
    }
    expect(checkInvariants(s)).toEqual([]);
    return { s, events: r.events };
}

/** 把休息标记推到终点（叫休息） */
const callBreak = (s: GameState) => {
    const seat = s.turn!;
    const r = applyMove(s, seat, { t: "manual", op: { op: "break", delta: s.board.breakRemaining } });
    Object.assign(s, r.state);
};

describe("游戏结束：两种触发（规则书第 19 页）", () => {
    it("回合结束时自己的两个标记碰上：别人（不含他）各再走一回合，再轮到他时改成终局计分", () => {
        let s = started(3, "end-turn");
        const [a, b, c] = [s.turn!, (s.turn! + 1) % 3, (s.turn! + 2) % 3];
        meet(s, a);
        let r = quickTurn(s);
        s = r.s;
        expect(r.events).toContainEqual({ type: "gameEndTriggered", seat: a, during: "turn", lastTurns: [b, c] });
        expect(s.turn).toBe(b);
        r = quickTurn(s);
        s = r.s;
        expect(s.turn).toBe(c);
        expect(s.endGame!.lastTurns).toEqual([c]);
        r = quickTurn(s);
        s = r.s;
        expect(s.phase).toBe("finalScoring");
        expect(s.turn).toBeNull();
        expect(r.events).toContainEqual({ type: "phase", phase: "finalScoring", turn: null });
    });

    it("差一点没碰上不触发；回合结束时只看这一回合的人", () => {
        let s = started(2, "end-not-yet");
        const [a, b] = [s.turn!, 1 - s.turn!];
        s.players[a].conservation = 10;
        s.players[a].appeal = 93; // 目标数 94
        meet(s, b); // b 碰上了，但这是 a 的回合
        s = quickTurn(s).s;
        expect(s.endGame).toBeNull();
        expect(s.turn).toBe(b);
        // 到 b 自己的回合结束才触发
        const r = quickTurn(s);
        expect(r.events).toContainEqual({ type: "gameEndTriggered", seat: b, during: "turn", lastTurns: [a] });
    });

    it("越过了也算（吸引力比目标数多）", () => {
        expect(markersMet(100, 10)).toBe(true);
        expect(markersMet(93, 10)).toBe(false);
    });

    it("休息里碰上：所有人（含他）各再走一回合，从休息完轮到的人开始", () => {
        let s = started(2, "end-break");
        const [a, b] = [s.turn!, 1 - s.turn!];
        meet(s, b); // a 的回合结束时不看 b；休息里看所有人
        const r = quickTurn(s, callBreak);
        s = r.s;
        expect(s.endGame).toMatchObject({ triggeredBy: b, during: "break" });
        expect(s.endGame!.lastTurns).toEqual([b, a]);
        expect(s.turn).toBe(b);
        s = quickTurn(s).s;
        expect(s.turn).toBe(a);
        s = quickTurn(s).s;
        expect(s.phase).toBe("finalScoring");
    });

    it("最后几回合里照常能叫休息、照常休息；休息完接着走剩下的最后回合", () => {
        let s = started(3, "end-break-in-last");
        const [a, b, c] = [s.turn!, (s.turn! + 1) % 3, (s.turn! + 2) % 3];
        meet(s, a);
        s = quickTurn(s).s; // 触发，剩 b、c
        const r = quickTurn(s, callBreak); // b 叫休息
        s = r.s;
        expect(r.events).toContainEqual({ type: "phase", phase: "break", turn: null });
        expect(s.phase).toBe("actions");
        expect(s.turn).toBe(c);
        expect(s.endGame!.lastTurns).toEqual([c]);
        s = quickTurn(s).s;
        expect(s.phase).toBe("finalScoring");
    });

    it("最后一个人在最后一回合叫了休息：先休息完，再终局计分", () => {
        let s = started(2, "end-break-last");
        const [a] = [s.turn!];
        meet(s, a);
        s = quickTurn(s).s;
        const r = quickTurn(s, callBreak);
        s = r.s;
        expect(r.events).toContainEqual({ type: "phase", phase: "break", turn: null });
        expect(s.phase).toBe("finalScoring");
    });

    it("已经进入结束了，别人再碰上也不重新触发", () => {
        let s = started(3, "end-once");
        const [a, b, c] = [s.turn!, (s.turn! + 1) % 3, (s.turn! + 2) % 3];
        meet(s, a);
        s = quickTurn(s).s;
        meet(s, b);
        const r = quickTurn(s);
        expect(r.events.some((e) => e.type === "gameEndTriggered")).toBe(false);
        expect(r.s.endGame!.lastTurns).toEqual([c]);
    });
});

/** 走到终局计分（有人到过保护点 10 的不用弃牌，直接算完、打完） */
function toFinalScoring(n: PlayerCount, seed: string, conservation10 = false): GameState {
    let s = started(n, seed);
    s.board.conservation10 = conservation10;
    meet(s, s.turn!);
    for (let i = 0; i < n; i++) s = quickTurn(s).s;
    expect(s.phase).toBe(conservation10 ? "ended" : "finalScoring");
    return s;
}

/** 都弃掉第 2 张终局计分卡 */
function discardAll(s: GameState): { s: GameState; events: GameEvent[] } {
    let events: GameEvent[] = [];
    for (const d of pendingOf(s, "discardFinalScoring")) {
        const r = decide(s, d.seat, d.id, { kind: "discardFinalScoring", card: s.players[d.seat].finalScoring[1] });
        s = r.state;
        events = r.events;
    }
    return { s, events };
}

describe("终局计分（M5-5 自动算）", () => {
    it("没人到过保护点 10：每人先弃一张终局计分卡，大家弃完自动算分、打完", () => {
        const s0 = toFinalScoring(3, "fs-discard");
        expect(pendingOf(s0, "discardFinalScoring").map((d) => d.seat).sort()).toEqual([0, 1, 2]);
        expect(s0.pending.every((d) => d.kind === "discardFinalScoring")).toBe(true);
        expect(getLegalMoves(s0, 0).every((m) => m.t === "decide" && m.choice.kind === "discardFinalScoring")).toBe(true);
        const { s, events } = discardAll(s0);
        expect(s.players.every((p) => p.finalScoring.length === 1)).toBe(true);
        expect(s.phase).toBe("ended");
        expect(events.filter((e) => e.type === "finalScore")).toHaveLength(3);
        expect(checkInvariants(s)).toEqual([]);
    });

    it("有人到过保护点 10（当时已经弃过了）：不再弃，最后一回合走完直接算完", () => {
        const s = toFinalScoring(2, "fs-no-discard", true);
        expect(s.pending).toEqual([]);
        expect(s.result!.players).toHaveLength(2);
    });

    it("加的分就是明细的合计；加上去不拿轨道上的奖励；成绩里带着明细", () => {
        let s = toFinalScoring(2, "fs-fill");
        s.players[0].conservation = 1;
        s.players[0].appeal = 50;
        const before = JSON.parse(JSON.stringify(s)) as GameState;
        const r = discardAll(s);
        s = r.s;
        const mine = r.events.find((e) => e.type === "finalScore" && e.seat === 0);
        if (mine?.type !== "finalScore") throw new Error();
        const cp = mine.items.reduce((n, i) => n + i.conservation, 0);
        const ap = mine.items.reduce((n, i) => n + i.appeal, 0);
        expect(mine.conservation).toBe(cp);
        expect(s.players[0].conservation).toBe(1 + cp);
        expect(s.players[0].appeal).toBe(50 + ap);
        expect(mine.items.filter((i) => i.kind === "final").map((i) => i.source)).toEqual(s.players[0].finalScoring);
        expect(s.players[0].conservationBonuses).toEqual(before.players[0].conservationBonuses);
        expect(s.result!.players.find((p) => p.seat === 0)!.breakdown).toEqual(mine.items);
    });

    it("打完：出成绩；之后什么都不能走", () => {
        const s = toFinalScoring(2, "fs-done", true);
        expect(s.phase).toBe("ended");
        expect(s.result!.winners.length).toBeGreaterThan(0);
        expect(seatsToAct(s)).toEqual([]);
        expect(getLegalMoves(s, 0)).toEqual([]);
        expect(validateMove(s, 0, { t: "endTurn" })).toBe("game-over");
        expect(checkInvariants(s)).toEqual([]);
    });

    it("终局计分（弃牌）时不能做主行动、不能用工具箱、不能结束回合", () => {
        const s = toFinalScoring(2, "fs-locked");
        expect(validateMove(s, 0, { t: "xToken", card: "cards" })).toBe("wrong-phase");
        expect(validateMove(s, 0, { t: "manual", op: { op: "money", delta: 1 } })).toBe("wrong-phase");
        expect(validateMove(s, 0, { t: "endTurn" })).toBe("wrong-phase");
    });
});

describe("成绩和平分", () => {
    function scored(rows: [appeal: number, conservation: number, supports: number][]) {
        const s = started(rows.length as PlayerCount, "result");
        rows.forEach(([appeal, conservation, supports], seat) => {
            Object.assign(s.players[seat], { appeal, conservation, leftTaken: [0, 1, 2, 3, 4, 5, 6].slice(0, supports) });
        });
        return computeResult(s);
    }

    it("胜利分高的赢", () => {
        const r = scored([
            [72, 16, 0], // −4
            [79, 18, 0], // +9
        ]);
        expect(r.winners).toEqual([1]);
        expect(r.players.map((p) => p.seat)).toEqual([1, 0]);
    });

    it("胜利分一样：支持过保护项目多的赢", () => {
        const r = scored([
            [76, 16, 2],
            [70, 18, 3],
            [50, 10, 5], // −44
        ]);
        expect(r.players.map((p) => [p.seat, p.victoryPoints, p.supports, p.rank])).toEqual([
            [1, 0, 3, 1],
            [0, 0, 2, 2],
            [2, -44, 5, 3],
        ]);
        expect(r.winners).toEqual([1]);
    });

    it("胜利分、支持次数都一样：并列", () => {
        const r = scored([
            [76, 16, 2],
            [70, 18, 2],
        ]);
        expect(r.winners.sort()).toEqual([0, 1]);
        expect(r.players.every((p) => p.rank === 1)).toBe(true);
    });

    it("大家都是负分也照样排名次", () => {
        const r = scored([
            [40, 5, 0],
            [45, 5, 0],
        ]);
        expect(r.winners).toEqual([1]);
    });
});

describe("视图", () => {
    it("打完之前看不到别人的终局计分卡；打完以后翻开（手牌还是看不到）；算的分大家都看得到", () => {
        const s0 = toFinalScoring(2, "fs-view");
        expect(toPlayerView(s0, 0).players[1].finalScoring.every((c) => c === HIDDEN)).toBe(true);
        const { s, events } = discardAll(s0);
        const v = toPlayerView(s, 0);
        expect(v.players[1].finalScoring).toEqual(s.players[1].finalScoring);
        expect(v.players[1].hand.every((c) => c === HIDDEN)).toBe(true);
        expect(eventsForViewer(events, 0).some((e) => e.type === "finalScore" && e.seat === 1)).toBe(true);
    });
});

/**
 * 随机电脑打完整局（CI 里每种人数打几局；1000 局的版本用 npm run sim，结果写在《改动说明-M1-8》里）
 */
describe("随机电脑打完整局", () => {
    // 平时每种人数打 1 局；ARK_LONG_TESTS=1 时打 4 局（helpers.ts 的 LONG_TESTS）
    it.each([2, 3, 4] as PlayerCount[])("%i 人局：打几局，每局都打到出成绩，每步都过不变量、别人的牌漏不出去", (n) => {
        for (let game = 0; game < (LONG_TESTS ? 4 : 1); game++) {
            const random = seeded(1000 * n + game);
            let s = createGame({ playerCount: n }, `full-${n}-${game}`);
            let step = 0;
            for (; s.phase !== "ended"; step++) {
                if (step > 5000) throw new Error(`第 ${game} 局走了 5000 步还没打完`);
                const seat = seatsToAct(s)[0];
                const moves = getLegalMoves(s, seat);
                if (moves.length === 0) throw new Error(`第 ${game} 局第 ${step} 步：座位 ${seat} 没路可走（${s.phase}）`);
                const r = applyMove(s, seat, pickRandomMove(moves, random));
                s = r.state;
                const problems = checkInvariants(s);
                if (problems.length > 0) throw new Error(`第 ${game} 局第 ${step} 步：${problems.join("；")}`);
                // 别人的手牌、终局计分卡、牌库在视图里只剩张数
                if (step % 50 === 0) {
                    const viewer = (seat + 1) % n;
                    const v = toPlayerView(s, viewer);
                    expect(v.board.deck.every((c) => c === HIDDEN)).toBe(true);
                    expect(v.players[seat].hand.every((c) => c === HIDDEN)).toBe(true);
                }
            }
            expect(s.result!.players).toHaveLength(n);
            expect(s.result!.winners.length).toBeGreaterThan(0);
            expect(s.endGame!.lastTurns).toEqual([]);
        }
    });
});

describe("弃终局计分卡（12-18 13:17）：先弃完才做自己别的决定；大家都弃完才能结束回合；到 10 的那一步、弃的那一步都不能撤销", () => {
    it("自己别的决定、指令要等先弃；别人照样能弃；结束回合要等所有人都弃完", () => {
        let s = started();
        const seat = s.turn!;
        const other = ((seat + 1) % 2) as 0 | 1;
        s.acted = true;
        s.pending = [
            { id: "d1", seat, kind: "conservationTile", space: 8 },
            { id: "d2", seat, kind: "discardFinalScoring" },
            { id: "d3", seat: other, kind: "discardFinalScoring" },
        ];
        const tile = { t: "decide", id: "d1", choice: { kind: "conservationTile", tile: null } } as const;
        expect(decisionWait(s, s.pending[0])).toBe("finalDiscard");
        expect(validateMove(s, seat, tile)).not.toBeNull();
        expect(getLegalMoves(s, seat).every((m) => m.t === "decide" && m.id === "d2")).toBe(true);
        expect(seatsToAct(s)).toContain(other);
        s = applyMove(s, seat, { t: "decide", id: "d2", choice: { kind: "discardFinalScoring", card: s.players[seat].finalScoring[0] } }).state;
        expect(validateMove(s, seat, tile)).toBeNull();
        s = applyMove(s, seat, tile).state;
        // 自己的都做完了，对手还没弃：不能结束回合
        expect(validateMove(s, seat, { t: "endTurn" })).toBe("decision-pending");
        s = applyMove(s, other, { t: "decide", id: "d3", choice: { kind: "discardFinalScoring", card: s.players[other].finalScoring[0] } }).state;
        expect(validateMove(s, seat, { t: "endTurn" })).toBeNull();
    });

    it("让保护点第一次到 10 的那一步不能撤销", () => {
        const s = started();
        const seat = s.turn!;
        expect(validateUndo(s, seat, { seat, events: [{ type: "conservation10", seat }] })).toBe("irreversible");
    });

    it("弃终局计分卡的那一步不能撤销", () => {
        const s = started();
        const seat = s.turn!;
        s.pending = [{ id: "d2", seat, kind: "discardFinalScoring" }];
        const r = applyMove(s, seat, { t: "decide", id: "d2", choice: { kind: "discardFinalScoring", card: s.players[seat].finalScoring[0] } });
        expect(validateUndo(r.state, seat, { seat, events: r.events })).toBe("irreversible");
    });

});

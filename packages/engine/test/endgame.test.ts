// M1-8：游戏结束的两种触发、最后一回合、终局计分（终局卡先手动）、成绩和平分；随机电脑打完整局。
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

/** 走到终局计分 */
function toFinalScoring(n: PlayerCount, seed: string, conservation10 = false): GameState {
    let s = started(n, seed);
    s.board.conservation10 = conservation10;
    meet(s, s.turn!);
    for (let i = 0; i < n; i++) s = quickTurn(s).s;
    expect(s.phase).toBe("finalScoring");
    return s;
}

describe("终局计分", () => {
    it("没人到过保护点 10：每人先弃一张终局计分卡，大家弃完才能填分", () => {
        let s = toFinalScoring(3, "fs-discard");
        expect(pendingOf(s, "discardFinalScoring").map((d) => d.seat).sort()).toEqual([0, 1, 2]);
        expect(pendingOf(s, "finalScore")).toHaveLength(3);
        const fill = pendingOf(s, "finalScore").find((d) => d.seat === 0)!;
        expect(validateMove(s, 0, { t: "decide", id: fill.id, choice: { kind: "finalScore", scoringCards: 0, conservation: 0, appeal: 0 } })).toBe("decision-pending");
        expect(getLegalMoves(s, 0).every((m) => m.t === "decide" && m.choice.kind === "discardFinalScoring")).toBe(true);
        for (const seat of [0, 1, 2]) {
            const d = pendingOf(s, "discardFinalScoring").find((x) => x.seat === seat)!;
            s = decide(s, seat, d.id, { kind: "discardFinalScoring", card: s.players[seat].finalScoring[1] }).state;
        }
        expect(s.players.every((p) => p.finalScoring.length === 1)).toBe(true);
        expect(getLegalMoves(s, 0).every((m) => m.t === "decide" && m.choice.kind === "finalScore")).toBe(true);
        expect(checkInvariants(s)).toEqual([]);
    });

    it("有人到过保护点 10（当时已经弃过了）：不再弃，直接填分", () => {
        const s = toFinalScoring(2, "fs-no-discard", true);
        expect(pendingOf(s, "discardFinalScoring")).toHaveLength(0);
        expect(pendingOf(s, "finalScore")).toHaveLength(2);
    });

    it("填分：终局计分卡每张最多 4 个保护点；带终局图标的牌另填保护点、吸引力；加上去不拿轨道上的奖励", () => {
        let s = toFinalScoring(2, "fs-fill", true);
        const seat = 0;
        const d = pendingOf(s, "finalScore").find((x) => x.seat === seat)!;
        const move = (scoringCards: number, conservation = 0, appeal = 0): Move => ({ t: "decide", id: d.id, choice: { kind: "finalScore", scoringCards, conservation, appeal } });
        expect(s.players[seat].finalScoring).toHaveLength(2); // 到过 10 的话当时就弃了一张；这里是直接设的开关，还是 2 张
        expect(validateMove(s, seat, move(9))).toBe("wrong-amount");
        expect(validateMove(s, seat, move(-1))).toBe("wrong-amount");
        expect(validateMove(s, seat, move(1.5))).toBe("wrong-amount");
        expect(validateMove(s, seat, move(8, 2, 3))).toBeNull();
        s.players[seat].conservation = 1;
        s.players[seat].appeal = 50;
        const r = applyMove(s, seat, move(3, 2, 4));
        expect(r.state.players[seat].conservation).toBe(6);
        expect(r.state.players[seat].appeal).toBe(54);
        expect(r.events).toContainEqual({ type: "finalScore", seat, scoringCards: 3, conservation: 2, appeal: 4 });
        expect(r.state.pending.filter((x) => x.seat === seat)).toEqual([]); // 走过保护点 2、5 也不排奖励
        expect(r.state.players[seat].conservationBonuses).toEqual(s.players[seat].conservationBonuses);
    });

    it("都填完：打完，出成绩；之后什么都不能走", () => {
        let s = toFinalScoring(2, "fs-done", true);
        s.players[0].appeal = 80;
        s.players[0].conservation = 12; // 目标数 88
        s.players[1].appeal = 70;
        s.players[1].conservation = 15; // 目标数 79
        let events: GameEvent[] = [];
        for (const seat of [1, 0]) {
            const d = pendingOf(s, "finalScore").find((x) => x.seat === seat)!;
            const r = decide(s, seat, d.id, { kind: "finalScore", scoringCards: seat === 0 ? 2 : 0, conservation: 0, appeal: 0 });
            s = r.state;
            events = r.events;
        }
        expect(s.phase).toBe("ended");
        // 座位 0：80 − 目标数(14) = 80 − 82 = −2；座位 1：70 − 79 = −9
        expect(s.result!.players.map((p) => [p.seat, p.victoryPoints, p.rank])).toEqual([
            [0, -2, 1],
            [1, -9, 2],
        ]);
        expect(s.result!.winners).toEqual([0]);
        expect(events.some((e) => e.type === "gameEnded")).toBe(true);
        expect(seatsToAct(s)).toEqual([]);
        expect(getLegalMoves(s, 0)).toEqual([]);
        expect(validateMove(s, 0, { t: "endTurn" })).toBe("game-over");
        expect(checkInvariants(s)).toEqual([]);
    });

    it("终局计分时不能做主行动、不能用工具箱、不能结束回合", () => {
        const s = toFinalScoring(2, "fs-locked", true);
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
    it("打完之前看不到别人的终局计分卡；打完以后翻开（手牌还是看不到）；填的分大家都看得到", () => {
        let s = toFinalScoring(2, "fs-view", true);
        expect(toPlayerView(s, 0).players[1].finalScoring.every((c) => c === HIDDEN)).toBe(true);
        let last: GameEvent[] = [];
        for (const seat of [0, 1]) {
            const d = pendingOf(s, "finalScore").find((x) => x.seat === seat)!;
            const r = decide(s, seat, d.id, { kind: "finalScore", scoringCards: 1, conservation: 0, appeal: 0 });
            s = r.state;
            last = r.events;
        }
        const v = toPlayerView(s, 0);
        expect(v.players[1].finalScoring).toEqual(s.players[1].finalScoring);
        expect(v.players[1].hand.every((c) => c === HIDDEN)).toBe(true);
        expect(eventsForViewer(last, 0)).toContainEqual({ type: "finalScore", seat: 1, scoringCards: 1, conservation: 0, appeal: 0 });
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

describe("弃终局计分卡（12-17 22:13）：不挡自己别的决定；大家都弃完才能结束回合；弃了不能撤销；终局计分时弃完才能填分", () => {
    it("别的决定不用等弃牌；结束回合要等所有人都弃完", () => {
        let s = started();
        const seat = s.turn!;
        const other = ((seat + 1) % 2) as 0 | 1;
        s.acted = true;
        s.pending = [
            { id: "d1", seat, kind: "conservationTile", space: 8 },
            { id: "d2", seat, kind: "discardFinalScoring" },
            { id: "d3", seat: other, kind: "discardFinalScoring" },
        ];
        expect(decisionWait(s, s.pending[0])).toBeNull();
        expect(validateMove(s, seat, { t: "decide", id: "d1", choice: { kind: "conservationTile", tile: null } })).toBeNull();
        expect(getLegalMoves(s, seat).some((m) => m.t === "decide" && m.id === "d1")).toBe(true);
        s = applyMove(s, seat, { t: "decide", id: "d1", choice: { kind: "conservationTile", tile: null } }).state;
        s = applyMove(s, seat, { t: "decide", id: "d2", choice: { kind: "discardFinalScoring", card: s.players[seat].finalScoring[0] } }).state;
        // 自己的都做完了，对手还没弃：不能结束回合
        expect(validateMove(s, seat, { t: "endTurn" })).toBe("decision-pending");
        expect(seatsToAct(s)).toContain(other);
        s = applyMove(s, other, { t: "decide", id: "d3", choice: { kind: "discardFinalScoring", card: s.players[other].finalScoring[0] } }).state;
        expect(validateMove(s, seat, { t: "endTurn" })).toBeNull();
    });

    it("弃终局计分卡的那一步不能撤销", () => {
        const s = started();
        const seat = s.turn!;
        s.pending = [{ id: "d2", seat, kind: "discardFinalScoring" }];
        const r = applyMove(s, seat, { t: "decide", id: "d2", choice: { kind: "discardFinalScoring", card: s.players[seat].finalScoring[0] } });
        expect(validateUndo(r.state, seat, { seat, events: r.events })).toBe("irreversible");
    });

    it("终局计分：自己弃完才能填分", () => {
        const s = started();
        const seat = s.turn!;
        s.pending = [
            { id: "d2", seat, kind: "discardFinalScoring" },
            { id: "d5", seat, kind: "finalScore" },
        ];
        expect(decisionWait(s, s.pending[1])).toBe("finalDiscard");
        s.pending.splice(0, 1);
        expect(decisionWait(s, s.pending[0])).toBeNull();
    });
});

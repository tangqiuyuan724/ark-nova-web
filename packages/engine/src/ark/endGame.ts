// 游戏结束和终局计分（规则书第 19 页）。
//  1. 触发：回合结束时（看这一回合的人）或者休息里（看所有人），有人的吸引力和保护点标记到了同一段或者交叉了
//     - 回合结束时触发：别人（不含他）各再走一回合，再轮到他时改成终局计分
//     - 休息里触发：所有人（含他）各再走一回合
//     最后这几回合里照常能叫休息、照常休息
//  2. 终局计分：没人到过保护点 10 的，每人先弃一张终局计分卡（大家弃完才往下走）；
//     然后每人填终局计分卡（每张最多 4 个保护点）和带终局图标的牌给的分。这一步先手动，M5 自动
//  3. 胜利分 = 吸引力 − 目标数；高的赢。平分比支持过几次保护项目（地图左边拿走了几个标记），再平就并列
import type { EndGameState, GameEvent, GameResult, GameState, PlayerResult, RuleError, Seat } from "./types.js";
import { markersMet, targetNumber, victoryPoints } from "./tracks.js";

/** 终局计分卡每张最多给几个保护点（规则书第 19 页） */
export const FINAL_SCORING_MAX_PER_CARD = 4;
/** 带终局图标的牌给的分，填的上限（防手滑；基础版的牌远到不了） */
export const FINAL_SCORE_EXTRA_MAX = 40;

/** 从 first 起按座次排的所有座位 */
function orderFrom(state: GameState, first: Seat): Seat[] {
    const order = state.turnOrder;
    const start = order.indexOf(first);
    return order.map((_, i) => order[(start + i) % order.length]);
}

const met = (state: GameState, seat: Seat) => markersMet(state.players[seat].appeal, state.players[seat].conservation);

function trigger(state: GameState, seat: Seat, during: EndGameState["during"], lastTurns: Seat[], events: GameEvent[]) {
    state.endGame = { triggeredBy: seat, during, lastTurns };
    events.push({ type: "gameEndTriggered", seat, during, lastTurns: [...lastTurns] });
}

/**
 * 回合结束时调（补完展示区以后、休息之前）：
 *  - 已经进入结束：这一回合是 seat 的最后一回合，把他划掉
 *  - 还没有：看 seat 的标记，到了就触发，别人各再走一回合
 */
export function checkEndAtTurnEnd(state: GameState, seat: Seat, events: GameEvent[]) {
    if (state.endGame !== null) {
        state.endGame.lastTurns = state.endGame.lastTurns.filter((s) => s !== seat);
        return;
    }
    if (met(state, seat)) trigger(state, seat, "turn", orderFrom(state, seat).slice(1), events);
}

/** 休息结束时调：还没进入结束的话，看所有人的标记（从叫休息的人起），有人到了就触发，所有人各再走一回合 */
export function checkEndAtBreak(state: GameState, calledBy: Seat, nextTurn: Seat, events: GameEvent[]) {
    if (state.endGame !== null) return;
    const who = orderFrom(state, calledBy).find((s) => met(state, s));
    if (who !== undefined) trigger(state, who, "break", orderFrom(state, nextTurn), events);
}

/** 最后一回合都走完了：该终局计分了 */
export const lastTurnsDone = (state: GameState) => state.endGame !== null && state.endGame.lastTurns.length === 0;

/** 开始终局计分：没人到过保护点 10 的，手上不止一张终局计分卡的人先弃一张；然后每人填分 */
export function startFinalScoring(state: GameState, events: GameEvent[]) {
    state.phase = "finalScoring";
    state.turn = null;
    state.acted = false;
    events.push({ type: "phase", phase: "finalScoring", turn: null });
    for (const seat of state.turnOrder) {
        if (!state.board.conservation10 && state.players[seat].finalScoring.length > 1) {
            state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "discardFinalScoring" });
        }
    }
    // 填分的决定一起排上；弃终局卡的没弃完之前，别的决定都答不了（move.ts）
    for (const seat of state.turnOrder) state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "finalScore" });
}

/** 终局计分填的分对不对 */
export function validateFinalScore(state: GameState, seat: Seat, scoringCards: number, conservation: number, appeal: number): RuleError | null {
    const cards = state.players[seat].finalScoring.length;
    const ok = (n: number, max: number) => Number.isInteger(n) && n >= 0 && n <= max;
    if (!ok(scoringCards, FINAL_SCORING_MAX_PER_CARD * cards)) return "wrong-amount";
    if (!ok(conservation, FINAL_SCORE_EXTRA_MAX) || !ok(appeal, FINAL_SCORE_EXTRA_MAX)) return "wrong-amount";
    return null;
}

/** 填的分直接加到轨道上（游戏已经结束，不拿轨道上的奖励） */
export function applyFinalScore(state: GameState, seat: Seat, scoringCards: number, conservation: number, appeal: number, events: GameEvent[]) {
    const p = state.players[seat];
    p.conservation += scoringCards + conservation;
    p.appeal += appeal;
    events.push({ type: "finalScore", seat, scoringCards, conservation, appeal });
}

/** 终局计分里每答完一个决定都调一下：都答完了就算成绩、打完 */
export function continueFinalScoring(state: GameState, events: GameEvent[]) {
    if (state.phase !== "finalScoring" || state.pending.length > 0) return;
    const result = computeResult(state);
    state.result = result;
    state.phase = "ended";
    events.push({ type: "phase", phase: "ended", turn: null }, { type: "gameEnded", result });
}

/** 成绩：胜利分高的在前；平分比支持过几次保护项目；再平就并列 */
export function computeResult(state: GameState): GameResult {
    const rows = state.players.map((p) => ({
        seat: p.seat,
        appeal: p.appeal,
        conservation: p.conservation,
        target: targetNumber(p.conservation),
        victoryPoints: victoryPoints(p.appeal, p.conservation),
        supports: p.leftTaken.length,
    }));
    const better = (a: (typeof rows)[number], b: (typeof rows)[number]) =>
        a.victoryPoints > b.victoryPoints || (a.victoryPoints === b.victoryPoints && a.supports > b.supports);
    const players: PlayerResult[] = rows
        .map((r) => ({ ...r, rank: 1 + rows.filter((o) => better(o, r)).length }))
        .sort((a, b) => a.rank - b.rank || state.turnOrder.indexOf(a.seat) - state.turnOrder.indexOf(b.seat));
    return { players, winners: players.filter((r) => r.rank === 1).map((r) => r.seat) };
}

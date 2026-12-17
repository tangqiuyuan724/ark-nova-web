// 回合的框架（规则书第 8 页 A Turn / The 5 Action Cards）：
// 选一张行动卡 → 设 X 标记 → 做行动 → 这张卡挪到 1 号位，原来在它左边的往右挪一格 → 结束回合。
import { MAX_X_TOKENS } from "./constants.js";
import { startBreak } from "./breakTrack.js";
import { refillDisplay } from "./display.js";
import { checkEndAtTurnEnd, lastTurnsDone, startFinalScoring } from "./endGame.js";
import { gainXTokens } from "./resources.js";
import type { ActionType, GameEvent, GameState, RuleError, Seat } from "./types.js";

/** 这张行动卡在第几个位置（0 起，强度 = 位置 + 1） */
export function slotOf(state: GameState, seat: Seat, card: ActionType): number {
    return state.players[seat].actionSlots.findIndex((c) => c.type === card);
}

export function isUpgraded(state: GameState, seat: Seat, card: ActionType): boolean {
    return state.players[seat].actionSlots[slotOf(state, seat, card)].upgraded;
}

/** 轮到 seat 做主行动了吗 */
export function validateMainAction(state: GameState, seat: Seat, x: number): RuleError | null {
    if (state.phase !== "actions") return "wrong-phase";
    if (state.turn !== seat) return "not-your-turn";
    if (state.acted) return "already-acted";
    if (state.pending.some((d) => d.seat === seat)) return "decision-pending";
    if (!Number.isInteger(x) || x < 0 || x > state.players[seat].xTokens) return "too-many-x";
    return null;
}

/** 行动的强度：位置 + X 标记 */
export function strengthOf(state: GameState, seat: Seat, card: ActionType, x: number): number {
    return slotOf(state, seat, card) + 1 + x;
}

/**
 * 行动开始：算强度、花掉 X 标记（规则书第 8 页：X 标记在行动开始前定好，这次行动里新拿的不能用）。
 * 一定要先花：不然手上 5 个、用掉 1 个、行动里又拿 1 个时，新拿的会因为"满 5 个"被丢掉。
 */
export function beginMainAction(state: GameState, seat: Seat, card: ActionType, x: number, events: GameEvent[]): number {
    const strength = strengthOf(state, seat, card, x);
    state.players[seat].xTokens -= x;
    events.push({ type: "action", seat, card, strength, x });
    return strength;
}

/** 行动做完：卡挪到 1 号位，记"主行动做过了" */
export function endMainAction(state: GameState, seat: Seat, card: ActionType) {
    moveCardToFirstSlot(state, seat, card);
    state.acted = true;
}

export function moveCardToFirstSlot(state: GameState, seat: Seat, card: ActionType) {
    const slots = state.players[seat].actionSlots;
    const i = slots.findIndex((c) => c.type === card);
    const [c] = slots.splice(i, 1);
    slots.unshift(c);
}

// ---------- X 标记行动（规则书第 18 页） ----------

export function validateXTokenAction(state: GameState, seat: Seat): RuleError | null {
    const err = validateMainAction(state, seat, 0);
    if (err !== null) return err;
    if (state.players[seat].xTokens >= MAX_X_TOKENS) return "x-full";
    return null;
}

export function applyXTokenAction(state: GameState, seat: Seat, card: ActionType): GameEvent[] {
    const events: GameEvent[] = [{ type: "xTokenAction", seat, card }];
    moveCardToFirstSlot(state, seat, card);
    gainXTokens(state, seat, 1, "X 标记行动", events);
    state.acted = true;
    return events;
}

// ---------- 结束回合 ----------

export function validateEndTurn(state: GameState, seat: Seat): RuleError | null {
    if (state.phase !== "actions") return "wrong-phase";
    if (state.turn !== seat) return "not-your-turn";
    if (!state.acted) return "not-acted";
    if (state.pending.some((d) => d.seat === seat)) return "decision-pending";
    // 有人到了保护点 10：大家都弃完终局计分卡才能往下走（12-17 22:13）
    if (state.pending.some((d) => d.kind === "discardFinalScoring")) return "decision-pending";
    return null;
}

/**
 * 补展示区 → 看游戏结束（触发，或者划掉这个人的最后一回合）→ 有人叫了休息就进休息（休息完才往下走）→
 * 最后一回合都走完了就终局计分 → 不然轮到下一个人
 */
export function applyEndTurn(state: GameState, seat: Seat): GameEvent[] {
    const events: GameEvent[] = [];
    refillDisplay(state, events);
    checkEndAtTurnEnd(state, seat, events);
    const order = state.turnOrder;
    const next = order[(order.indexOf(seat) + 1) % order.length];
    if (state.board.breakCalledBy !== null) {
        startBreak(state, next, events);
        return events;
    }
    if (lastTurnsDone(state)) {
        startFinalScoring(state, events);
        return events;
    }
    state.turn = next;
    state.acted = false;
    events.push({ type: "turn", seat: next });
    return events;
}

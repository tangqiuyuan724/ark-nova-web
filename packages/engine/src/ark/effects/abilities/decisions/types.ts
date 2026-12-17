// 动物能力排出来的决定（M4-2）怎么查、怎么做、有哪些选法。一种决定一个文件，decide.ts、legal.ts 查这张表
import type { DecisionChoice, GameEvent, GameState, RuleError, Seat } from "../../../types.js";
import type { AbilityDecision, AbilityDecisionKind } from "../types.js";

export interface AbilityDecisionHandler<K extends AbilityDecisionKind = AbilityDecisionKind> {
    kind: K;
    /** 这个回答行不行 */
    validate(state: GameState, seat: Seat, d: Extract<AbilityDecision, { kind: K }>, choice: DecisionChoice): RuleError | null;
    /** 照回答做（d 已经从待决定里拿掉了；还要接着做的自己排新的） */
    apply(state: GameState, seat: Seat, d: Extract<AbilityDecision, { kind: K }>, choice: DecisionChoice, events: GameEvent[]): void;
    /** 每一种回答（合法走法、随机电脑用） */
    choices(state: GameState, seat: Seat, d: Extract<AbilityDecision, { kind: K }>): DecisionChoice[];
}

/** 一串牌：张数在 [min, max]、不重复、都在 pool 里 */
export function checkCards(cards: readonly string[], pool: readonly string[], min: number, max: number, missing: RuleError): RuleError | null {
    if (cards.length < min || cards.length > max) return "wrong-count";
    if (new Set(cards).size !== cards.length) return "duplicate-card";
    if (!cards.every((c) => pool.includes(c))) return missing;
    return null;
}

/** 排一个同样的决定接着做（换新编号，别的照抄再改几样） */
export function requeue<D extends AbilityDecision>(state: GameState, d: D, patch: Partial<D>) {
    state.pending.push({ ...d, ...patch, id: `d${state.decisionSeq++}` });
}

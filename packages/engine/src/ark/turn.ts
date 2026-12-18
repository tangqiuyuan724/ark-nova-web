// 回合的框架（规则书第 8 页 A Turn / The 5 Action Cards）：
// 选一张行动卡 → 设 X 标记 → 做行动 → 这张卡挪到 1 号位，原来在它左边的往右挪一格 → 结束回合。
// M4-4：卡上有倍数标记就同样的强度再做几次（排"再做一个行动"的决定）；行动、果断也是排这个决定。
// 回答它就是照常发一条行动指令，所以主行动做过了（acted）也能再走这几个函数。
import { MAX_X_TOKENS } from "./constants.js";
import { startBreak } from "./breakTrack.js";
import { refillDisplay } from "./display.js";
import { checkEndAtTurnEnd, lastTurnsDone, startFinalScoring } from "./endGame.js";
import { gainXTokens } from "./resources.js";
import type { ActionCardState, ActionType, GameEvent, GameState, RuleError, Seat } from "./types.js";
import { decisionWait, extraActionFor } from "./waits.js";

/**
 * 催眠（M4-5）：这一条行动指令用的是别人的卡。move.ts 查、做带 hypnosis 的指令时设上，做完清掉
 * （引擎是同步的，放在模块里不会串；查指令时会在局面的拷贝上试，所以不能挂在局面上）
 */
let BORROW: { actor: Seat; target: Seat; card: ActionType; decision: string } | null = null;
export function withBorrowed<T>(b: { actor: Seat; target: Seat; card: ActionType; decision: string }, fn: () => T): T {
    const before = BORROW;
    BORROW = b;
    try {
        return fn();
    } finally {
        BORROW = before;
    }
}
const borrowed = (seat: Seat, card: ActionType) => (BORROW !== null && BORROW.actor === seat && BORROW.card === card ? BORROW : null);
/** 这张卡是谁的（催眠时是对象的） */
const ownerOf = (seat: Seat, card: ActionType): Seat => borrowed(seat, card)?.target ?? seat;

/** 这张行动卡在第几个位置（0 起，强度 = 位置 + 1）；催眠时是对象那张卡的位置 */
export function slotOf(state: GameState, seat: Seat, card: ActionType): number {
    return state.players[ownerOf(seat, card)].actionSlots.findIndex((c) => c.type === card);
}

/** 这张行动卡（催眠时是对象的那张） */
export function cardState(state: GameState, seat: Seat, card: ActionType): ActionCardState {
    return state.players[ownerOf(seat, card)].actionSlots[slotOf(state, seat, card)];
}

export function isUpgraded(state: GameState, seat: Seat, card: ActionType): boolean {
    return cardState(state, seat, card).upgraded;
}

/**
 * 轮到 seat 做主行动了吗（card：用哪张卡；不写是"随便哪张能不能"）。
 * 主行动做过了，还有"再做一个行动"的决定（倍数标记、行动、果断，M4-4）也能做，卡要是那个决定里的
 */
export function validateMainAction(state: GameState, seat: Seat, x: number, card?: ActionType): RuleError | null {
    if (state.phase !== "actions") return "wrong-phase";
    if (state.turn !== seat) return "not-your-turn";
    const b = card === undefined ? null : borrowed(seat, card);
    if (b !== null) {
        // 催眠：要有这个催眠决定、能做了（M4-5）
        const d = state.pending.find((x) => x.id === b.decision && x.seat === seat);
        if (d === undefined || decisionWait(state, d) !== null) return "decision-pending";
    } else if (state.acted) {
        const d = extraActionFor(state, seat, card);
        if (d === undefined) return state.pending.some((x) => x.seat === seat && x.kind === "extraAction") ? "decision-pending" : "already-acted";
        if (d.remaining !== undefined && d.xUsed && x > 0) return "x-once";
    } else if (state.pending.some((d) => d.seat === seat)) return "decision-pending";
    if (!Number.isInteger(x) || x < 0 || x > state.players[seat].xTokens) return "too-many-x";
    // 缠绕：强度 −2，不到 1 要多花 X 标记（M4-5）
    if (card !== undefined && strengthOf(state, seat, card, x) < 1) return "too-weak";
    return null;
}

/** 行动的强度：位置 + X 标记；卡上有缠绕标记 −2（M4-5） */
export function strengthOf(state: GameState, seat: Seat, card: ActionType, x: number): number {
    return slotOf(state, seat, card) + 1 + x - (cardState(state, seat, card).constriction ? CONSTRICTION_PENALTY : 0);
}

/** 缠绕让强度少几（M4-5） */
export const CONSTRICTION_PENALTY = 2;

/** 这次行动还要再做几次（倍数标记）、X 标记加过没有：beginMainAction 记下，endMainAction 用（只在一条指令里用，不进局面） */
const RUNNING = new WeakMap<GameState, { card: ActionType; repeats: number; xUsed: boolean; target?: Seat }>();

/**
 * 行动开始：算强度、花掉 X 标记（规则书第 8 页：X 标记在行动开始前定好，这次行动里新拿的不能用）。
 * 一定要先花：不然手上 5 个、用掉 1 个、行动里又拿 1 个时，新拿的会因为"满 5 个"被丢掉。
 * M4-4：卡上有倍数标记就拿掉，记下还要再做几次；是回答"再做一个行动"的，把那个决定拿掉
 */
export function beginMainAction(state: GameState, seat: Seat, card: ActionType, x: number, events: GameEvent[]): number {
    const strength = strengthOf(state, seat, card, x);
    state.players[seat].xTokens -= x;
    delete state.players[seat].gardenerUsed; // 园艺师每次行动最多 1 个 X（M7-3）
    events.push({ type: "action", seat, card, strength, x });
    const slot = cardState(state, seat, card);
    // 变体行动卡（M7-5-2）：记下这次是哪张变体（催眠时是对象的那张），行动里排出来的决定也要用
    if (slot.variant) state.variantAction = { seat, card, variant: slot.variant, upgraded: slot.upgraded, strength };
    else delete state.variantAction;
    const b = borrowed(seat, card);
    if (b !== null) {
        // 催眠（M4-5）：用对象的卡做一次；不用倍数标记；他卡上的毒液拿掉（缠绕用完再拿）
        state.pending = state.pending.filter((d) => d.id !== b.decision);
        events.push({ type: "hypnotized", seat, target: b.target, card });
        delete slot.venom;
        RUNNING.set(state, { card, repeats: 0, xUsed: x > 0, target: b.target });
        return strength;
    }
    // 毒液：用这张卡就拿掉，这回合不用付钱了（M4-5）
    if (slot.venom) {
        delete slot.venom;
        state.venomCleared = true;
    }
    const extra = state.acted ? extraActionFor(state, seat, card) : undefined;
    if (extra) state.pending.splice(state.pending.indexOf(extra), 1);
    if (extra?.remaining !== undefined) {
        // 倍数标记再做一次：同样的强度（卡还没挪），X 标记只能加在其中一次上
        RUNNING.set(state, { card, repeats: extra.remaining - 1, xUsed: (extra.xUsed ?? false) || x > 0 });
    } else {
        RUNNING.set(state, { card, repeats: slot.multipliers ?? 0, xUsed: x > 0 });
        delete slot.multipliers;
    }
    return strength;
}

/** 行动做完：卡挪到 1 号位，记"主行动做过了"。倍数标记还要再做的，卡先不挪，排"再做一次" */
export function endMainAction(state: GameState, seat: Seat, card: ActionType) {
    state.acted = true;
    const run = RUNNING.get(state);
    RUNNING.delete(state);
    if (run?.target !== undefined) {
        // 催眠：对象的那张卡挪到他的 1 号位（12-17 19:34 定的）
        finishCard(state, run.target, card);
        return;
    }
    if (run && run.card === card && run.repeats > 0) {
        state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "extraAction", cards: [card], xToken: false, remaining: run.repeats, xUsed: run.xUsed });
        return;
    }
    finishCard(state, seat, card);
}

/** 这张卡用完了：缠绕标记拿掉（倍数标记做几次都 −2，做完才拿），挪到 1 号位 */
export function finishCard(state: GameState, seat: Seat, card: ActionType) {
    delete state.players[seat].actionSlots.find((c) => c.type === card)!.constriction;
    moveCardToFirstSlot(state, seat, card);
}

export function moveCardToFirstSlot(state: GameState, seat: Seat, card: ActionType) {
    const slots = state.players[seat].actionSlots;
    const i = slots.findIndex((c) => c.type === card);
    const [c] = slots.splice(i, 1);
    slots.unshift(c);
}

// ---------- X 标记行动（规则书第 18 页） ----------

export function validateXTokenAction(state: GameState, seat: Seat, card?: ActionType): RuleError | null {
    const err = validateMainAction(state, seat, 0, card);
    if (err !== null) return err;
    // 再做一个行动时只有果断能改成拿 X 标记（M4-4）
    if (state.acted && !extraActionFor(state, seat, card)?.xToken) return "wrong-choice";
    if (state.players[seat].xTokens >= MAX_X_TOKENS) return "x-full";
    return null;
}

/** 卡上有倍数标记：拿 1 + 标记数个 X 标记（FAQ：用倍数标记拿 2 个），标记拿掉 */
export function applyXTokenAction(state: GameState, seat: Seat, card: ActionType): GameEvent[] {
    const events: GameEvent[] = [{ type: "xTokenAction", seat, card }];
    const extra = state.acted ? extraActionFor(state, seat, card) : undefined;
    if (extra) state.pending.splice(state.pending.indexOf(extra), 1);
    const slot = state.players[seat].actionSlots[slotOf(state, seat, card)];
    const n = 1 + (slot.multipliers ?? 0);
    delete slot.multipliers;
    // 用有毒液、缠绕的卡拿 X 标记也拿掉标记（FAQ）
    if (slot.venom) {
        delete slot.venom;
        state.venomCleared = true;
    }
    finishCard(state, seat, card);
    gainXTokens(state, seat, n, "X 标记行动", events);
    state.acted = true;
    return events;
}

/** 推动挪到 5 号位：原来在它右边的往左挪一格（FAQ） */
export function moveCardToLastSlot(state: GameState, seat: Seat, card: ActionType) {
    const slots = state.players[seat].actionSlots;
    const i = slots.findIndex((c) => c.type === card);
    const [c] = slots.splice(i, 1);
    slots.push(c);
}

// ---------- 结束回合 ----------

export function validateEndTurn(state: GameState, seat: Seat): RuleError | null {
    if (state.phase !== "actions") return "wrong-phase";
    if (state.turn !== seat) return "not-your-turn";
    if (!state.acted) return "not-acted";
    // 赞助商 II "再打一张"不打也行：直接结束回合就是不打了（12-18 02:02）
    if (state.pending.some((d) => d.seat === seat && (d.kind !== "playSponsor" || d.main !== undefined))) return "decision-pending"; // 变体那一样先做了的赞助商行动本身不能跳过（12-19 00:16）
    // 有人到了保护点 10：大家都弃完终局计分卡才能往下走（12-17 22:13）
    if (state.pending.some((d) => d.kind === "discardFinalScoring")) return "decision-pending";
    // 偷窃：被偷的人还没选给钱还是给牌（M4-5）
    if (state.pending.some((d) => d.kind === "pilfer" && d.thief === seat)) return "decision-pending";
    // 毒液：要付 2 元付不起，撤销换一个行动（12-17 19:34 定的）
    if (owesVenom(state, seat) && state.players[seat].money < VENOM_PAYMENT) return "venom-unpaid";
    return null;
}

/** 回合结束要付毒液的钱吗：身上还有毒液标记，这回合一个都没拿掉（M4-5） */
export const owesVenom = (state: GameState, seat: Seat): boolean => !state.venomCleared && state.players[seat].actionSlots.some((c) => c.venom);
export const VENOM_PAYMENT = 2;

/**
 * 补展示区 → 看游戏结束（触发，或者划掉这个人的最后一回合）→ 有人叫了休息就进休息（休息完才往下走）→
 * 最后一回合都走完了就终局计分 → 不然轮到下一个人
 */
export function applyEndTurn(state: GameState, seat: Seat): GameEvent[] {
    const events: GameEvent[] = [];
    state.pending = state.pending.filter((d) => !(d.seat === seat && d.kind === "playSponsor"));
    if (owesVenom(state, seat)) {
        state.players[seat].money -= VENOM_PAYMENT;
        events.push({ type: "venomPaid", seat, amount: VENOM_PAYMENT });
    }
    delete state.venomCleared;
    delete state.harborUsed;
    delete state.variantAction;
    delete state.players[seat].camouflage; // 伪装只管这回合（M7-2）
    delete state.players[seat].gardenerUsed;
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

/** 一张行动卡上放 1 个倍数标记（奖励板块、双重，M4-4） */
export function placeMultiplier(state: GameState, seat: Seat, card: ActionType, why: string, events: GameEvent[]) {
    const c = state.players[seat].actionSlots.find((a) => a.type === card)!;
    c.multipliers = (c.multipliers ?? 0) + 1;
    events.push({ type: "multiplierPlaced", seat, card, why });
}

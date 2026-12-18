// 卡牌行动（规则书第 9 页）。
//  - 先推休息轨 2 格（不拿钱）
//  - I 面：从牌库抽，抽几张、弃几张看强度（1、1、2、2、3 / 1、0、1、0、1）；强度 ≥ 5 可以改成精选
//  - II 面：抽 1、2、2、3、4，弃 0、1、0、1、1；可以从牌库抽，也可以从声望范围内的展示区拿，先后自己定；
//    强度 ≥ 3 可以改成精选
//  - 精选：从展示区拿 1 张，不看声望，拿了就不再抽
//  - 弃牌可以弃刚抽的，也可以弃原来手上的；手牌上限只在休息时管
//  - 展示区里拿走的格子回合结束才补
// 一个指令能说清楚的一次做完；II 面"看了牌库抽到什么再决定拿不拿展示区"拆成决定（你定的）。
import { CARDS_BREAK_STEPS, CARDS_I_DISCARD, CARDS_I_DRAW, CARDS_II_DISCARD, CARDS_II_DRAW, DISPLAY_SIZE, SNAP_MIN_I, SNAP_MIN_II } from "./constants.js";
import { advanceBreak } from "./breakTrack.js";
import { drawFromDeck } from "./deck.js";
import { reputationRange } from "./display.js";
import { beginMainAction, cardState, endMainAction, isUpgraded, strengthOf, validateMainAction } from "./turn.js";
import { variantNow } from "./variants.js";
import { ACTION_TYPES } from "./constants.js";
import type { CardId, Decision, DrawBatch, GameEvent, GameState, RuleError, Seat } from "./types.js";

/** 强度对应表里的第几项（强度 5 以上按 5 算） */
const tableIndex = (strength: number) => Math.min(strength, 5) - 1;

/**
 * 抽几张、弃几张、能不能精选。变体（M7-5-2）：不弃牌（1）不用弃；精选牌（3）I 面强度 3、II 面强度 2 就能精选，
 * II 面强度 5 能精选 2 张（snapTwo）
 */
export function cardsTable(upgraded: boolean, strength: number, variant = 0): { draw: number; discard: number; snap: boolean; snapTwo: boolean } {
    const i = tableIndex(strength);
    const snapMin = variant === 3 ? (upgraded ? VARIANT_SNAP_MIN_II : VARIANT_SNAP_MIN_I) : upgraded ? SNAP_MIN_II : SNAP_MIN_I;
    const discard = variant === 1 ? 0 : upgraded ? CARDS_II_DISCARD[i] : CARDS_I_DISCARD[i];
    return { draw: upgraded ? CARDS_II_DRAW[i] : CARDS_I_DRAW[i], discard, snap: strength >= snapMin, snapTwo: variant === 3 && upgraded && strength >= 5 };
}

/** 变体卡牌（M7-5-2）：精选牌几强度能精选；刨挖牌先挖几次；机灵牌 I 挪卡付几元 */
export const VARIANT_SNAP_MIN_I = 3;
export const VARIANT_SNAP_MIN_II = 2;
export const DIGGING_FIRST = { I: 1, II: 2 } as const;
export const CLEVER_CARDS_COST_I = 2;
/** 变体卡上的能力排出来的决定，"哪张牌的"记成这个（前端换成变体卡的名字） */
export const variantSource = (card: string, variant: number) => `V:${card}_${variant}`;

export function validateCards(state: GameState, seat: Seat, x: number, snap?: number, draw?: DrawBatch, snapAlso?: number): RuleError | null {
    const err = validateMainAction(state, seat, x, "cards");
    if (err !== null) return err;
    const upgraded = isUpgraded(state, seat, "cards");
    const variant = cardState(state, seat, "cards").variant ?? 0;
    const table = cardsTable(upgraded, strengthOf(state, seat, "cards", x), variant);
    if (snapAlso !== undefined && (snap === undefined || !table.snapTwo || snapAlso === snap)) return "wrong-choice";
    // 刨挖牌（变体 2，12-18 20:32 你定的）：点了先决定刨挖，挖完才选抽牌还是精选，指令里什么都不带
    if (variant === 2 && (snap !== undefined || draw !== undefined)) return "wrong-choice";
    if (snap !== undefined) {
        if (draw !== undefined) return "wrong-choice";
        if (!table.snap) return "snap-too-weak";
        for (const s of snapAlso === undefined ? [snap] : [snap, snapAlso]) {
            if (!Number.isInteger(s) || s < 0 || s >= DISPLAY_SIZE) return "out-of-range";
            if (state.board.display[s] === null) return "empty-slot";
        }
        return null;
    }
    if (draw !== undefined) {
        if (!upgraded) return "not-upgraded";
        return validateDrawBatch(state, draw, table.draw, reputationRange(state, seat));
    }
    return null;
}

/** 卡牌 II 的一批：牌库几张 + 展示区哪几格，加起来 1 ~ remaining 张，展示区的格子要在声望范围内、有牌、不重复 */
export function validateDrawBatch(state: GameState, batch: DrawBatch, remaining: number, range: number): RuleError | null {
    const { deck, slots } = batch;
    if (!Number.isInteger(deck) || deck < 0 || !Array.isArray(slots)) return "wrong-choice";
    const total = deck + slots.length;
    if (total < 1 || total > remaining) return "wrong-draw-count";
    if (new Set(slots).size !== slots.length) return "wrong-choice";
    for (const s of slots) {
        if (!Number.isInteger(s) || s < 0 || s >= range) return "out-of-range";
        if (state.board.display[s] === null) return "empty-slot";
    }
    return null;
}

export function applyCards(state: GameState, seat: Seat, x: number, snap?: number, draw?: DrawBatch, snapAlso?: number): GameEvent[] {
    const events: GameEvent[] = [];
    const upgraded = isUpgraded(state, seat, "cards");
    const strength = beginMainAction(state, seat, "cards", x, events);
    const variant = variantNow(state, seat, "cards");
    const table = cardsTable(upgraded, strength, variant);

    // 不管精选还是抽牌，先推休息轨 2 格
    advanceBreak(state, seat, CARDS_BREAK_STEPS, events);

    if (variant === 2) {
        // 刨挖牌（变体 2，12-18 20:32）：先决定刨挖 1 / 2 次（可以不挖），挖完再选抽牌还是精选（那个决定等刨挖做完才能答，waits.ts）
        const times = upgraded ? DIGGING_FIRST.II : DIGGING_FIRST.I;
        state.pending.push({ id: `d${state.decisionSeq++}`, seat, card: variantSource("cards", 2), keyword: "DIGGING", value: times, kind: "digging", remaining: times });
        state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "cardsChoice", strength, upgraded });
    } else runCards(state, seat, upgraded, table, snap, snapAlso, draw, events);

    // 机灵牌（变体 4）：做完以后可以把任意一张行动卡挪到 1 号位（I 面付 2 元，II 面不要钱）
    if (variant === 4) {
        state.pending.push({
            id: `d${state.decisionSeq++}`,
            seat,
            card: variantSource("cards", 4),
            keyword: "CLEVER",
            kind: "moveActionCard",
            cards: [...ACTION_TYPES],
            to: [1],
            ...(upgraded ? {} : { cost: CLEVER_CARDS_COST_I }),
        });
    }
    endMainAction(state, seat, "cards");
    return events;
}

/** 抽牌或者精选（卡牌行动本身；刨挖牌是挖完以后的那个决定） */
function runCards(state: GameState, seat: Seat, upgraded: boolean, table: ReturnType<typeof cardsTable>, snap: number | undefined, snapAlso: number | undefined, draw: DrawBatch | undefined, events: GameEvent[]) {
    if (snap !== undefined) {
        takeDisplaySlot(state, seat, snap, true, events);
        // 精选牌 II 强度 5：再精选 1 张，中间不补展示区
        if (snapAlso !== undefined) takeDisplaySlot(state, seat, snapAlso, true, events);
    } else if (!upgraded) {
        drawToHand(state, seat, table.draw, events);
        queueDiscard(state, seat, table.discard);
    } else {
        let remaining = table.draw;
        if (draw !== undefined) {
            applyDrawBatch(state, seat, draw, events);
            remaining -= draw.deck + draw.slots.length;
        }
        if (remaining > 0) {
            state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "drawCards", remaining, range: reputationRange(state, seat), thenDiscard: table.discard });
        } else {
            queueDiscard(state, seat, table.discard);
        }
    }
}

/** 刨挖牌挖完以后：选精选（snap 写哪格）还是抽牌（不写）。强度、面在决定里记着 */
export function validateCardsChoice(state: GameState, d: Extract<Decision, { kind: "cardsChoice" }>, snap: number | undefined): RuleError | null {
    if (snap === undefined) return null;
    if (!cardsTable(d.upgraded, d.strength, 2).snap) return "snap-too-weak";
    if (!Number.isInteger(snap) || snap < 0 || snap >= DISPLAY_SIZE) return "out-of-range";
    return state.board.display[snap] === null ? "empty-slot" : null;
}

export function applyCardsChoice(state: GameState, seat: Seat, d: Extract<Decision, { kind: "cardsChoice" }>, snap: number | undefined, events: GameEvent[]) {
    runCards(state, seat, d.upgraded, cardsTable(d.upgraded, d.strength, 2), snap, undefined, undefined, events);
}

/** 卡牌 II 抽一批：先拿展示区的（拿走的格子空着，回合结束才补），再从牌库抽 */
export function applyDrawBatch(state: GameState, seat: Seat, batch: DrawBatch, events: GameEvent[]) {
    for (const s of batch.slots) takeDisplaySlot(state, seat, s, false, events);
    if (batch.deck > 0) drawToHand(state, seat, batch.deck, events);
}

function takeDisplaySlot(state: GameState, seat: Seat, slot: number, snap: boolean, events: GameEvent[]) {
    const card = state.board.display[slot]!;
    state.board.display[slot] = null;
    state.players[seat].hand.push(card);
    events.push({ type: "tookFromDisplay", seat, slot, card, ...(snap ? { snap: true } : {}) });
}

function drawToHand(state: GameState, seat: Seat, n: number, events: GameEvent[]) {
    const cards = drawFromDeck(state, n, events);
    state.players[seat].hand.push(...cards);
    events.push({ type: "drewCards", seat, cards, privateTo: seat });
}

/** 要弃几张就排一个决定；手上的牌不够就少弃，没牌就不用弃 */
export function queueDiscard(state: GameState, seat: Seat, count: number) {
    const n = Math.min(count, state.players[seat].hand.length);
    if (n > 0) state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "discardCards", count: n });
}

/** 弃手牌：背面朝上进弃牌堆 */
export function validateDiscardCards(state: GameState, seat: Seat, cards: CardId[], count: number): RuleError | null {
    if (!Array.isArray(cards) || cards.length !== count) return "wrong-count";
    if (new Set(cards).size !== cards.length) return "duplicate-card";
    const hand = state.players[seat].hand;
    if (!cards.every((c) => hand.includes(c))) return "not-in-hand";
    return null;
}

export function discardFromHand(state: GameState, seat: Seat, cards: CardId[], events: GameEvent[]) {
    const p = state.players[seat];
    p.hand = p.hand.filter((c) => !cards.includes(c));
    state.board.discard.push(...cards);
    events.push({ type: "discardedCards", seat, cards: [...cards], privateTo: seat });
}

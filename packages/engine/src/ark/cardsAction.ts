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
import { beginMainAction, endMainAction, isUpgraded, strengthOf, validateMainAction } from "./turn.js";
import type { CardId, DrawBatch, GameEvent, GameState, RuleError, Seat } from "./types.js";

/** 强度对应表里的第几项（强度 5 以上按 5 算） */
const tableIndex = (strength: number) => Math.min(strength, 5) - 1;

export function cardsTable(upgraded: boolean, strength: number): { draw: number; discard: number; snap: boolean } {
    const i = tableIndex(strength);
    return upgraded
        ? { draw: CARDS_II_DRAW[i], discard: CARDS_II_DISCARD[i], snap: strength >= SNAP_MIN_II }
        : { draw: CARDS_I_DRAW[i], discard: CARDS_I_DISCARD[i], snap: strength >= SNAP_MIN_I };
}

export function validateCards(state: GameState, seat: Seat, x: number, snap?: number, draw?: DrawBatch): RuleError | null {
    const err = validateMainAction(state, seat, x, "cards");
    if (err !== null) return err;
    const upgraded = isUpgraded(state, seat, "cards");
    const table = cardsTable(upgraded, strengthOf(state, seat, "cards", x));
    if (snap !== undefined) {
        if (draw !== undefined) return "wrong-choice";
        if (!table.snap) return "snap-too-weak";
        if (!Number.isInteger(snap) || snap < 0 || snap >= DISPLAY_SIZE) return "out-of-range";
        if (state.board.display[snap] === null) return "empty-slot";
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

export function applyCards(state: GameState, seat: Seat, x: number, snap?: number, draw?: DrawBatch): GameEvent[] {
    const events: GameEvent[] = [];
    const upgraded = isUpgraded(state, seat, "cards");
    const strength = beginMainAction(state, seat, "cards", x, events);
    const table = cardsTable(upgraded, strength);

    // 不管精选还是抽牌，先推休息轨 2 格
    advanceBreak(state, seat, CARDS_BREAK_STEPS, events);

    if (snap !== undefined) {
        takeDisplaySlot(state, seat, snap, true, events);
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
            state.pending.push({
                id: `d${state.decisionSeq++}`,
                seat,
                kind: "drawCards",
                remaining,
                range: reputationRange(state, seat),
                thenDiscard: table.discard,
            });
        } else {
            queueDiscard(state, seat, table.discard);
        }
    }

    endMainAction(state, seat, "cards");
    return events;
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

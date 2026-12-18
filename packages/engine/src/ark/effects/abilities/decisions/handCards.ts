// 日光浴（卖手牌，每张 4 元）、育儿袋（压到这只动物下面，每张 +2 吸引力）：0 ~ max 张手牌
import { combinations } from "../../../combinations.js";
import { gainAppeal, gainMoney } from "../../../resources.js";
import type { CardId, GameState, Seat } from "../../../types.js";
import { MAP_SOURCE_CARD } from "../../../bonuses.js";
import { POUCH_APPEAL } from "../pouch.js";
import { SELL_PRICE } from "../sunBathing.js";
import { abilityWhy } from "../types.js";
import { checkCards, type AbilityDecisionHandler } from "./types.js";

function takeFromHand(state: GameState, seat: Seat, cards: readonly CardId[]) {
    const p = state.players[seat];
    p.hand = p.hand.filter((c) => !cards.includes(c));
}

/** 0 ~ max 张的每一种挑法 */
function subsets(hand: readonly CardId[], max: number): CardId[][] {
    const out: CardId[][] = [];
    for (let k = 0; k <= Math.min(max, hand.length); k++) out.push(...combinations(hand, k));
    return out;
}

export const sellCards: AbilityDecisionHandler<"sellCards"> = {
    kind: "sellCards",
    validate(state, seat, d, choice) {
        if (choice.kind !== "sellCards") return "wrong-choice";
        return checkCards(choice.cards, state.players[seat].hand, 0, d.max, "not-in-hand");
    },
    apply(state, seat, d, choice, events) {
        if (choice.kind !== "sellCards" || choice.cards.length === 0) return;
        takeFromHand(state, seat, choice.cards);
        state.board.discard.push(...choice.cards);
        events.push({ type: "soldCards", seat, cards: [...choice.cards], privateTo: seat });
        gainMoney(state, seat, SELL_PRICE * choice.cards.length, abilityWhy(d), events);
    },
    choices(state, seat, d) {
        return subsets(state.players[seat].hand, d.max).map((cards) => ({ kind: "sellCards", cards }));
    },
};

export const tuckCards: AbilityDecisionHandler<"tuckCards"> = {
    kind: "tuckCards",
    validate(state, seat, d, choice) {
        if (choice.kind !== "tuckCards") return "wrong-choice";
        const p = state.players[seat];
        // 压在动物、赞助商（澳洲专家）下面，或者地图下面（地图 7 左边的育儿袋 2，M5-7）
        if (choice.cards.length > 0 && d.card !== MAP_SOURCE_CARD && !p.animals.some((a) => a.card === d.card) && !p.sponsors.includes(d.card)) return "wrong-choice";
        return checkCards(choice.cards, state.players[seat].hand, 0, d.max, "not-in-hand");
    },
    apply(state, seat, d, choice, events) {
        if (choice.kind !== "tuckCards" || choice.cards.length === 0) return;
        takeFromHand(state, seat, choice.cards);
        const p = state.players[seat];
        const animal = p.animals.find((a) => a.card === d.card);
        if (animal) animal.under = [...(animal.under ?? []), ...choice.cards];
        else (p.sponsorUnder ??= {})[d.card] = [...(p.sponsorUnder?.[d.card] ?? []), ...choice.cards]; // 澳洲专家（M5-2）；地图下面的记在 "map" 名下
        events.push({ type: "tuckedCards", seat, card: d.card, cards: [...choice.cards], privateTo: seat });
        gainAppeal(state, seat, POUCH_APPEAL * choice.cards.length, abilityWhy(d), events);
    },
    choices(state, seat, d) {
        return subsets(state.players[seat].hand, d.max).map((cards) => ({ kind: "tuckCards", cards }));
    },
};

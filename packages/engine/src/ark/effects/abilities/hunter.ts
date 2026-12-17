// 狩猎 X：翻开牌库顶 X 张（大家都看得到），留 1 张动物牌进手牌，别的进弃牌堆。
// 一张动物都没有就全弃（说明册）；只有 1 张动物就直接留它
import { drawFromDeck } from "../../deck.js";
import { amount, offerCards, type AbilityEffect } from "./types.js";

export const hunter: AbilityEffect = {
    keyword: "HUNTER",
    play(ctx) {
        const looked = drawFromDeck(ctx.state, amount(ctx), ctx.events);
        if (looked.length === 0) return;
        ctx.events.push({ type: "lookedAtCards", seat: ctx.seat, card: ctx.card.id, keyword: ctx.keyword, cards: [...looked], from: "deck", privateTo: null });
        offerCards(ctx, looked, 1, { animalsOnly: true, shown: true });
    },
};

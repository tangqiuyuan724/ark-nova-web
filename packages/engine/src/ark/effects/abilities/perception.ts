// 洞察力 4：从牌库抽 4 张（只有自己看得到），留 2 张进手牌，别的进弃牌堆。抽不够就有几张算几张
import { drawFromDeck } from "../../deck.js";
import { offerCards, type AbilityEffect } from "./types.js";

export const PERCEPTION_DRAW = 4;
export const PERCEPTION_KEEP = 2;

export const perception: AbilityEffect = {
    keyword: "PERCEPTION_4",
    play(ctx) {
        const looked = drawFromDeck(ctx.state, PERCEPTION_DRAW, ctx.events);
        if (looked.length === 0) return;
        ctx.events.push({ type: "lookedAtCards", seat: ctx.seat, card: ctx.card.id, keyword: ctx.keyword, cards: [...looked], from: "deck", privateTo: ctx.seat });
        offerCards(ctx, looked, PERCEPTION_KEEP, {});
    },
};

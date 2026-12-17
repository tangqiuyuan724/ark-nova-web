// 抵抗：抽 2 张终局计分卡（只有自己看得到），留 1 张，另一张放回那叠底下。
// 说明册：还没人到保护点 10 时，你就多了一张终局计分卡，等有人到 10 时照常弃一张；已经有人到过 10，就是多留 1 张
import { offerCards, type AbilityEffect } from "./types.js";

export const RESISTANCE_DRAW = 2;

export const resistance: AbilityEffect = {
    keyword: "RESISTANCE",
    play(ctx) {
        const looked = ctx.state.board.finalScoringDeck.splice(0, RESISTANCE_DRAW);
        if (looked.length === 0) return;
        ctx.events.push({ type: "lookedAtCards", seat: ctx.seat, card: ctx.card.id, keyword: ctx.keyword, cards: [...looked], from: "finalScoring", privateTo: ctx.seat });
        offerCards(ctx, looked, 1, { finalScoring: true });
    },
};

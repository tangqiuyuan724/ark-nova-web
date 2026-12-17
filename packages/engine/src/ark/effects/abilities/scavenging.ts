// 食腐 X：弃牌堆洗一下，随机抽 X 张（只有自己看得到），留 1 张进手牌，别的放回弃牌堆。
// 弃牌堆不够 X 张就抽完为止；空的就没效果（计划 4 节）
import { shuffle } from "../../rng.js";
import { amount, offerCards, type AbilityEffect } from "./types.js";

export const scavenging: AbilityEffect = {
    keyword: "SCAVENGING",
    play(ctx) {
        const b = ctx.state.board;
        if (b.discard.length === 0) return;
        const [mixed, rng] = shuffle(b.discard, ctx.state.rng);
        ctx.state.rng = rng;
        const looked = mixed.slice(0, amount(ctx));
        b.discard = mixed.slice(looked.length);
        ctx.events.push({ type: "lookedAtCards", seat: ctx.seat, card: ctx.card.id, keyword: ctx.keyword, cards: [...looked], from: "discard", privateTo: ctx.seat });
        offerCards(ctx, looked, 1, {});
    },
};

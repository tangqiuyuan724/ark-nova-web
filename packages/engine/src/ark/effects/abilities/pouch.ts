// 育儿袋 X：最多 X 张手牌压到这只动物下面，每张 +2 吸引力。可以不压；手里没牌就不问了。
// 压着的牌没有任何作用；这只动物放归野外时一起进弃牌堆，吸引力不退（说明册）
import { amount, queueAbilityDecision, type AbilityEffect } from "./types.js";

export const POUCH_APPEAL = 2;

export const pouch: AbilityEffect = {
    keyword: "POUCH",
    play(ctx) {
        if (ctx.state.players[ctx.seat].hand.length === 0) return;
        queueAbilityDecision(ctx, "tuckCards", { max: amount(ctx) });
    },
};

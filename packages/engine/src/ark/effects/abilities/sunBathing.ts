// 日光浴 X：卖最多 X 张手牌，每张 4 元（进弃牌堆）。可以一张都不卖；手里没牌就不问了
import { amount, queueAbilityDecision, type AbilityEffect } from "./types.js";

export const SELL_PRICE = 4;

export const sunBathing: AbilityEffect = {
    keyword: "SUN_BATHING",
    play(ctx) {
        if (ctx.state.players[ctx.seat].hand.length === 0) return;
        queueAbilityDecision(ctx, "sellCards", { max: amount(ctx) });
    },
};

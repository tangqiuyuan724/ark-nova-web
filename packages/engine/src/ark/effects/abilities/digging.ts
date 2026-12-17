// 刨挖 X：最多 X 次，每次二选一：弃展示区一张、补展示区；或者弃一张手牌、从牌库抽一张。做完一次再选下一次，可以提前停
import { amount, queueAbilityDecision, type AbilityEffect } from "./types.js";

export const digging: AbilityEffect = {
    keyword: "DIGGING",
    play(ctx) {
        queueAbilityDecision(ctx, "digging", { remaining: amount(ctx) });
    },
};

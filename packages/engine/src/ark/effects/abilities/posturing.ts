// 姿态 X：最多 X 次，每次免费放 1 个贩售亭或休憩亭（卡面"你可以"）。照常的放置规则：贩售亭之间隔开、
// 建造 II 才能盖的格子要建造 II；有放置奖励，休憩亭照常 +1 吸引力。一个一个放，可以提前停；哪里都放不下就不问
import { amount, queueAbilityDecision, type AbilityEffect } from "./types.js";
import { canPlaceAny } from "./decisions/placeBuilding.js";

export const POSTURING_BUILDINGS = ["kiosk", "pavilion"] as const;

export const posturing: AbilityEffect = {
    keyword: "POSTURING",
    play(ctx) {
        const buildings = [...POSTURING_BUILDINGS];
        if (!canPlaceAny(ctx.state, ctx.seat, buildings, false)) return;
        queueAbilityDecision(ctx, "placeBuilding", { buildings, remaining: amount(ctx) });
    },
};

// 炫耀：如果可以，免费放鸟禽馆（卡面"你可以"）。不用建造 II（说明册），别的放置规则照常（建造 II 才能盖的格子照样要）。
// 已经有鸟禽馆、哪里都放不下就不问
import { queueAbilityDecision, type AbilityEffect } from "./types.js";
import { canPlaceAny } from "./decisions/placeBuilding.js";

export const peacocking: AbilityEffect = {
    keyword: "PEACOCKING",
    play(ctx) {
        if (!canPlaceAny(ctx.state, ctx.seat, ["largeBirdAviary"], true)) return;
        queueAbilityDecision(ctx, "placeBuilding", { buildings: ["largeBirdAviary"], remaining: 1, ignoreBuildII: true });
    },
};

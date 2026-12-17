// 水亲和 X（推广牌 341 水豚）：萌宠园挨着水，+X 吸引力。推广牌开关开着才会出现
import { gainAppeal } from "../../resources.js";
import { adjacentTerrain } from "../../zoo.js";
import { amount, why, type AbilityEffect } from "./types.js";

export const waterAffinity: AbilityEffect = {
    keyword: "WATER_AFFINITY",
    play(ctx) {
        const p = ctx.state.players[ctx.seat];
        const zoo = p.buildings.find((b) => b.type === "pettingZoo");
        if (zoo !== undefined && adjacentTerrain(p, zoo.hexes).water > 0) gainAppeal(ctx.state, ctx.seat, amount(ctx), why(ctx), ctx.events);
    },
};

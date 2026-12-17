// 呼唤：唤醒 1 个工人（从地图上最下面那格拿，那格印着奖励就拿）。都唤醒了就没效果（说明册）
import { activateWorker } from "../../bonuses.js";
import { why, type AbilityEffect } from "./types.js";

export const fullThroated: AbilityEffect = {
    keyword: "FULL_THROATED",
    play(ctx) {
        activateWorker(ctx.state, ctx.seat, why(ctx), ctx.events);
    },
};

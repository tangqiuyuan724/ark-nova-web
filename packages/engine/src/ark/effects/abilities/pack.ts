// 群居：你的动物园里每个食肉图标 +1 吸引力（算上这只）
import { iconCount } from "../../icons.js";
import { gainAppeal } from "../../resources.js";
import { why, type AbilityEffect } from "./types.js";

export const pack: AbilityEffect = {
    keyword: "PACK",
    play(ctx) {
        gainAppeal(ctx.state, ctx.seat, iconCount(ctx.state.players[ctx.seat], "predator"), why(ctx), ctx.events);
    },
};

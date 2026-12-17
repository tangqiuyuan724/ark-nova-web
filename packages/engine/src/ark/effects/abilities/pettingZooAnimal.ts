// 萌宠动物：你的动物园里每个萌宠图标 +3 吸引力（算上这只）。
// 说明册：第 1 只给 3、第 2 只给 6、第 3 只给 9；萌宠园最多住 3 只。M1 漏了这一条，打出来什么都不给（M4-1 补上）
import { iconCount } from "../../icons.js";
import { gainAppeal } from "../../resources.js";
import { why, type AbilityEffect } from "./types.js";

export const pettingZooAnimal: AbilityEffect = {
    keyword: "PETTING_ZOO_ANIMAL",
    play(ctx) {
        const n = iconCount(ctx.state.players[ctx.seat], "pet");
        gainAppeal(ctx.state, ctx.seat, 3 * n, why(ctx), ctx.events);
    },
};

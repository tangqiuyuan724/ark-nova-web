// 跳跃 X：休息标记推 X 格，拿 X 元。
// 推到终点：叫休息、拿 1 个 X 标记，这个回合结束后休息（和平时一样，breakTrack.ts）。
// 推过头的格数不算，钱照样拿 X（和赞助商"推 X 格拿钱"一样，M1 定的）
import { advanceBreak } from "../../breakTrack.js";
import { gainMoney } from "../../resources.js";
import { amount, why, type AbilityEffect } from "./types.js";

export const jumping: AbilityEffect = {
    keyword: "JUMPING",
    play(ctx) {
        const x = amount(ctx);
        advanceBreak(ctx.state, ctx.seat, x, ctx.events);
        gainMoney(ctx.state, ctx.seat, x, why(ctx), ctx.events);
    },
};

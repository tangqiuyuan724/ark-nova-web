// 捕捉 1：展示区任意一张拿进手牌（不看声望范围）。拿空的格子回合结束才补。
// 捕捉 2：拿两次；两次之间可以先补展示区（你选）
import { queueAbilityDecision, type AbilityContext, type AbilityEffect } from "./types.js";

function snap(ctx: AbilityContext, times: number) {
    if (ctx.state.board.display.every((c) => c === null)) return;
    queueAbilityDecision(ctx, "snapCard", { remaining: times, canRefill: false });
}

export const snapping1: AbilityEffect = { keyword: "SNAPPING_1", play: (ctx) => snap(ctx, 1) };
export const snapping2: AbilityEffect = { keyword: "SNAPPING_2", play: (ctx) => snap(ctx, 2) };

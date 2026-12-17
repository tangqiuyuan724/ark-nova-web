// 创造力的三种：
//  - 创造力（X）：拿 X 个 X 标记（数据里没写数，卡面是 1 个）
//  - 创造力·熊：所有人的动物园里每个熊图标 1 个，最多 3 个
//  - 创造力·灵长：你的动物园里灵长图标 ≥1 / ≥3 / ≥5 拿 1 / 2 / 3 个
// X 标记最多 5 个，多的不要
import { iconCount } from "../../icons.js";
import { gainXTokens } from "../../resources.js";
import { amount, why, type AbilityEffect } from "./types.js";

export const inventive: AbilityEffect = {
    keyword: "INVENTIVE",
    play(ctx) {
        gainXTokens(ctx.state, ctx.seat, amount(ctx), why(ctx), ctx.events);
    },
};

export const BEAR_MAX = 3;

export const inventiveBear: AbilityEffect = {
    keyword: "INVENTIVE_BEAR",
    play(ctx) {
        const bears = ctx.state.players.reduce((s, p) => s + iconCount(p, "bear"), 0);
        gainXTokens(ctx.state, ctx.seat, Math.min(BEAR_MAX, bears), why(ctx), ctx.events);
    },
};

/** 灵长图标几个能拿几个 X 标记：1 / 3 / 5 个 → 1 / 2 / 3 */
export function primateXTokens(primates: number): number {
    return primates >= 5 ? 3 : primates >= 3 ? 2 : primates >= 1 ? 1 : 0;
}

export const inventivePrimary: AbilityEffect = {
    keyword: "INVENTIVE_PRIMARY",
    play(ctx) {
        const n = primateXTokens(iconCount(ctx.state.players[ctx.seat], "primate"));
        gainXTokens(ctx.state, ctx.seat, n, why(ctx), ctx.events);
    },
};

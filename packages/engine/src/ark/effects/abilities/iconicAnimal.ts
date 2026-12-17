// 标志性动物：所有人的动物园里每个这个大洲的图标 +1 吸引力，最多 8（卡面"所有的动物园"）。
// 数法和打出条件一样：动物、赞助商、伙伴动物园都算（计划第 8 节第 9 条）
import type { Tag } from "../../content/index.js";
import { iconCount } from "../../icons.js";
import { gainAppeal } from "../../resources.js";
import { why, type AbilityEffect } from "./types.js";

export const ICONIC_MAX = 8;

export const iconicAnimal: AbilityEffect = {
    keyword: "ICONIC_ANIMAL",
    play(ctx) {
        // E神数据里大小写不统一：Europe、Americas、africa……
        const tag = String(ctx.value).toLowerCase() as Tag;
        const n = ctx.state.players.reduce((s, p) => s + iconCount(p, tag), 0);
        gainAppeal(ctx.state, ctx.seat, Math.min(ICONIC_MAX, n), why(ctx), ctx.events);
    },
};

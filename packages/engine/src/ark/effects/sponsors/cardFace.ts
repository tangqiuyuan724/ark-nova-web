// 卡面黄框（⚡ 打出时）里有、E神中文说明里没写的效果（12-18 02:40 对着卡面核对，你 02:44 确认；见《核对-赞助商卡面和效果》）。
// 都是打出时一次性拿；数图标、数动物都按打出这张牌以后的动物园（这张牌自己的图标也算）。
//  203 兽医：1 / 2 / 3 所大学 → 2 / 5 / 10 元
//  204 科学博物馆：每个研究图标 2 元           208 科学图书馆：每个研究图标 1 吸引力
//  206 医学突破：每支持过一次保护项目 2 吸引力
//  209 技术研究所、224 迁徙记录、225 检疫实验室：1 个 X 标记
//  210~214 美洲 / 欧洲 / 澳洲 / 亚洲 / 非洲专家：每个那个大洲图标 1 吸引力
//  220 联邦资助金：3 元
//  228 世界动物园协会小型动物计划：每只小型动物 2 元
//  229 小型动物专家：每只小型动物 1 吸引力     230 大型动物专家：每只大型动物 2 吸引力
//  231~235 灵长 / 爬行 / 鸟 / 食肉 / 食草资助计划：每个那种图标 1 吸引力
//  241 水文学家：每个水域图标 1 吸引力          242 地质学家：每 2 个岩石图标 3 吸引力
import { animalById, type AnimalCard, type Tag } from "../../content/index.js";
import { iconCount } from "../../icons.js";
import { gainAppeal, gainMoney, gainXTokens } from "../../resources.js";
import type { PlayerState } from "../../types.js";
import { isLarge, isSmall } from "./rules.js";
import { sponsorWhy, type SponsorContext, type SponsorEffect } from "./types.js";

/** 兽医：有几所大学拿几元 */
export const VETERINARIAN_MONEY = [0, 2, 5, 10];

const appeal = (n: (p: PlayerState) => number): SponsorEffect => ({
    covers: ["immediate"],
    onPlay: (ctx: SponsorContext) => {
        const v = n(ctx.state.players[ctx.owner]);
        if (v > 0) gainAppeal(ctx.state, ctx.owner, v, sponsorWhy(ctx.card), ctx.events);
    },
});
const money = (n: (p: PlayerState) => number): SponsorEffect => ({
    covers: ["immediate"],
    onPlay: (ctx: SponsorContext) => {
        const v = n(ctx.state.players[ctx.owner]);
        if (v > 0) gainMoney(ctx.state, ctx.owner, v, sponsorWhy(ctx.card), ctx.events);
    },
});
const xToken: SponsorEffect = { covers: ["immediate"], onPlay: ({ state, owner, card, events }) => gainXTokens(state, owner, 1, sponsorWhy(card), events) };
const icons = (tag: Tag) => (p: PlayerState) => iconCount(p, tag);
const animals = (pred: (a: AnimalCard) => boolean) => (p: PlayerState) => p.animals.filter((a) => pred(animalById(a.card)!)).length;

/** 打出时拿多少（给面板、测试看；X 标记的不在这里） */
export const CARD_FACE_EFFECTS: Record<string, SponsorEffect> = {
    "203": money((p) => VETERINARIAN_MONEY[Math.min(p.universities.length, 3)]),
    "204": money((p) => 2 * iconCount(p, "science")),
    "206": appeal((p) => 2 * p.leftTaken.length),
    "208": appeal(icons("science")),
    "209": xToken,
    "210": appeal(icons("americas")),
    "211": appeal(icons("europe")),
    "212": appeal(icons("australia")),
    "213": appeal(icons("asia")),
    "214": appeal(icons("africa")),
    "220": money(() => 3),
    "224": xToken,
    "225": xToken,
    "228": money((p) => 2 * animals(isSmall)(p)),
    "229": appeal(animals(isSmall)),
    "230": appeal((p) => 2 * animals(isLarge)(p)),
    "231": appeal(icons("primate")),
    "232": appeal(icons("reptile")),
    "233": appeal(icons("bird")),
    "234": appeal(icons("predator")),
    "235": appeal(icons("herbivore")),
    "241": appeal(icons("water")),
    "242": appeal((p) => 3 * Math.floor(iconCount(p, "rock") / 2)),
};

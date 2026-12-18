// 收入类赞助商（M5-1，休息第 ⑤ 步）：
//  201 科学实验室：从牌库或声望范围拿 1 张（排在休息里，一个个来）
//  206 医学突破：+1 保护点；209 科技研究所：1 个 X 标记；220 联邦拨款：3 元
//  231~235 赞助：灵长 / 爬行 / 鸟 / 食肉 / 食草：那种图标有 1/3/5 个，3/6/9 元
//  257 侧门：挨着它的每个建筑 2 元（空的标准饲养区不算）
import { BUILDINGS } from "../../buildings.js";
import type { Tag } from "../../content/index.js";
import { neighbors } from "../../hex.js";
import { iconCount } from "../../icons.js";
import { breakDrawOne } from "../../breakTrack.js";
import { gainConservation, gainMoney, gainXTokens } from "../../resources.js";
import type { PlayerState } from "../../types.js";
import { sponsorWhy, type SponsorEffect } from "./types.js";

/** 赞助：图标有 1 / 3 / 5 个时收 3 / 6 / 9 元 */
export const SPONSORSHIP_STEPS: readonly { icons: number; money: number }[] = [
    { icons: 5, money: 9 },
    { icons: 3, money: 6 },
    { icons: 1, money: 3 },
];
export const sponsorshipMoney = (icons: number) => SPONSORSHIP_STEPS.find((s) => icons >= s.icons)?.money ?? 0;

const sponsorship = (tag: Tag): SponsorEffect => ({
    covers: ["income"],
    income: ({ state, owner, card, events }) => {
        const money = sponsorshipMoney(iconCount(state.players[owner], tag));
        if (money > 0) gainMoney(state, owner, money, sponsorWhy(card), events);
    },
});

/** 侧门的收入：挨着侧门（共一条边）的每个建筑 2 元；空的标准饲养区不算 */
export const SIDE_ENTRANCE_MONEY = 2;
export function sideEntranceIncome(p: PlayerState): number {
    const gate = p.buildings.find((b) => b.type === "unique257");
    if (gate === undefined) return 0;
    const around = new Set(gate.hexes.flatMap((h) => neighbors(h)).filter((h) => !gate.hexes.includes(h)));
    const touching = p.buildings.filter((b) => b !== gate && b.hexes.some((h) => around.has(h)));
    return touching.filter((b) => !(BUILDINGS[b.type].standard && !b.occupied)).length * SIDE_ENTRANCE_MONEY;
}

export const INCOME_EFFECTS: Record<string, SponsorEffect> = {
    // 201 的收入：排进休息里"拿牌"那一队（breakTrack.ts），和地图左边"从展示区拿 1 张"一样一个个来
    "201": { covers: ["income"], income: ({ state, owner }) => breakDrawOne(state, owner) },
    "206": { covers: ["income"], income: ({ state, owner, card, events }) => gainConservation(state, owner, 1, sponsorWhy(card), events) },
    "209": { covers: ["income"], income: ({ state, owner, card, events }) => gainXTokens(state, owner, 1, sponsorWhy(card), events) },
    "220": { covers: ["income"], income: ({ state, owner, card, events }) => gainMoney(state, owner, 3, sponsorWhy(card), events) },
    "231": sponsorship("primate"),
    "232": sponsorship("reptile"),
    "233": sponsorship("bird"),
    "234": sponsorship("predator"),
    "235": sponsorship("herbivore"),
    "257": {
        covers: ["income"],
        income: ({ state, owner, card, events }) => {
            const money = sideEntranceIncome(state.players[owner]);
            if (money > 0) gainMoney(state, owner, money, sponsorWhy(card), events);
        },
    },
};

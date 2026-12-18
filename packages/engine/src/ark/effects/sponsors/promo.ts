// 推广牌的赞助商（12-18 12:26 你说 282 没自动；281 一起做了）：
//  281 游戏厅：收入：吸引力每 10 点 1 元。终局：吸引力比你少的每个人，你 +2 吸引力（最先算，finalScoring.ts）
//  282 推销团队：打出时：找一张人物赞助商——从牌库一张张翻，第一张人物赞助商进手牌，别的弃掉（和好莱坞山翻牌一样）。
//    被动：任何人打出人物赞助商（它自己也是人物赞助商，打出它自己也算，和图标"它自己也算"一样），主人 +2 元、+1 吸引力
import { sponsorById, type SponsorCard } from "../../content/index.js";
import { revealUntil } from "../../mapAbilities.js";
import { gainAppeal, gainMoney } from "../../resources.js";
import { sponsorWhy, type SponsorEffect } from "./types.js";

export const ARCADE_APPEAL_STEP = 10;
export const ARCADE_END_APPEAL = 2;
export const PROMOTION_MONEY = 2;
export const PROMOTION_APPEAL = 1;

export const isHumanSponsor = (card: SponsorCard | undefined) => card?.type === "HUMAN";

export const PROMO_EFFECTS: Record<string, SponsorEffect> = {
    "281": {
        covers: ["income", "endgame"],
        income: ({ state, owner, card, events }) => {
            const money = Math.floor(state.players[owner].appeal / ARCADE_APPEAL_STEP);
            if (money > 0) gainMoney(state, owner, money, sponsorWhy(card), events);
        },
    },
    "282": {
        covers: ["immediate", "passive"],
        onPlay: ({ state, owner, card, events }) => revealUntil(state, owner, (c) => isHumanSponsor(sponsorById(c)), card, "PROMOTION_TEAM", events),
        sponsorPlayed: {
            applies: (played) => isHumanSponsor(sponsorById(played)),
            chip: { text: `+${PROMOTION_MONEY} 元 +${PROMOTION_APPEAL} 吸引力` },
            on: ({ state, owner, card, events }) => {
                gainMoney(state, owner, PROMOTION_MONEY, sponsorWhy(card), events);
                gainAppeal(state, owner, PROMOTION_APPEAL, sponsorWhy(card), events);
            },
        },
    },
};

// 任何人的动物园打出某种图标时，主人拿东西（M5-1）。别人的回合里也照拿，不用选。
//  208 科学图书馆：研究，每个 2 元
//  236~240 灵长 / 爬行 / 鸟 / 食肉 / 食草专家：那种图标，每个 3 元
//  251 北极熊馆：熊，每个 +2 吸引力
import type { Tag } from "../../content/index.js";
import { gainAppeal, gainMoney } from "../../resources.js";
import { sponsorWhy, type SponsorEffect } from "./types.js";

const money = (tag: Tag, each: number): SponsorEffect => ({
    covers: ["passive"],
    icons: {
        scope: "any",
        tags: [tag],
        chip: (icons) => ({ gain: "money", amount: each * icons.filter((t) => t === tag).length }),
        on: ({ state, owner, card, icons, events }) => {
            const n = icons.filter((t) => t === tag).length;
            if (n > 0) gainMoney(state, owner, n * each, sponsorWhy(card), events);
        },
    },
});

export const ANY_ZOO_EFFECTS: Record<string, SponsorEffect> = {
    "208": money("science", 2),
    "236": money("primate", 3),
    "237": money("reptile", 3),
    "238": money("bird", 3),
    "239": money("predator", 3),
    "240": money("herbivore", 3),
    "251": {
        covers: ["passive"],
        icons: {
            scope: "any",
            tags: ["bear"],
            chip: (icons) => ({ gain: "appeal", amount: 2 * icons.filter((t) => t === "bear").length }),
            on: ({ state, owner, card, icons, events }) => {
                const n = icons.filter((t) => t === "bear").length;
                if (n > 0) gainAppeal(state, owner, 2 * n, sponsorWhy(card), events);
            },
        },
    },
};

// 改规则的赞助商（M5-3）在总表里登记"这一类自动了"；规则本身写在各自的地方（见 rules.ts 开头）。
// 另外几张的"打出时"、探险家的被动也在这里：
//  219 综合研究员打出时：你动物园里每个水域、岩石要求（动物牌左边的）2 元
//  262 探险家打出时：你动物园里每种不同的大洲、类目图标 2 元；
//      被动：每拿到一种动物园里还没有的大洲、类目图标 +1 吸引力、2 元（放进先后那一排）
import { animalById, type Tag } from "../../content/index.js";
import { ANIMAL_CATEGORIES, CONTINENT_TAGS, iconCount } from "../../icons.js";
import { gainAppeal, gainMoney } from "../../resources.js";
import { sponsorWhy, type SponsorEffect } from "./types.js";

const passive: SponsorEffect = { covers: ["passive"] };

/** 综合研究员：每个水域、岩石要求 2 元 */
export const DIVERSITY_MONEY = 2;
/** 探险家：每种图标 2 元；新图标 +1 吸引力、2 元 */
export const EXPLORER_MONEY = 2;
export const EXPLORER_NEW = { appeal: 1, money: 2 };

const KINDS: readonly Tag[] = [...CONTINENT_TAGS, ...ANIMAL_CATEGORIES];

/** 这次的图标里，动物园里以前没有的那几种（placed：这张牌已经放进去了，算的时候要扣掉它自己） */
function newKinds(have: (t: Tag) => number, icons: readonly Tag[], placed: boolean): Tag[] {
    const kinds = [...new Set(icons.filter((t) => KINDS.includes(t)))];
    return kinds.filter((t) => have(t) - (placed ? icons.filter((i) => i === t).length : 0) <= 0);
}

export const RULE_EFFECTS: Record<string, SponsorEffect> = {
    "203": passive,
    "215": passive,
    "217": passive,
    "218": passive,
    "221": passive,
    "224": passive,
    "225": passive,
    "229": passive,
    "230": passive,
    "241": passive,
    "242": passive,
    "219": {
        covers: ["passive", "immediate"],
        onPlay: ({ state, owner, card, events }) => {
            const p = state.players[owner];
            const n = p.animals.reduce((s, a) => s + (animalById(a.card)!.water ?? 0) + (animalById(a.card)!.rock ?? 0), 0);
            if (n > 0) gainMoney(state, owner, n * DIVERSITY_MONEY, sponsorWhy(card), events);
        },
    },
    "262": {
        covers: ["passive", "immediate"],
        onPlay: ({ state, owner, card, events }) => {
            const p = state.players[owner];
            const n = KINDS.filter((t) => iconCount(p, t) > 0).length;
            if (n > 0) gainMoney(state, owner, n * EXPLORER_MONEY, sponsorWhy(card), events);
        },
        icons: {
            scope: "own",
            tags: KINDS,
            chip: () => ({ text: "NEW_ICONS" }),
            active: (state, owner, _card, icons, placed) => newKinds((t) => iconCount(state.players[owner], t), icons, placed).length > 0,
            on: ({ state, owner, card, icons, events }) => {
                const n = newKinds((t) => iconCount(state.players[owner], t), icons, true).length;
                if (n === 0) return;
                gainAppeal(state, owner, n * EXPLORER_NEW.appeal, sponsorWhy(card), events);
                gainMoney(state, owner, n * EXPLORER_NEW.money, sponsorWhy(card), events);
            },
        },
    },
};

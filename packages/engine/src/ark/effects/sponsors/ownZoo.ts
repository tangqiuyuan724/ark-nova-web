// 你自己的动物园打出某种图标时（M5-2，17 张）。一个图标算一次（一张牌 2 个研究图标就做两次）。
// 要选的借用动物能力的那套决定（育儿袋、洞察力、日光浴、狩猎、机灵、免费放建筑），面板和动物能力一样。
//  202 发言人：研究 → +1 声望          204 科学博物馆：研究 → +1 保护点
//  210 美洲专家：美洲 → 可以免费建 1 个贩售亭      211 欧洲专家：欧洲 → 可以免费建 1 个 1 格饲养区
//  212 澳洲专家：澳洲 → 育儿袋 1（压在这张牌下面）  213 亚洲专家：亚洲 → 可以免费建 1 个休憩亭
//  214 非洲专家：非洲 → 机灵（当前行动做完以后）
//  243~247 狐獴洞 / 企鹅池 / 水族馆 / 缆车 / 狒狒岩：食草 / 鸟 / 水域 / 岩石 / 灵长 → +2 吸引力
//  248 猕猴公园：灵长 → 1 个 X 标记      249 横斑林鸮小屋：鸟 → 洞察力 2（抽 2 留 1）
//  250 海龟池：爬行 → 日光浴 2           252 斑鬣狗园：食肉 → 狩猎 X（X = 你动物园里的食肉图标数）
//  253 霍加狓马厩：食草 → 可以拿掉这张牌上 1 个标记、付等级那么多钱，从手牌打 1 张赞助商
import type { AnimalCard, Tag } from "../../content/index.js";
import type { BuildingType } from "../../buildings.js";
import { drawFromDeck } from "../../deck.js";
import { iconCount } from "../../icons.js";
import { gainAppeal, gainConservation, gainReputation, gainXTokens } from "../../resources.js";
import { ABILITY_EFFECTS } from "../abilities/index.js";
import { canPlaceAny } from "../abilities/decisions/placeBuilding.js";
import { offerCards, queueAbilityDecision, type AbilityContext } from "../abilities/types.js";
import { sponsorWhy, type SponsorContext, type SponsorEffect } from "./types.js";

type IconCtx = SponsorContext & { by: number; icons: readonly Tag[] };

/** 借用动物能力那套：上下文里的"牌"是这张赞助商牌（只用到编号） */
function abilityCtx(ctx: SponsorContext, keyword: string, value?: number): AbilityContext {
    return { state: ctx.state, seat: ctx.owner, card: { id: ctx.card } as AnimalCard, keyword, value, events: ctx.events };
}

/** 这次打出了几个 tag 图标 */
const countOf = (icons: readonly Tag[], tag: Tag) => icons.filter((t) => t === tag).length;

/** 每个图标拿一次东西，不用选 */
function gain(tag: Tag, what: "appeal" | "conservation" | "reputation" | "xTokens", each: number): SponsorEffect {
    const fn = { appeal: gainAppeal, conservation: gainConservation, reputation: gainReputation, xTokens: gainXTokens }[what];
    return {
        covers: ["passive"],
        icons: {
            scope: "own",
            tags: [tag],
            chip: (icons) => ({ gain: what, amount: each * countOf(icons, tag) }),
            on: (ctx) => {
                const n = countOf(ctx.icons, tag);
                if (n > 0) fn(ctx.state, ctx.owner, each * n, sponsorWhy(ctx.card), ctx.events);
            },
        },
    };
}

/** 每个图标：可以免费建 1 个 building（地图上哪都放不下就不问） */
function freeBuilding(tag: Tag, building: BuildingType, keyword: string): SponsorEffect {
    return {
        covers: ["passive"],
        icons: {
            scope: "own",
            tags: [tag],
            chip: () => ({ text: keyword }),
            on: (ctx) => {
                const n = countOf(ctx.icons, tag);
                if (n === 0 || !canPlaceAny(ctx.state, ctx.owner, [building], false)) return;
                queueAbilityDecision(abilityCtx(ctx, keyword), "placeBuilding", { buildings: [building], remaining: n });
            },
        },
    };
}

/** 每个图标做一次某个动物能力 */
function ability(tag: Tag, keyword: string, value: (ctx: IconCtx) => number | undefined): SponsorEffect {
    return {
        covers: ["passive"],
        icons: {
            scope: "own",
            tags: [tag],
            chip: () => ({ text: keyword }),
            on: (ctx) => {
                for (let i = 0; i < countOf(ctx.icons, tag); i++) ABILITY_EFFECTS.get(keyword)!.play(abilityCtx(ctx, keyword, value(ctx)));
            },
        },
    };
}

/** 洞察力 2：从牌库抽 2 张（只有自己看得到），留 1 张 */
export const PERCEPTION_2 = { draw: 2, keep: 1 };
const owlHut: SponsorEffect = {
    covers: ["passive"],
    icons: {
        scope: "own",
        tags: ["bird"],
        chip: () => ({ text: "PERCEPTION_2" }),
        on: (ctx) => {
            for (let i = 0; i < countOf(ctx.icons, "bird"); i++) {
                const a = abilityCtx(ctx, "PERCEPTION_2");
                const looked = drawFromDeck(ctx.state, PERCEPTION_2.draw, ctx.events);
                if (looked.length === 0) return;
                ctx.events.push({ type: "lookedAtCards", seat: ctx.owner, card: ctx.card, keyword: "PERCEPTION_2", cards: [...looked], from: "deck", privateTo: ctx.owner });
                offerCards(a, looked, PERCEPTION_2.keep, {});
            }
        },
    },
};

/** 霍加狓马厩：每个食草图标，牌上还有标记就问一次"付钱打赞助商" */
const okapi: SponsorEffect = {
    covers: ["passive"],
    icons: {
        scope: "own",
        tags: ["herbivore"],
        chip: () => ({ text: "OKAPI" }),
        active: (state, owner, card) => (state.players[owner].sponsorTokens?.[card] ?? 0) > 0,
        on: ({ state, owner, card, icons }) => {
            const p = state.players[owner];
            const left = p.sponsorTokens?.[card] ?? 0;
            const n = Math.min(left, countOf(icons, "herbivore"));
            for (let i = 0; i < n; i++) state.pending.push({ id: `d${state.decisionSeq++}`, seat: owner, kind: "sponsorForMoney", token: card });
        },
    },
};

export const OWN_ZOO_EFFECTS: Record<string, SponsorEffect> = {
    "202": gain("science", "reputation", 1),
    "204": gain("science", "conservation", 1),
    "210": freeBuilding("americas", "kiosk", "FREE_KIOSK"),
    "211": freeBuilding("europe", "enclosure1", "FREE_ENCLOSURE_1"),
    "212": ability("australia", "POUCH", () => 1),
    "213": freeBuilding("asia", "pavilion", "FREE_PAVILION"),
    "214": ability("africa", "CLEVER", () => undefined),
    "243": gain("herbivore", "appeal", 2),
    "244": gain("bird", "appeal", 2),
    "245": gain("water", "appeal", 2),
    "246": gain("rock", "appeal", 2),
    "247": gain("primate", "appeal", 2),
    "248": gain("primate", "xTokens", 1),
    "249": owlHut,
    "250": ability("reptile", "SUN_BATHING", () => 2),
    "252": ability("predator", "HUNTER", (ctx) => iconCount(ctx.state.players[ctx.owner], "predator")),
    "253": okapi,
};

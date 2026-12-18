// 海洋世界的赞助商（M7-3）。文字照 E神 中文说明，E神 没写、卡面上有的照卡面（12-18 15:50 看的卡面图）。
//  265 加盟店：收入：别人动物园里每个贩售亭 1 元；打出时：免费放 1 个贩售亭；终局：有 5 个贩售亭 +1 保护点。条件：至少有 1 个贩售亭
//  266 海洋生物学家：任何动物园打出海洋类图标，每个 3 元
//  267 农场猫：打出时（卡面）：贩售亭 + 休憩亭 1 / 4 / 7 个 → 1 / 3 / 5 吸引力；
//      终局：每个挨着至少 3 个空的能建造格子的贩售亭 +1 保护点（最多 3）
//  268 欧洲会议：你打出欧洲图标，每个可以标示 1 张动物牌；打出时（卡面）：欧洲图标 1 / 3 / 5 个 → 2 / 5 / 10 元；
//      终局：捐过 3 次 +1 保护点
//  270 海洋科考队：你打出海洋类图标，每个二选一：派遣动物园里一张人物赞助商（弃掉）+1 保护点，或者蛙潜 3
//  273 出版物：捐赠时每个研究图标少付 1 元（association.ts 的 donationCost）；打出时：可以捐一次
//  275 驯马师：任何动物园打出萌宠图标，每个 2 元；打出时：从弃牌堆找 1 张萌宠动物进手牌（好几张就挑）
//  276 园艺师：每造一个休憩亭 1 个 X 标记（每次行动最多 1 个，build.ts）；打出时：免费放 1 个休憩亭
//  277 D 型虎鲸野外研究：没有效果
import { animalById, type AnimalCard, type Tag } from "../../content/index.js";
import type { BuildingType } from "../../buildings.js";
import { iconCount } from "../../icons.js";
import { gainAppeal, gainMoney } from "../../resources.js";
import type { PlayerState } from "../../types.js";
import { canPlaceAny } from "../abilities/decisions/placeBuilding.js";
import { marineOptions } from "../abilities/marine.js";
import { offerCards, queueAbilityDecision, type AbilityContext } from "../abilities/types.js";
import { sponsorWhy, type SponsorContext, type SponsorEffect } from "./types.js";

/** 加盟店：别人每个贩售亭几元 */
export const FRANCHISE_MONEY = 1;
/** 海洋生物学家、驯马师：每个图标几元 */
export const MARINE_BIOLOGIST_MONEY = 3;
export const HORSE_WHISPERER_MONEY = 2;
/** 农场猫打出时：贩售亭 + 休憩亭到几个拿几个吸引力 */
export const FARM_CAT_TIERS: readonly [number, number][] = [
    [7, 5],
    [4, 3],
    [1, 1],
];
/** 欧洲会议打出时：欧洲图标到几个拿几元 */
export const EUROPE_CONFERENCE_TIERS: readonly [number, number][] = [
    [5, 10],
    [3, 5],
    [1, 2],
];

const kiosks = (p: PlayerState) => p.buildings.filter((b) => b.type === "kiosk").length;
const tier = (table: readonly [number, number][], n: number) => table.find(([at]) => n >= at)?.[1] ?? 0;

/** 借用动物能力那套决定：上下文里的"牌"是这张赞助商牌 */
const abilityCtx = (ctx: SponsorContext, keyword: string, value?: number): AbilityContext => ({
    state: ctx.state,
    seat: ctx.owner,
    card: { id: ctx.card } as AnimalCard,
    keyword,
    value,
    events: ctx.events,
});

/** 打出时免费放 1 个 building（地图上放不下就不问） */
function freePlace(ctx: SponsorContext, building: BuildingType, keyword: string) {
    if (!canPlaceAny(ctx.state, ctx.owner, [building], false)) return;
    queueAbilityDecision(abilityCtx(ctx, keyword), "placeBuilding", { buildings: [building], remaining: 1 });
}

/** 任何动物园打出 tag 图标，每个拿几元 */
const anyMoney = (tag: Tag, each: number) => ({
    scope: "any" as const,
    tags: [tag],
    chip: (icons: readonly Tag[]) => ({ gain: "money" as const, amount: each * icons.filter((t) => t === tag).length }),
    on: ({ state, owner, card, icons, events }: SponsorContext & { icons: readonly Tag[] }) => {
        const n = icons.filter((t) => t === tag).length;
        if (n > 0) gainMoney(state, owner, n * each, sponsorWhy(card), events);
    },
});

/** 你打出 tag 图标，每个排一个"海洋世界的能力"决定（标示 / 考察）；没得选的不排 */
const ownChoice = (tag: Tag, keyword: string) => ({
    scope: "own" as const,
    tags: [tag],
    chip: () => ({ text: keyword }),
    on: (ctx: SponsorContext & { icons: readonly Tag[] }) => {
        for (let i = 0; i < ctx.icons.filter((t) => t === tag).length; i++) {
            const options = marineOptions(ctx.state, ctx.owner, keyword);
            if (options.length > 0) queueAbilityDecision(abilityCtx(ctx, keyword), "marine", { options });
        }
    },
});

export const MARINE_SPONSOR_EFFECTS: Record<string, SponsorEffect> = {
    "265": {
        covers: ["income", "immediate", "endgame"],
        income: ({ state, owner, card, events }) => {
            const n = state.players.filter((q) => q.seat !== owner).reduce((s, q) => s + kiosks(q), 0);
            if (n > 0) gainMoney(state, owner, n * FRANCHISE_MONEY, sponsorWhy(card), events);
        },
        onPlay: (ctx) => freePlace(ctx, "kiosk", "FREE_KIOSK"),
    },
    "266": { covers: ["passive"], icons: anyMoney("seaAnimal", MARINE_BIOLOGIST_MONEY) },
    "267": {
        covers: ["immediate", "endgame"],
        onPlay: ({ state, owner, card, events }) => {
            const p = state.players[owner];
            const n = p.buildings.filter((b) => b.type === "kiosk" || b.type === "pavilion").length;
            const v = tier(FARM_CAT_TIERS, n);
            if (v > 0) gainAppeal(state, owner, v, sponsorWhy(card), events);
        },
    },
    "268": {
        covers: ["passive", "immediate", "endgame"],
        icons: ownChoice("europe", "MARK"),
        onPlay: ({ state, owner, card, events }) => {
            const v = tier(EUROPE_CONFERENCE_TIERS, iconCount(state.players[owner], "europe"));
            if (v > 0) gainMoney(state, owner, v, sponsorWhy(card), events);
        },
    },
    "270": { covers: ["passive"], icons: ownChoice("seaAnimal", "EXPEDITION") },
    "273": {
        covers: ["passive", "immediate"],
        onPlay: (ctx) => {
            const options = marineOptions(ctx.state, ctx.owner, "DONATE");
            if (options.length > 0) queueAbilityDecision(abilityCtx(ctx, "DONATE"), "marine", { options });
        },
    },
    "275": {
        covers: ["passive", "immediate"],
        icons: anyMoney("pet", HORSE_WHISPERER_MONEY),
        onPlay: (ctx) => {
            const b = ctx.state.board;
            const pets = b.discard.filter((c) => animalById(c)?.tags.includes("pet"));
            if (pets.length === 0) return;
            b.discard = b.discard.filter((c) => !pets.includes(c));
            ctx.events.push({ type: "lookedAtCards", seat: ctx.owner, card: ctx.card, keyword: "HORSE_WHISPERER", cards: [...pets], from: "discard", privateTo: null });
            offerCards(abilityCtx(ctx, "HORSE_WHISPERER"), pets, 1, { shown: true });
        },
    },
    "276": { covers: ["passive", "immediate"], onPlay: (ctx) => freePlace(ctx, "pavilion", "FREE_PAVILION") },
};

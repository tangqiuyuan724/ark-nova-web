// 赞助商牌效果的总表（M5）。一张牌的某类效果在这里有实现就是自动，没有的还是手动结算。
import { UNIQUE_BUILDING_OF } from "../../buildings.js";
import { animalById, sponsorById, type AnimalCard, type SponsorCard, type Tag } from "../../content/index.js";
import type { GameEvent, GameState, Seat } from "../../types.js";
import { ANY_ZOO_EFFECTS } from "./anyZoo.js";
import { CARD_FACE_EFFECTS } from "./cardFace.js";
import { ENDGAME_EFFECTS } from "./endgame.js";
import { IMMEDIATE_EFFECTS } from "./immediate.js";
import { INCOME_EFFECTS } from "./income.js";
import { OWN_ZOO_EFFECTS } from "./ownZoo.js";
import { PROMO_EFFECTS } from "./promo.js";
import { RULE_EFFECTS } from "./ruleEffects.js";
import { WAZA_EFFECTS } from "./waza.js";
import { MARINE_SPONSOR_EFFECTS } from "./marine.js";
import type { SponsorEffect, SponsorEffectType, TriggerChip } from "./types.js";

export * from "./types.js";
export { SIDE_ENTRANCE_MONEY, sideEntranceIncome, sponsorshipMoney } from "./income.js";
export { PERCEPTION_2 } from "./ownZoo.js";
export { finishAnimalsAction, wazaReveal } from "./waza.js";
export * from "./rules.js";
export { connectedHexes, splitHexes, distinctKinds, nativeAppeal, PATENTS_MAX, RESEARCH_OTHERS_MONEY } from "./immediate.js";
export { VETERINARIAN_MONEY } from "./cardFace.js";
export { EUROPE_CONFERENCE_TIERS, FARM_CAT_TIERS, FRANCHISE_MONEY, HORSE_WHISPERER_MONEY, MARINE_BIOLOGIST_MONEY } from "./marine.js";

/** 一张牌可能好几个文件各管一类（比如 201 的收入在 income.ts，打出时在别处），合在一起 */
const FILES: Record<string, SponsorEffect>[] = [INCOME_EFFECTS, ANY_ZOO_EFFECTS, OWN_ZOO_EFFECTS, RULE_EFFECTS, WAZA_EFFECTS, IMMEDIATE_EFFECTS, ENDGAME_EFFECTS, CARD_FACE_EFFECTS, PROMO_EFFECTS, MARINE_SPONSOR_EFFECTS];
export const SPONSOR_EFFECTS: Record<string, SponsorEffect[]> = {};
for (const file of FILES)
    for (const [id, effect] of Object.entries(file)) (SPONSOR_EFFECTS[id] ??= []).push(effect);

/**
 * E神数据里有、但卡面上其实没有的效果（没有文字，只是排版用的空格子）。
 * 带独特建筑的牌（243~257），"打出时"写的是建筑放哪儿，放建筑 M1-6 就自动了；动物园学校（254）另外还要拿 1 张
 */
const BLANK: ReadonlySet<string> = new Set(
    ["208:immediate", "231:immediate", "232:immediate", "233:immediate", "234:immediate", "235:immediate", "241:immediate", "242:immediate"].concat(
        ["243", "244", "245", "246", "247"].map((id) => `${id}:endgame`),
    ),
);

/** 牌上真有的几类效果 */
export function sponsorEffectTypes(card: SponsorCard): SponsorEffectType[] {
    const out: SponsorEffectType[] = [];
    for (const e of card.effects ?? []) {
        const t = e.effectType;
        if (t !== "immediate" && t !== "passive" && t !== "income" && t !== "endgame") continue;
        if (BLANK.has(`${card.id}:${t}`)) continue;
        if (t === "immediate" && UNIQUE_BUILDING_OF[card.id] !== undefined && card.id !== "254") continue; // 只是放建筑
        if (!out.includes(t)) out.push(t);
    }
    return out;
}

/** 这类效果自动了没有 */
export const sponsorCovers = (id: string, type: SponsorEffectType) => (SPONSOR_EFFECTS[id] ?? []).some((e) => e.covers.includes(type));

/** 这张牌上还要手动的几类效果（都自动了就是空的） */
export function sponsorManualTypes(card: SponsorCard): SponsorEffectType[] {
    return sponsorEffectTypes(card).filter((t) => !sponsorCovers(card.id, t));
}

/** 这张牌全自动了没有 */
export const isSponsorAutomated = (id: string) => sponsorManualTypes(sponsorById(id)!).length === 0;

/**
 * 一张牌放进动物园时打出的图标：上边那一行（一个图标一项）；动物牌左边的岩石、水要求，独特建筑左上角的岩石、水要求也算
 * （和 icons.ts 数图标一样）
 */
export function playedIcons(cardId: string): Tag[] {
    const animal = animalById(cardId);
    if (animal !== undefined) {
        return [...animal.tags, ...Array<Tag>(animal.water ?? 0).fill("water"), ...Array<Tag>(animal.rock ?? 0).fill("rock")];
    }
    const sponsor = sponsorById(cardId);
    if (sponsor === undefined) return [];
    const extra = UNIQUE_BUILDING_OF[cardId] !== undefined ? [...Array<Tag>(sponsor.water ?? 0).fill("water"), ...Array<Tag>(sponsor.rock ?? 0).fill("rock")] : [];
    return [...sponsor.tags, ...extra];
}

type IconTrigger = NonNullable<SponsorEffect["icons"]>;

/** owner 的这张赞助商牌，这几个图标会不会触发它（触发了的那几个效果） */
/** placed：这张牌（这几个图标）已经放进动物园了没有（探险家要看图标是不是第一次有，M5-3） */
function triggersOf(state: GameState, owner: Seat, id: string, icons: readonly Tag[], by: Seat, placed: boolean): IconTrigger[] {
    return (SPONSOR_EFFECTS[id] ?? [])
        .map((e) => e.icons)
        .filter((t): t is IconTrigger => t !== undefined)
        .filter((t) => (t.scope === "any" || owner === by) && icons.some((i) => t.tags.includes(i)) && (t.active?.(state, owner, id, icons, placed) ?? true));
}

/**
 * 打一张牌时，打牌的人自己的赞助商牌里会被触发的（M5-2）：放进"先后"那一排，由打牌的人点先后。
 * playing：正在打的这张是赞助商的话它自己也算（它自己的图标也触发它，12-18 00:10 定的）。项目名："sponsor:236"
 */
export function triggerItems(state: GameState, seat: Seat, cardId: string): string[] {
    const icons = playedIcons(cardId);
    const animal = animalById(cardId);
    const own = [...state.players[seat].sponsors];
    if (sponsorById(cardId) !== undefined && !own.includes(cardId)) own.push(cardId);
    return own
        .filter(
            (id) =>
                (icons.length > 0 && triggersOf(state, seat, id, icons, seat, false).length > 0) ||
                (animal !== undefined && animalHooksOf(state, seat, id, animal).length > 0) ||
                playedHooksOf(id, cardId).length > 0,
        )
        .map((id) => `sponsor:${id}`);
}

type AnimalHook = NonNullable<SponsorEffect["animal"]>;
type PlayedHook = NonNullable<SponsorEffect["sponsorPlayed"]>;
/** id 这张牌管不管"有人打出 played 这张赞助商"（推销团队） */
const playedHooksOf = (id: string, played: string): PlayedHook[] =>
    sponsorById(played) === undefined ? [] : (SPONSOR_EFFECTS[id] ?? []).map((e) => e.sponsorPlayed).filter((h): h is PlayedHook => h !== undefined && h.applies(played));

/** by 打出了 played 这张赞助商：别人的推销团队这些马上做（by 自己的在"先后"那一排里） */
export function sponsorPlayedByOthers(state: GameState, by: Seat, played: string, events: GameEvent[]) {
    const n = state.players.length;
    for (let k = 1; k < n; k++) {
        const owner = ((by + k) % n) as Seat;
        for (const id of state.players[owner].sponsors) for (const h of playedHooksOf(id, played)) h.on({ state, owner, card: id, by, played, events });
    }
}
const animalHooksOf = (state: GameState, owner: Seat, id: string, animal: AnimalCard): AnimalHook[] =>
    (SPONSOR_EFFECTS[id] ?? []).map((e) => e.animal).filter((h): h is AnimalHook => h !== undefined && h.applies(state, owner, animal));

/** 这张赞助商牌有没有"打出时"要做的（在打它的先后那一排里是 "effect"） */
export const hasOnPlay = (id: string) => (SPONSOR_EFFECTS[id] ?? []).some((e) => e.onPlay);

/** 做这张赞助商牌"打出时"的效果 */
export function runOnPlay(state: GameState, seat: Seat, id: string, events: GameEvent[]) {
    for (const e of SPONSOR_EFFECTS[id] ?? []) e.onPlay?.({ state, owner: seat, card: id, events });
}

/** "先后"那一排里一个赞助商触发怎么显示 */
export function triggerChip(id: string, cardId: string): TriggerChip {
    const icons = playedIcons(cardId);
    const t = (SPONSOR_EFFECTS[id] ?? []).map((e) => e.icons).find((x) => x && icons.some((i) => x.tags.includes(i)));
    if (t) return t.chip(icons);
    const animal = animalById(cardId);
    const h = animal && (SPONSOR_EFFECTS[id] ?? []).map((e) => e.animal).find((x) => x !== undefined);
    if (h && animal) return h.chip(animal);
    return playedHooksOf(id, cardId)[0]?.chip ?? {};
}

/** 做"先后"那一排里的一个赞助商触发 */
export function runTriggerItem(state: GameState, seat: Seat, id: string, cardId: string, events: GameEvent[]) {
    const icons = playedIcons(cardId);
    for (const t of triggersOf(state, seat, id, icons, seat, true)) t.on({ state, owner: seat, card: id, by: seat, icons, events });
    const animal = animalById(cardId);
    if (animal) for (const h of animalHooksOf(state, seat, id, animal)) h.on({ state, owner: seat, card: id, events }, animal);
    for (const h of playedHooksOf(id, cardId)) h.on({ state, owner: seat, card: id, by: seat, played: cardId, events });
}

/**
 * by 的动物园打出了这些图标：每个人的赞助商牌里，管"任何人的动物园"的都看一遍；管"自己的动物园"的只看 by 自己的。
 * 从 by 起按座位顺序。skipBy：打牌的时候 by 自己的那些放进"先后"那一排（triggerItems），这里不做
 */
export function iconsPlayed(state: GameState, by: Seat, icons: readonly Tag[], events: GameEvent[], skipBy = false) {
    if (icons.length === 0) return;
    const n = state.players.length;
    for (let k = skipBy ? 1 : 0; k < n; k++) {
        const owner = ((by + k) % n) as Seat;
        for (const id of state.players[owner].sponsors) {
            for (const t of triggersOf(state, owner, id, icons, by, true)) t.on({ state, owner, card: id, by, icons, events });
        }
    }
}

/** 休息收入：这个人带收入的赞助商牌，分成自动的和还要手动的 */
export function sponsorIncomeCards(state: GameState, seat: Seat): { auto: string[]; manual: string[] } {
    const auto: string[] = [];
    const manual: string[] = [];
    for (const id of state.players[seat].sponsors) {
        if (!sponsorEffectTypes(sponsorById(id)!).includes("income")) continue;
        if ((SPONSOR_EFFECTS[id] ?? []).some((e) => e.income)) auto.push(id);
        else manual.push(id);
    }
    return { auto, manual };
}

/** 做一张赞助商牌的收入（自动的） */
export function runSponsorIncome(state: GameState, seat: Seat, id: string, events: GameEvent[]) {
    for (const e of SPONSOR_EFFECTS[id] ?? []) e.income?.({ state, owner: seat, card: id, events });
}

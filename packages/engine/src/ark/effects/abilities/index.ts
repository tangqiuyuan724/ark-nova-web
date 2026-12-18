// 动物能力：关键词 → 效果文件（M4）。在这张表里的能力打出来自动结算，不在的排"手动结算"。
// 一步一步加：M4-1 不用选的 11 个 + 水亲和；M4-2 抽弃拿牌的 10 个（要选的排成决定，decisions/）；M4-3 往地图上放东西的 3 个；M4-4 行动卡；M4-5 牵涉别人的
import { animalById, type AnimalCard } from "../../content/index.js";
import type { GameEvent, GameState, Seat } from "../../types.js";
import { dominance } from "./dominance.js";
import { fullThroated } from "./fullThroated.js";
import { iconicAnimal } from "./iconicAnimal.js";
import { inventive, inventiveBear, inventivePrimary } from "./inventive.js";
import { jumping } from "./jumping.js";
import { pack } from "./pack.js";
import { pettingZooAnimal } from "./pettingZooAnimal.js";
import { sponsorMagnet } from "./sponsorMagnet.js";
import { sprint } from "./sprint.js";
import type { AbilityEffect } from "./types.js";
import { waterAffinity } from "./waterAffinity.js";
import { assertion } from "./assertion.js";
import { digging } from "./digging.js";
import { hunter } from "./hunter.js";
import { perception } from "./perception.js";
import { pouch } from "./pouch.js";
import { resistance } from "./resistance.js";
import { scavenging } from "./scavenging.js";
import { snapping1, snapping2 } from "./snapping.js";
import { sunBathing } from "./sunBathing.js";
import { flockAnimal } from "./flockAnimal.js";
import { peacocking } from "./peacocking.js";
import { posturing } from "./posturing.js";
import { ACTION_CARD_EFFECTS } from "./actionCards.js";
import { INTERACTION_EFFECTS } from "./interaction.js";
import { MARINE_EFFECTS, setReefAbilityLookup, setSymbiosisFilter } from "./marine.js";
import { setSymbiosisRunner } from "./decisions/marine.js";

export { ABILITY_NAME, abilityLabel } from "./names.js";
export { primateXTokens } from "./inventive.js";
export type { AbilityContext, AbilityEffect, AbilityDecision, AbilityDecisionKind } from "./types.js";
export { ABILITY_DECISION_KINDS, isAbilityDecision } from "./types.js";
export { abilityDecisionChoices, applyAbilityDecision, canPlaceAny, freePlacements, keepable, validateAbilityDecision } from "./decisions/index.js";
export { flockSize, shareTargets } from "./flockAnimal.js";
export { POSTURING_BUILDINGS } from "./posturing.js";
export { SELL_PRICE } from "./sunBathing.js";
export { POUCH_APPEAL } from "./pouch.js";
export { PILFER_MONEY, TARGET_MIN_APPEAL } from "./interaction.js";
export { isReefDweller, MARK_MONEY, reefItems, runReefEffect, settleMarks, TRADE_MONEY, GLIDE_REWARD } from "./marine.js";

const ALL: AbilityEffect[] = [
    pettingZooAnimal,
    sprint,
    pack,
    iconicAnimal,
    inventive,
    inventiveBear,
    inventivePrimary,
    jumping,
    fullThroated,
    sponsorMagnet,
    dominance,
    waterAffinity,
    // M4-2 抽弃拿牌
    sunBathing,
    scavenging,
    hunter,
    pouch,
    digging,
    snapping1,
    snapping2,
    perception,
    resistance,
    assertion,
    // M4-3 往地图上放东西
    posturing,
    peacocking,
    flockAnimal,
    // M4-4 挪行动卡、多做一个行动、倍数标记
    ...ACTION_CARD_EFFECTS,
    // M4-5 牵涉别人的
    ...INTERACTION_EFFECTS,
    // M7-2 海洋世界
    ...MARINE_EFFECTS,
];

export const ABILITY_EFFECTS: ReadonlyMap<string, AbilityEffect> = new Map(ALL.map((e) => [e.keyword, e]));

/** 这个能力自动结算了吗 */
export const isAbilityAutomated = (keyword: string): boolean => ABILITY_EFFECTS.has(keyword);

// 珊瑚礁效果、共生借用别的能力（marine.ts 不 import 这个文件，免得绕圈）
setReefAbilityLookup((k) => ABILITY_EFFECTS.get(k));
setSymbiosisFilter((k) => k !== "SYMBIOSIS" && k !== "HELPFUL" && ABILITY_EFFECTS.has(k));
setSymbiosisRunner((state, seat, card, index, events) => {
    runAnimalAbility(state, seat, animalById(card)!, index, events);
});

/** 这只动物身上还要手动结算的能力（关键词，按牌上的顺序） */
export function manualAbilities(card: AnimalCard): string[] {
    return (card.abilities ?? []).map((a) => a.keyword).filter((k) => !isAbilityAutomated(k));
}
export const manualAbilitiesById = (id: string): string[] => manualAbilities(animalById(id)!);

/**
 * 打出一只动物以后结算它的能力：按牌上的顺序，自动的马上做（先记一条 ability 事件，日志里接着是它带来的变化）；
 * 还没自动化的攒起来，最后排一个手动结算，上面写着还剩哪几个
 */
/**
 * 做牌上第 index 个能力（M4-5 起一个一个做，顺序自己挑）。没有效果文件的返回 false（要手动结算）。
 * ownAppeal：这只动物已经加了多少吸引力（偷窃、毒液、缠绕、催眠挑对象时不算它）
 */
export function runAnimalAbility(state: GameState, seat: Seat, card: AnimalCard, index: number, events: GameEvent[], ownAppeal = 0): boolean {
    const a = card.abilities![index];
    const effect = ABILITY_EFFECTS.get(a.keyword);
    if (effect === undefined) return false;
    const value = a.value === undefined || a.value === "" ? undefined : a.value;
    events.push({ type: "ability", seat, card: card.id, keyword: a.keyword, ...(value !== undefined ? { value } : {}) });
    effect.play({ state, seat, card, keyword: a.keyword, value, events, ownAppeal });
    return true;
}

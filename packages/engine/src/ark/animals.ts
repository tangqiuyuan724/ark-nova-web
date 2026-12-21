// 动物行动（规则书第 11~13 页）。
//  - I 面：只从手牌打。强度 1~5 最多打 0、1、1、1、2 只
//  - II 面：手牌或声望范围内的展示区（多付格子号那么多钱）。最多 1、1、2、2、2 只；强度 ≥ 5 可以先 +1 声望；
//    能打要求"动物 II"的牌
//  - 每只：查条件 → 付钱（每个同大洲的伙伴动物园，牌上每个该大洲图标 -3 元；要先付得起）→ 住进饲养区 →
//    吸引力、保护点、声望
//  - 两只一只一只打：第一只全部做完，再选第二只（第二只可以不打）
// 牌上的能力（疾跑、狩猎……）：有效果文件的自动做（effects/abilities，M4 一步步加），还没有的排手动结算（manual.ts）。
import { BUILDINGS, isAquarium, type BuildingType } from "./buildings.js";
import { clone } from "./clone.js";
import { ANIMALS_I_COUNT, ANIMALS_II_COUNT, ANIMALS_II_REPUTATION_MIN, PARTNER_ZOO_DISCOUNT } from "./constants.js";
import { animalById, type AnimalCard, type ContinentTag, type SpecialEnclosureType, type Tag } from "./content/index.js";
import { reputationRange } from "./display.js";
import { neighbors, type HexId } from "./hex.js";
import { iconCount } from "./icons.js";
import { runAnimalAbility, shareTargets } from "./effects/abilities/index.js";
import { FLOCK } from "./effects/abilities/flockAnimal.js";
import { checkOrder, inOrder } from "./order.js";
import { finishAnimalsAction, iconsPlayed, playedIcons, runTriggerItem, triggerItems } from "./effects/sponsors/index.js";
import { queueManual } from "./manual.js";
import { gainAppeal, gainConservation, gainReputation } from "./resources.js";
import { beginMainAction, endMainAction, isUpgraded, strengthOf, validateMainAction } from "./turn.js";
import { reefItems, runReefEffect } from "./effects/abilities/marine.js";
import type { AnimalPlay, GameEvent, GameState, Housing, PlacedBuilding, PlayedAnimal, PlayerState, RuleError, Seat } from "./types.js";
import { adjacentTerrain, enclosureSize, touchesFeature, TOWER_APPEAL } from "./zoo.js";
import { instituteConnected } from "./mapAbilities.js";
import { conditionSkips, isLarge, isSmall, LARGE_ANIMAL_DISCOUNT, owns, SMALL_ANIMAL_DISCOUNT, wazaAllows } from "./effects/sponsors/rules.js";
import { hasKept, IGNORE_TILE_CONDITIONS, useKept } from "./marineBoard.js";
import { useVariant, variantNow, variantUsed } from "./variants.js";
import { marineOptions } from "./effects/abilities/marine.js";

const CONTINENTS: readonly ContinentTag[] = ["africa", "americas", "asia", "australia", "europe"];

/** 卡面上特殊饲养区的名字 → 建筑种类 */
export const SPECIAL_HOUSING: Partial<Record<SpecialEnclosureType, Housing & BuildingType>> = {
    "Petting Zoo": "pettingZoo",
    "Reptile House": "reptileHouse",
    "Large Bird Aviary": "largeBirdAviary",
};

/** 卡面上的特殊饲养区能住哪几种建筑：水族馆（海洋世界）大、小两种都行，还有海底隧道 */
export function enclosureTypesFor(t: SpecialEnclosureType): BuildingType[] {
    // 海底隧道（279，M7-3）也能住海洋动物（最多 2 个标记，不拆到别处）
    if (t === "Aquarium") return ["smallAquarium", "largeAquarium", "unique279"];
    const b = SPECIAL_HOUSING[t];
    return b === undefined ? [] : [b];
}

/** 特殊饲养区能放几个玩家标记：和建筑的格数一样（萌宠园 3、爬行馆 5、鸟禽馆 5、小水族馆 2、大水族馆 5） */
export const specialCapacity = (housing: Housing) => (housing === "standard" ? 0 : BUILDINGS[housing].size);

/** 另一种水族馆 */
const otherAquarium = (t: BuildingType): Housing => (t === "smallAquarium" ? "largeAquarium" : "smallAquarium");

/**
 * 海洋动物住进水族馆（M7-1）：先放这个水族馆，放不下的挪到另一个水族馆（两个都造了才行）。
 * here：放这个的几个；there：放另一个的几个。这个一个空位都没有、或者两个加起来也放不下是 null
 */
export function aquariumFit(p: PlayerState, card: AnimalCard, type: BuildingType): { here: number; there: number } | null {
    const tokens = specialTokens(card, type);
    if (tokens === null) return null;
    const freeHere = specialCapacity(type as Housing) - tokensUsed(p, type as Housing);
    if (tokens <= freeHere) return { here: tokens, there: 0 };
    const other = otherAquarium(type);
    if (freeHere <= 0 || !p.buildings.some((b) => b.type === other)) return null;
    const freeThere = specialCapacity(other) - tokensUsed(p, other);
    return freeHere + freeThere >= tokens ? { here: freeHere, there: tokens - freeHere } : null;
}

export function animalsCount(upgraded: boolean, strength: number): number {
    const i = Math.min(strength, 5) - 1;
    return (upgraded ? ANIMALS_II_COUNT : ANIMALS_I_COUNT)[i];
}

// ---------- 动物行动 ----------

export function validateAnimals(state: GameState, seat: Seat, x: number, play: AnimalPlay | undefined, reputation?: boolean): RuleError | null {
    const err = validateMainAction(state, seat, x, "animals");
    if (err !== null) return err;
    const upgraded = isUpgraded(state, seat, "animals");
    const strength = strengthOf(state, seat, "animals", x);
    if (animalsCount(upgraded, strength) === 0) return "nothing-to-do";
    if (reputation === true && !(upgraded && strength >= ANIMALS_II_REPUTATION_MIN)) return "wrong-choice";
    if (play === undefined) return null; // 先开始，动物排成决定再挑（12-18 02:08）
    // 在拷贝上先把声望加上（声望范围会变大），再查第一只。动物 II 强度 ≥ 5 的 +1 声望总是拿（12-18 00:49：不用选）
    const copy = clone(state);
    beginMainAction(copy, seat, "animals", x, []);
    copy.actionAnimals = [];
    if (upgraded && strength >= ANIMALS_II_REPUTATION_MIN) gainReputation(copy, seat, 1, "动物 II", []);
    return validateAnimalPlay(copy, seat, play, upgraded);
}

export function applyAnimals(state: GameState, seat: Seat, x: number, play: AnimalPlay | undefined, reputation?: boolean): GameEvent[] {
    const events: GameEvent[] = [];
    const upgraded = isUpgraded(state, seat, "animals");
    const strength = beginMainAction(state, seat, "animals", x, events);
    // 动物 II 强度 ≥ 5：+1 声望总是拿（12-18 00:49；指令里的 reputation 留着兼容，写不写都一样）
    if (upgraded && strength >= ANIMALS_II_REPUTATION_MIN) gainReputation(state, seat, 1, "动物 II 强度 5", events);
    state.actionAnimals = []; // 记这次动物行动打了哪几只（世界动物园协会小型动物计划，M5-3）
    if (play !== undefined) playAnimal(state, seat, play, events);
    // 动物减条件（变体 1）：用了少一个条件，这次就只能打这 1 只
    const remaining = variantUsed(state, IGNORE_USED) ? 0 : animalsCount(upgraded, strength) - (play !== undefined ? 1 : 0);
    if (remaining > 0) state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "playAnimal", remaining });
    else afterAnimalsAction(state, seat);
    endMainAction(state, seat, "animals");
    return events;
}

// ---------- 打一只动物 ----------

/** 打这只动物要付多少钱：牌价 − 伙伴动物园折扣（不低于 0）+ 从展示区打的格子号 */
export function animalCost(p: PlayerState, card: AnimalCard, from: "hand" | number): number {
    // 每个伙伴动物园都算（重复协能拿重复的，M7-5-3：同一大洲有 2 个就便宜 2 次）
    const discount = card.tags.filter((t) => (CONTINENTS as readonly Tag[]).includes(t)).reduce((n, t) => n + p.partnerZoos.filter((c) => c === t).length, 0);
    // 小型 / 大型动物专家（229 / 230）再便宜 3 / 4 元（M5-3）
    const expert = (owns(p, "229") && isSmall(card) ? SMALL_ANIMAL_DISCOUNT : 0) + (owns(p, "230") && isLarge(card) ? LARGE_ANIMAL_DISCOUNT : 0);
    const base = Math.max(0, card.price - PARTNER_ZOO_DISCOUNT * discount - expert);
    return base + (from === "hand" ? 0 : from + 1);
}

/**
 * 打出条件（牌左边）：同一个图标写几次就要几个。
 * 世界动物园协会大型动物计划（263）：大型动物可以少 1 个条件（M5-3）；世界动物园协会特别任务（227）标了以后另一种不能打；
 * 研究院（地图 6）连上以后再少 1 个（M5-7；岩石、水域写在饲养区要求里，不是条件，本来就不能少）
 */
export function meetsConditions(state: GameState, seat: Seat, card: AnimalCard, animalsUpgraded: boolean): boolean {
    const p = state.players[seat];
    if (!wazaAllows(p, card)) return false;
    // "忽略 3 个条件"板块（海洋世界，M7-4）留着就能用；动物减条件（变体 1，M7-5-2）：只打这 1 只就少 1 个
    const tile = hasKept(p, "ignore3") ? IGNORE_TILE_CONDITIONS : 0;
    const ignore = variantIgnoreReady(state, seat) ? 1 : 0;
    return missingConditions(p, card, animalsUpgraded) <= conditionSkips(p, card) + (instituteConnected(p) ? 1 : 0) + (p.camouflage ?? 0) + tile + ignore;
}

// ---------- 变体动物卡（M7-5-2） ----------

/** 动物减条件用掉了（这次就只能打 1 只） */
export const IGNORE_USED = "ignore";
/** 动物 -2C：I 面第一只便宜几元；II 面每只多付几元 +1 吸引力 */
export const DISCOUNT_ANIMALS = 2;
export const BOOST_ANIMAL_COST = 2;
/** 动物狩猎：手里没有动物牌，狩猎几张（I / II） */
export const HUNTER_ANIMALS = { I: 4, II: 6 } as const;

/** 动物减条件（变体 1）现在能用吗：这次的第一只、强度够打 2 只（I 面强度 5，II 面强度 3 起） */
export function variantIgnoreReady(state: GameState, seat: Seat): boolean {
    const v = state.variantAction;
    if (variantNow(state, seat, "animals") !== 1 || v === undefined || variantUsed(state, IGNORE_USED)) return false;
    return state.actionAnimals !== undefined && state.actionAnimals.length === 0 && animalsCount(v.upgraded, v.strength) >= 2;
}

/** 这一只实际付多少：牌价（animalCost），动物 -2C I 面的第一只少 2 元（不低于 0）；-2C II 面多付的另算 */
export function animalPlayCost(state: GameState, seat: Seat, card: AnimalCard, from: "hand" | number): number {
    const cost = animalCost(state.players[seat], card, from);
    const v = state.variantAction;
    const first = state.actionAnimals !== undefined && state.actionAnimals.length === 0; // 动物行动里的第一只（行动外打的不算）
    return variantNow(state, seat, "animals") === 3 && v !== undefined && !v.upgraded && first ? Math.max(0, cost - DISCOUNT_ANIMALS) : cost;
}

/** 动物 -2C II 面每只最多用一次 2 元换 1 吸引力（记在 variantAction.used 里，finishAnimalsAction 清掉 actionAnimals 后依然能用） */
export const BOOST_PLAYED = "boostPlayed";
export const BOOST_USED = "boost";

/** 动物 -2C II 面能多付 2 元 +1 吸引力吗 */
export const canBoostAnimal = (state: GameState, seat: Seat): boolean => variantNow(state, seat, "animals") === 3 && state.variantAction?.upgraded === true;

/** 这次动物 -2C II 行动里已打出、且还没用过"2 元换 1 吸引力"的动物数量 */
export function boostablePlayedCount(state: GameState, seat: Seat): number {
    if (!canBoostAnimal(state, seat)) return 0;
    const used = state.variantAction?.used ?? [];
    const played = used.filter((k) => k === BOOST_PLAYED).length;
    const boosted = used.filter((k) => k === BOOST_USED).length;
    return Math.max(0, played - boosted);
}

/** 对刚打出的那只动物立即使用 2 元换 1 吸引力（动物 -2C II） */
export function validateBoostAnimal(state: GameState, seat: Seat): RuleError | null {
    if (state.phase !== "actions") return "wrong-phase";
    if (state.turn !== seat) return "not-your-turn";
    if (!canBoostAnimal(state, seat)) return "wrong-choice";
    if (boostablePlayedCount(state, seat) <= 0) return "wrong-choice";
    if (state.players[seat].money < BOOST_ANIMAL_COST) return "not-enough-money";
    return null;
}

export function applyBoostAnimal(state: GameState, seat: Seat): GameEvent[] {
    const events: GameEvent[] = [];
    state.players[seat].money -= BOOST_ANIMAL_COST;
    useVariant(state, BOOST_USED);
    gainAppeal(state, seat, 1, "动物 -2C II", events);
    return events;
}

/**
 * 动物行动做完（打够了，或者不打了）：世界动物园协会小型动物计划（228）的再打一只；
 * 变体（M7-5-2）：动物狩猎排"手里没动物就狩猎"，动物标记排"标示"
 */
export function afterAnimalsAction(state: GameState, seat: Seat) {
    const v = variantNow(state, seat, "animals");
    const up = state.variantAction?.upgraded === true;
    if (v === 2) {
        state.pending.push({ id: `d${state.decisionSeq++}`, seat, card: `V:animals_2`, keyword: "HUNTER", value: up ? HUNTER_ANIMALS.II : HUNTER_ANIMALS.I, kind: "marine", options: ["hunt"], after: true });
    } else if (v === 4) {
        const options = marineOptions(state, seat, "MARK");
        if (options.length > 0) state.pending.push({ id: `d${state.decisionSeq++}`, seat, card: `V:animals_4`, keyword: "MARK", value: 1, kind: "marine", options, remaining: 1, after: true });
    }
    finishAnimalsAction(state, seat);
}

/** 这只动物要不要靠"忽略 3 个条件"板块才能打（别的少条件的办法都用上还差） */
export function needsIgnoreTile(state: GameState, seat: Seat, card: AnimalCard, animalsUpgraded: boolean): boolean {
    const p = state.players[seat];
    const free = conditionSkips(p, card) + (instituteConnected(p) ? 1 : 0) + (variantIgnoreReady(state, seat) ? 1 : 0) + (p.camouflage ?? 0);
    return missingConditions(p, card, animalsUpgraded) > free;
}

/** "reputation_3" 条件要几点声望 */
export const REEF_REPUTATION_NEED = 3;

/** 少了几个条件（伪装要不要用掉看这个） */
function missingConditions(p: PlayerState, card: AnimalCard, animalsUpgraded: boolean): number {
    const need = new Map<string, number>();
    for (const r of card.requirements ?? []) need.set(r, (need.get(r) ?? 0) + 1);
    let missing = 0;
    for (const [req, n] of need) {
        if (req === "animalsII") {
            if (!animalsUpgraded) missing += 1;
        } else if (req === "reputation_3") {
            // 声望至少 3（海洋世界的罗盘水母 550，M7-2）
            if (p.reputation < REEF_REPUTATION_NEED) missing += 1;
        } else if (req === "Partner Zoo") {
            // 要有这只动物所在大洲的伙伴动物园
            const continents = card.tags.filter((t): t is ContinentTag => (CONTINENTS as readonly Tag[]).includes(t));
            if (continents.length === 0 || !continents.every((c) => p.partnerZoos.includes(c))) missing += 1;
        } else if (req === "university") {
            // 要有大学（海洋世界的北绒毛蛛猴 558 等）：写几次就要几所，新大学也算
            missing += Math.max(0, n - p.universities.length);
        } else {
            missing += Math.max(0, n - iconCount(p, req as Tag));
        }
    }
    return missing;
}

export function validateAnimalPlay(state: GameState, seat: Seat, play: AnimalPlay, animalsUpgraded: boolean): RuleError | null {
    const p = state.players[seat];
    const card = animalById(play.card);
    if (card === undefined) return "not-an-animal";
    if (play.from === "hand") {
        if (!p.hand.includes(play.card)) return "not-in-hand";
    } else {
        if (!animalsUpgraded) return "not-upgraded";
        if (!Number.isInteger(play.from) || play.from < 0 || play.from >= reputationRange(state, seat)) return "out-of-range";
        if (state.board.display[play.from] !== play.card) return "empty-slot";
    }
    if (!meetsConditions(state, seat, card, animalsUpgraded)) return "condition-not-met";
    // "忽略 3 个条件"板块：要靠它才能打的，指令里要写用它；用不着的不能用（12-18 20:26）
    if (needsIgnoreTile(state, seat, card, animalsUpgraded) !== (play.useTile === true)) return play.useTile === true ? "wrong-choice" : "condition-not-met";
    if (play.boost === true && !canBoostAnimal(state, seat)) return "wrong-choice";
    if (p.money < animalPlayCost(state, seat, card, play.from) + (play.boost === true ? BOOST_ANIMAL_COST : 0)) return "not-enough-money";
    const items = animalPlayItems(state, seat, card, play.share === undefined ? play.at : undefined);
    if (checkOrder(play.order, items) !== null) return "wrong-choice";
    if (play.first !== undefined && (play.order !== undefined || !items.includes(play.first))) return "wrong-choice";
    // 住哪二选一：和哪只食草动物住一起（群集动物，M4-3-1），或者哪个饲养区
    if (play.share !== undefined) {
        if (play.at !== undefined) return "wrong-enclosure";
        return shareTargets(p, card).includes(play.share) ? null : "cannot-share";
    }
    if (play.at === undefined) return "wrong-enclosure";
    return validateHousing(p, card, play.at);
}

/** 这只动物能不能住进 at 所在的那个建筑 */
export function validateHousing(p: PlayerState, card: AnimalCard, at: HexId): RuleError | null {
    const building = buildingAt(p, at);
    if (building === undefined) return "wrong-enclosure";
    const info = BUILDINGS[building.type];
    if (info.standard) {
        if (card.canBeInStandardEnclosure === false) return "wrong-enclosure";
        if (building.occupied) return "enclosure-occupied";
        if (enclosureSize(p, building) < card.size) return "enclosure-too-small";
    } else if (isAquarium(building.type)) {
        // 水族馆（M7-1）：放不下可以拆一部分到另一个水族馆；要挨着岩石的，两个都要挨着
        if (specialTokens(card, building.type) === null) return "wrong-enclosure";
        const fit = aquariumFit(p, card, building.type);
        if (fit === null) return "enclosure-full";
        if (fit.there > 0) {
            const other = p.buildings.find((b) => b.type === otherAquarium(building.type))!;
            const err = checkRockWater(p, other, card);
            if (err !== null) return err;
        }
    } else {
        const tokens = specialTokens(card, building.type);
        if (tokens === null) return "wrong-enclosure";
        if (tokensUsed(p, building.type as Housing) + tokens > specialCapacity(building.type as Housing)) return "enclosure-full";
    }
    return checkRockWater(p, building, card);
}

/** 饲养区旁边要有几格岩石、水（特殊饲养区一样要）。只数地图上的岩石、水格；建筑图上画的不算（官方 FAQ） */
export function checkRockWater(p: PlayerState, building: PlacedBuilding, card: AnimalCard): RuleError | null {
    if (owns(p, "219")) return null; // 综合研究员：忽略水域、岩石的要求（M5-3）
    const { rock, water } = adjacentTerrain(p, building.hexes);
    if (rock < (card.rock ?? 0)) return "needs-rock";
    if (water < (card.water ?? 0)) return "needs-water";
    return null;
}

/** 这只动物住进这种特殊饲养区要占几个标记；不能住就是 null */
export function specialTokens(card: AnimalCard, type: BuildingType): number | null {
    const e = (card.specialEnclosures ?? []).find((s) => enclosureTypesFor(s.type).includes(type));
    return e === undefined ? null : e.size;
}

/** 这个特殊饲养区里已经放了几个标记（拆到这里的海洋动物也算，M7-1） */
export const tokensUsed = (p: PlayerState, housing: Housing) =>
    p.animals.reduce((s, a) => s + (a.housing === housing ? a.tokens : 0) + (a.split?.housing === housing ? a.split.tokens : 0), 0);

export const buildingAt = (p: PlayerState, at: HexId) => p.buildings.find((b) => b.hexes.includes(at));

/** 打出一只动物（已经查过能打）：付钱、住进去、吸引力、保护点、声望 */
export function playAnimal(state: GameState, seat: Seat, play: AnimalPlay, events: GameEvent[]) {
    const p = state.players[seat];
    const card = animalById(play.card)!;
    // 要结算的几样在放进动物园之前算（和查指令时一样；探险家要看图标是不是第一次有，M5-3）
    const items = animalPlayItems(state, seat, card, play.share === undefined ? play.at : undefined);
    const cost = animalPlayCost(state, seat, card, play.from) + (play.boost === true ? BOOST_ANIMAL_COST : 0);
    p.money -= cost;
    // 少条件的先后（12-18 20:26 你定的）：不要钱的（赞助商、研究院）→ 动物减条件（变体 1，用了这次就只能打这 1 只）→ 伪装 →
    // "忽略 3 个条件"板块（玩家在指令里说用才用）
    let short = missingConditions(p, card, isUpgraded(state, seat, "animals")) - conditionSkips(p, card) - (instituteConnected(p) ? 1 : 0);
    if (short > 0 && variantIgnoreReady(state, seat)) {
        useVariant(state, IGNORE_USED);
        short--;
    }
    if (short > 0 && (p.camouflage ?? 0) > 0) {
        const used = Math.min(short, p.camouflage!);
        p.camouflage! -= used;
        short -= used;
        if (p.camouflage === 0) delete p.camouflage;
    }
    if (play.useTile === true) useKept(p, "ignore3", events);
    // 动物标记 II（变体 4）：从展示区打带自己标记的牌 +1 声望（标示的 2 元照常在后面结算）
    const markedByMe = play.from !== "hand" && (state.board.marks ?? []).some((m) => m.card === play.card && m.seat === seat);
    if (play.from === "hand") p.hand.splice(p.hand.indexOf(play.card), 1);
    else state.board.display[play.from] = null; // 回合结束才补

    if (play.share !== undefined) {
        // 群集动物和那只食草动物住一起：不翻饲养区，只记"没翻"（M4-3）
        p.animals.push({ card: play.card, housing: "standard", tokens: 0, shared: true });
        events.push({ type: "animalPlayed", seat, card: play.card, from: play.from, cost, housing: "standard", sharedWith: play.share });
    } else {
        const building = buildingAt(p, play.at!)!;
        let housing: Housing = "standard";
        let tokens = 0;
        let split: PlayedAnimal["split"];
        if (BUILDINGS[building.type].standard) {
            building.occupied = true;
            // 观测塔（地图 1，M5-6）的 +2 吸引力是先后那一排里的一样（"tower"，12-18 12:15），下面一起结算
        } else if (isAquarium(building.type)) {
            // 水族馆（M7-1）：放不下的拆到另一个水族馆
            housing = building.type as Housing;
            const fit = aquariumFit(p, card, building.type)!;
            tokens = fit.here;
            if (fit.there > 0) split = { housing: otherAquarium(building.type), tokens: fit.there };
        } else {
            housing = building.type as Housing;
            tokens = specialTokens(card, building.type)!;
        }
        p.animals.push({ card: play.card, housing, tokens, ...(split ? { split } : {}) });
        events.push({ type: "animalPlayed", seat, card: play.card, from: play.from, cost, housing, at: play.at });
    }
    state.actionAnimals?.push(play.card); // 记在付完钱以后（动物 -2C 只算第一只，变体 1 只看第一只）
    if (canBoostAnimal(state, seat)) useVariant(state, BOOST_PLAYED);
    if (play.boost === true) {
        useVariant(state, BOOST_USED);
        gainAppeal(state, seat, 1, "动物 -2C II", events);
    }
    if (markedByMe && variantNow(state, seat, "animals") === 4 && state.variantAction?.upgraded) gainReputation(state, seat, 1, "动物标记 II", events);
    // 牌上的图标打出了：别人的赞助商牌马上触发（M5-1）；自己的放进下面的先后里（M5-2）
    iconsPlayed(state, seat, playedIcons(play.card), events, true);

    // 吸引力、保护点、声望、牌上的能力：按自己挑的顺序（12-17 22:46），默认先收入后能力。
    // 自动的能力马上做，还没自动化的排一个手动结算（写着剩哪几个）
    if (play.first !== undefined) {
        // 一样一样点（12-18 00:53）：先做点的这一样，剩下的排成决定
        const ownAppeal = runAnimalItems(state, seat, card, [play.first], 0, events);
        continueAnimalEffects(state, seat, card, items.filter((i) => i !== play.first), ownAppeal, events);
    } else runAnimalItems(state, seat, card, inOrder(play.order, items), 0, events);
}

/** 按顺序结算这几样；返回这只动物加到现在的吸引力。自动的能力马上做，还没自动化的排一个手动结算 */
export function runAnimalItems(state: GameState, seat: Seat, card: AnimalCard, items: readonly string[], ownAppeal: number, events: GameEvent[]): number {
    const why = `动物 ${card.id}`;
    const manual: number[] = [];
    for (const item of items) {
        if (item.startsWith("sponsor:")) runTriggerItem(state, seat, item.slice("sponsor:".length), card.id, events);
        else if (item === "appeal") {
            gainAppeal(state, seat, card.appeal!, why, events);
            ownAppeal += card.appeal!;
        } else if (item === "conservation") gainConservation(state, seat, card.conservationPoint!, why, events);
        else if (item === "tower") gainAppeal(state, seat, TOWER_APPEAL, "观测塔", events);
        else if (item === "reputation") gainReputation(state, seat, card.reputation!, why, events);
        else if (item.startsWith("reef:")) runReefEffect(state, seat, item.slice("reef:".length), events);
        else {
            const i = Number(item.slice("ability:".length));
            if (!runAnimalAbility(state, seat, card, i, events, ownAppeal)) manual.push(i);
        }
    }
    if (manual.length > 0) queueManual(state, seat, card.id, manual.sort((a, b) => a - b).map((i) => card.abilities![i].keyword));
    return ownAppeal;
}

/** 还剩的几样：只剩一样直接结算，好几样排成决定等玩家点（12-18 00:53） */
export function continueAnimalEffects(state: GameState, seat: Seat, card: AnimalCard, rest: string[], ownAppeal: number, events: GameEvent[]) {
    if (rest.length === 1) runAnimalItems(state, seat, card, rest, ownAppeal, events);
    else if (rest.length > 1) state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "animalEffects", card: card.id, items: rest, ownAppeal });
}

/** 打这只动物时要结算的几样（按默认顺序）：牌上的、自己的赞助商牌被它的图标触发的（M5-2） */
export function animalPlayItems(state: GameState, seat: Seat, card: AnimalCard, at?: HexId): string[] {
    return [
        ...animalEffectItems(card),
        ...(at !== undefined && towerFlip(state.players[seat], at) ? ["tower"] : []),
        // 珊瑚礁住客（海洋世界，M7-2）：动物园里每只珊瑚礁住客、连同它自己的珊瑚礁效果
        ...reefItems(state, seat, card),
        ...triggerItems(state, seat, card.id),
    ];
}

/**
 * 住进 at 所在的饲养区会不会拿观测塔的 +2 吸引力（地图 1，M5-6）：挨着塔的标准饲养区翻到有动物那面；
 * 放归后再住进去还能拿。在先后那一排里是一样（"tower"，12-18 12:15）
 */
export function towerFlip(p: PlayerState, at: HexId): boolean {
    const building = buildingAt(p, at);
    return building !== undefined && BUILDINGS[building.type].standard === true && !building.occupied && touchesFeature(p, building.hexes, "tower");
}

/** 打这只动物时要结算的几样（按默认顺序）：有的收入、牌上每个能力 */
export function animalEffectItems(card: AnimalCard): string[] {
    const items: string[] = [];
    if ((card.appeal ?? 0) > 0) items.push("appeal");
    if ((card.conservationPoint ?? 0) > 0) items.push("conservation");
    if ((card.reputation ?? 0) > 0) items.push("reputation");
    // 群集动物打出时没事做（住哪儿在选住处时定），不算一样（12-18 00:53）；
    // 珊瑚礁住客的珊瑚礁效果在 E 神数据里同时写进了 abilities，这里跳过，由 reefItems 结算一次（共生仍读 abilities）
    const reefKw = card.reefDwellerEffect?.[0]?.keyword;
    (card.abilities ?? []).forEach((a, i) => {
        if (a.keyword !== FLOCK && a.keyword !== reefKw) items.push(`ability:${i}`);
    });
    return items;
}

// ---------- 造爬行馆、鸟禽馆时把动物搬进去（规则书第 12 页 + 官方勘误） ----------

/** 能不能把这只动物搬进刚造好的这个特殊饲养区 */
export function validateMoveIn(p: PlayerState, cardId: string, building: PlacedBuilding): RuleError | null {
    const a = p.animals.find((x) => x.card === cardId);
    if (a === undefined || !canMoveFrom(p, a.housing, building.type)) return "cannot-move-animal";
    const card = animalById(cardId)!;
    const tokens = specialTokens(card, building.type);
    if (tokens === null) return "cannot-move-animal";
    if (tokensUsed(p, building.type as Housing) + tokens > specialCapacity(building.type as Housing)) return "enclosure-full";
    return checkRockWater(p, building, card);
}

/** 造好以后能把动物搬进去的特殊饲养区（规则书第 12 页）；水族馆（海洋世界规则书，M7-1） */
export const MOVE_IN_BUILDINGS: readonly BuildingType[] = ["reptileHouse", "largeBirdAviary", "smallAquarium", "largeAquarium"];

/**
 * 从哪儿能搬进刚造好的这个：
 *  - 一般是标准饲养区；
 *  - 水族馆：只有造第一个水族馆时能搬（另一个已经造了就不能搬），爬行馆里的海龟也能搬过来；
 *  - 爬行馆：水族馆里能住爬行馆的（海龟）也能搬过来
 */
function canMoveFrom(p: PlayerState, from: Housing, to: BuildingType): boolean {
    if (isAquarium(to)) {
        if (p.buildings.some((b) => b.type === otherAquarium(to))) return false;
        return from === "standard" || from === "reptileHouse";
    }
    if (to === "reptileHouse") return from === "standard" || from === "smallAquarium" || from === "largeAquarium";
    return from === "standard";
}

/** 能搬进这个特殊饲养区的动物（一只一只看，不管别的搬不搬） */
export function movableInto(p: PlayerState, building: PlacedBuilding): string[] {
    return p.animals.filter((a) => a.housing !== building.type && validateMoveIn(p, a.card, building) === null).map((a) => a.card);
}

/** 这几只一起搬进去行不行（按顺序一只只搬，后面的要算上前面占掉的标记） */
export function validateMoveInAll(state: GameState, seat: Seat, cards: readonly string[], building: PlacedBuilding, from?: readonly (HexId | null)[]): RuleError | null {
    if (new Set(cards).size !== cards.length) return "duplicate-card";
    if (from !== undefined && from.length !== cards.length) return "wrong-choice";
    if (cards.length === 0) return null;
    const copy = clone(state);
    const p = copy.players[seat];
    const b = p.buildings.find((x) => x.type === building.type && x.hexes.join() === building.hexes.join())!;
    for (const [i, card] of cards.entries()) {
        const err = validateMoveIn(p, card, b);
        if (err !== null) return err;
        // 挑了从哪个饲养区搬：要是这时候能翻的那几个之一；和别的动物住一起的（没翻过饲养区）不能挑
        const at = from?.[i] ?? undefined;
        if (at !== undefined) {
            const a = p.animals.find((x) => x.card === card)!;
            if (a.shared || !flipChoices(p, animalById(card)!).some((x) => x.hexes.includes(at))) return "wrong-enclosure";
        }
        moveAnimalIn(copy, seat, card, b, [], at);
    }
    return null;
}

/**
 * 搬好几只进去时，按顺序一只只搬：第一只"能翻的饲养区不止一个、还没挑"的是哪只、能挑哪几个（每个给一格认）；都挑好了是 null（12-18 10:50）
 */
export function moveInPendingChoice(state: GameState, seat: Seat, building: PlacedBuilding, cards: readonly string[], from?: readonly (HexId | null)[]): { card: string; hexes: HexId[] } | null {
    const copy = clone(state);
    const p = copy.players[seat];
    const b = p.buildings.find((x) => x.type === building.type && x.hexes.join() === building.hexes.join())!;
    for (const [i, card] of cards.entries()) {
        const at = from?.[i] ?? undefined;
        if (at === undefined) {
            const choices = moveOutChoices(p, card);
            if (choices.length > 1) return { card, hexes: choices.map((x) => x.hexes[0]) };
        }
        moveAnimalIn(copy, seat, card, b, [], at);
    }
    return null;
}

/** 这只动物搬走时能挑的标准饲养区（不止一个才要玩家挑；和别的动物住一起的不翻，没得挑） */
export function moveOutChoices(p: PlayerState, cardId: string): PlacedBuilding[] {
    const a = p.animals.find((x) => x.card === cardId);
    if (a === undefined || a.shared || a.housing !== "standard") return [];
    return flipChoices(p, animalById(cardId)!);
}

/**
 * 搬进去：住处改掉，再翻一个标准饲养区回空的那面——
 * 满足这只动物全部要求（大小、岩石、水）的有动物的标准饲养区里最小的一个；没有就翻满足大小的最小一个；还没有就不翻（官方勘误）
 */
export function moveAnimalIn(state: GameState, seat: Seat, cardId: string, building: PlacedBuilding, events: GameEvent[], from?: HexId) {
    const p = state.players[seat];
    const a = p.animals.find((x) => x.card === cardId)!;
    const card = animalById(cardId)!;
    const fromStandard = a.housing === "standard";
    a.housing = building.type as Housing;
    a.tokens = specialTokens(card, building.type)!;
    delete a.split;
    // 和别的动物住一起的没翻过饲养区，也不翻回去；从特殊饲养区（爬行馆、水族馆）搬过来的不翻
    const flipped = a.shared || !fromStandard ? null : flipEnclosureFor(p, card, from);
    delete a.shared;
    events.push({ type: "animalMoved", seat, card: cardId, housing: a.housing, flipped });
}

/**
 * 一只住标准饲养区的动物离开（搬进特殊饲养区、放归野外）：翻一个标准饲养区回空的那面——
 * 满足它全部要求（大小、岩石、水）的有动物的标准饲养区里最小的一个；没有就翻满足大小的最小一个；还没有就不翻（官方勘误）。
 * 返回翻的那个的格子
 */
export function flipEnclosureFor(p: PlayerState, card: AnimalCard, at?: HexId): HexId[] | null {
    const choices = flipChoices(p, card);
    const flip = at !== undefined ? choices.find((b) => b.hexes.includes(at)) : choices[0];
    if (flip === undefined) return null;
    flip.occupied = false;
    return [...flip.hexes];
}

/**
 * 这只动物离开时能翻回空的标准饲养区：有动物的、够大的里面，满足它岩石、水要求的；一个都不满足就是够大的那些（勘误）。
 * 再从里面只留最小的那一号（12-18 13:15）；一样小的有好几个，放归野外时玩家从这几个里挑（12-18 02:33）
 */
export function flipChoices(p: PlayerState, card: AnimalCard): PlacedBuilding[] {
    const occupied = p.buildings.filter((b) => BUILDINGS[b.type].standard && b.occupied && enclosureSize(p, b) >= card.size);
    const fit = occupied.filter((b) => checkRockWater(p, b, card) === null);
    const pool = fit.length > 0 ? fit : occupied;
    const smallest = Math.min(...pool.map((b) => enclosureSize(p, b)));
    return pool.filter((b) => enclosureSize(p, b) === smallest);
}

// ---------- 给随机电脑、合法走法用 ----------

/** 现在能打的每一只动物、每一个能住的饲养区 */
export function animalPlayOptions(state: GameState, seat: Seat, animalsUpgraded: boolean): AnimalPlay[] {
    const p = state.players[seat];
    const sources: { card: string; from: "hand" | number }[] = p.hand.filter((c) => animalById(c) !== undefined).map((card) => ({ card, from: "hand" as const }));
    if (animalsUpgraded) {
        const range = reputationRange(state, seat);
        state.board.display.slice(0, range).forEach((c, i) => {
            if (c !== null && animalById(c) !== undefined) sources.push({ card: c, from: i });
        });
    }
    const out: AnimalPlay[] = [];
    for (const src of sources) {
        // 要靠"忽略 3 个条件"板块才能打的，带上 useTile
        const tile = needsIgnoreTile(state, seat, animalById(src.card)!, animalsUpgraded) ? { useTile: true } : {};
        for (const b of p.buildings) {
            const play = { ...src, at: b.hexes[0], ...tile };
            if (validateAnimalPlay(state, seat, play, animalsUpgraded) === null) out.push(play);
        }
        // 群集动物：和每一只能住一起的食草动物
        for (const share of shareTargets(p, animalById(src.card)!)) {
            const play = { ...src, share, ...tile };
            if (validateAnimalPlay(state, seat, play, animalsUpgraded) === null) out.push(play);
        }
    }
    return out;
}

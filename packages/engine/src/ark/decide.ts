// 待决定。按 id 认；同一个人的几个决定可以自己挑先后。
// 现在有：从声望范围内的展示区拿 1 张、卡牌 II 继续抽、弃手牌。
import { dealStartingHands, setMap } from "./setup.js";
import { applyDraftPick, startDraft, validateDraftPick } from "./draft.js";
import { variantUsed } from "./variants.js";
import { applyCardsChoice, validateCardsChoice } from "./cardsAction.js";
import { applySponsorExtra, sponsorExtraOptions, sponsorLevelNow, validateSponsorExtra } from "./sponsorVariants.js";
import { afterAnimalsAction, continueAnimalEffects, IGNORE_USED, moveAnimalIn, playAnimal, runAnimalItems, validateAnimalPlay, validateMoveInAll } from "./animals.js";
import { isSmall, wazaReveal } from "./effects/sponsors/index.js";
import { takeMapBonus } from "./bonuses.js";
import { DISPLAY_SIZE } from "./constants.js";
import { animalById } from "./content/index.js";
import { afterBuilding } from "./build.js";
import { applyMoreAssociation, checkPartnerZoo, checkUniversity, gainPartnerZoo, gainUniversity, validateMoreAssociation } from "./association.js";
import { activateWorker } from "./bonuses.js";
import { continueBreak, runIncomeItem } from "./breakTrack.js";
import { continueFinalScoring } from "./endGame.js";
import { gainAppeal, gainMoney, gainReputation } from "./resources.js";
import { takeBonusTile } from "./tiles.js";
import { CONSERVATION_TILE_MONEY } from "./tracks.js";
import type { ContinentTag } from "./content/index.js";
import { continueProjectEffects, runProjectItems } from "./projects.js";
import { continueSponsorEffects, finishSponsors, playSponsor, runSponsorItems, validateSponsorPlay } from "./sponsors.js";
import { sponsorById } from "./content/index.js";
import { refillDisplay } from "./display.js";
import { sponsorLevel } from "./mapAbilities.js";
import { finishCard, isUpgraded, placeMultiplier } from "./turn.js";
export { placeMultiplier } from "./turn.js";
import { candidatePlacements, validatePlacement } from "./zoo.js";
import type { HexId } from "./hex.js";
import type { BuildingType } from "./buildings.js";
import { applyDrawBatch, discardFromHand, queueDiscard, validateDiscardCards, validateDrawBatch } from "./cardsAction.js";
import type { ActionType, Decision, DecisionChoice, GameEvent, GameState, RuleError, Seat, UniversityId } from "./types.js";
import { applyAbilityDecision, isAbilityDecision, PILFER_MONEY, validateAbilityDecision } from "./effects/abilities/index.js";
import { abilityWhy } from "./effects/abilities/types.js";
import { randomInt } from "./rng.js";

export function findDecision(state: GameState, seat: Seat, id: string): Decision | undefined {
    return state.pending.find((d) => d.id === id && d.seat === seat);
}

export { abilityPending, decisionWait, extraActionFor, isFollowUp, type DecisionWait } from "./waits.js";
import { abilityPending, decisionWait } from "./waits.js";

/** 展示区里在范围内、有牌的格子（0 起） */
export function takeableSlots(state: GameState, range: number, smallAnimal = false): number[] {
    return state.board.display.slice(0, range).flatMap((c, i) => {
        if (c === null) return [];
        if (smallAnimal) {
            const a = animalById(c);
            if (a === undefined || !isSmall(a)) return []; // 世界动物园协会小型动物计划：只能拿小型动物（M5-3）
        }
        return [i];
    });
}

export function validateDecide(state: GameState, seat: Seat, id: string, choice: DecisionChoice): RuleError | null {
    if (state.phase === "ended") return "game-over";
    const d = findDecision(state, seat, id);
    if (d === undefined) return "no-such-decision";
    if (decisionWait(state, d) !== null) return "decision-pending";
    if (isAbilityDecision(d)) return validateAbilityDecision(state, seat, d, choice);
    const p = state.players[seat];
    switch (d.kind) {
        case "conservation2":
            if (choice.kind !== "conservation2") return "wrong-choice";
            if (choice.upgrade !== undefined) {
                const c = p.actionSlots.find((a) => a.type === choice.upgrade);
                if (c === undefined) return "wrong-choice";
                return c.upgraded ? "already-upgraded" : null;
            }
            return p.workers.lying > 0 ? null : "wrong-choice";
        case "conservationTile":
            if (choice.kind !== "conservationTile") return "wrong-choice";
            if (choice.tile === null) return null;
            return Number.isInteger(choice.tile) && choice.tile >= 0 && choice.tile < state.board.bonusTiles[d.space].length ? null : "wrong-choice";
        case "reputationTile":
            if (choice.kind !== "reputationTile") return "wrong-choice";
            return !choice.take || state.board.reputationTile !== undefined ? null : "wrong-choice";
        case "placeMultiplier":
            if (choice.kind !== "placeMultiplier") return "wrong-choice";
            return p.actionSlots.some((a) => a.type === choice.card) ? null : "wrong-choice";
        case "takeUniversity":
            if (choice.kind !== "takeUniversity") return "wrong-choice";
            if (choice.university === null) return universityOptions(state, seat).length === 0 ? null : "wrong-choice";
            return checkUniversity(state, seat, choice.university);
        case "takePartnerZoo":
            if (choice.kind !== "takePartnerZoo") return "wrong-choice";
            if (choice.continent === null) return partnerZooOptions(state, seat).length === 0 ? null : "wrong-choice";
            return checkPartnerZoo(state, seat, choice.continent, isUpgraded(state, seat, "association"));
        case "sponsorForMoney": {
            if (choice.kind !== "sponsorForMoney") return "wrong-choice";
            if (choice.play === null) return null;
            if (choice.play.from !== "hand") return "wrong-choice";
            const card = sponsorById(choice.play.card);
            if (card === undefined) return "not-a-sponsor";
            if (p.money < sponsorLevel(p, card.id)) return "not-enough-money";
            return validateSponsorPlay(state, seat, choice.play, isUpgraded(state, seat, "sponsors"), Number.MAX_SAFE_INTEGER);
        }
        case "discardFinalScoring":
            if (choice.kind !== "discardFinalScoring") return "wrong-choice";
            return p.finalScoring.includes(choice.card) ? null : "not-in-hand";
        case "keepCards":
            return "wrong-choice"; // 开局选牌用 keepCards 指令
        case "draftPick":
            return validateDraftPick(d, choice);
        case "cardsChoice":
            if (choice.kind !== "cardsChoice") return "wrong-choice";
            return validateCardsChoice(state, d, choice.snap);
        case "sponsorExtra":
            if (choice.kind !== "sponsorExtra") return "wrong-choice";
            return choice.option === null ? null : validateSponsorExtra(state, seat, choice.option, "after", d.breakMoney);
        case "chooseMap":
            if (choice.kind !== "chooseMap") return "wrong-choice";
            return d.options.includes(choice.map) ? null : "not-in-options";
        case "takeFromDisplay": {
            if (choice.kind !== "takeFromDisplay") return "wrong-choice";
            const slots = takeableSlots(state, d.range, d.smallAnimal === true);
            if (choice.slot === null) return slots.length === 0 ? null : "wrong-choice";
            if (choice.slot < 0 || choice.slot >= d.range) return "out-of-range";
            if (state.board.display[choice.slot] === null) return "empty-slot";
            return slots.includes(choice.slot) ? null : "wrong-choice";
        }
        case "drawCards":
            if (choice.kind !== "drawCards") return "wrong-choice";
            return validateDrawBatch(state, choice, d.remaining, d.range);
        case "discardCards":
            if (choice.kind !== "discardCards") return "wrong-choice";
            return validateDiscardCards(state, seat, choice.cards, d.count);
        case "playAnimal":
            if (choice.kind !== "playAnimal") return "wrong-choice";
            if (choice.play === null) return null;
            if (d.waza) {
                // 世界动物园协会小型动物计划（M5-3）：只能从手牌打小型动物
                const a = animalById(choice.play.card);
                if (choice.play.from !== "hand" || a === undefined || !isSmall(a)) return "wrong-choice";
            }
            return validateAnimalPlay(state, seat, choice.play, isUpgraded(state, seat, "animals"));
        case "archaeologist":
            if (choice.kind !== "archaeologist") return "wrong-choice";
            return choice.bonus === null || d.options.includes(choice.bonus) ? null : "wrong-choice";
        case "wazaSize":
            if (choice.kind !== "wazaSize") return "wrong-choice";
            return choice.size === "small" || choice.size === "large" ? null : "wrong-choice";
        case "incomeEffects":
            if (choice.kind !== "incomeEffect") return "wrong-choice";
            return d.items.includes(choice.item) ? null : "wrong-choice";
        case "sponsorEffects":
            if (choice.kind !== "sponsorEffect") return "wrong-choice";
            return d.items.includes(choice.item) ? null : "wrong-choice";
        case "projectEffects":
            if (choice.kind !== "projectEffect") return "wrong-choice";
            return d.items.includes(choice.item) ? null : "wrong-choice";
        case "animalEffects":
            if (choice.kind !== "animalEffect") return "wrong-choice";
            return d.items.includes(choice.item) ? null : "wrong-choice";
        case "laterReputation":
            return choice.kind === "laterReputation" ? null : "wrong-choice";
        case "upgradeAction": {
            if (choice.kind !== "upgradeAction") return "wrong-choice";
            const c = state.players[seat].actionSlots.find((a) => a.type === choice.card);
            if (c === undefined) return "wrong-choice";
            return c.upgraded ? "already-upgraded" : null;
        }
        case "playSponsor":
            if (choice.kind !== "playSponsor") return "wrong-choice";
            // 变体那一样先做了以后的赞助商行动本身（12-19 00:16）：打牌或者推休息，二选一
            if (d.main) {
                if ((choice.play === null) !== (choice.breakMoney === true)) return "wrong-choice";
                if (choice.breakMoney === true) return null;
                return validateSponsorPlay(state, seat, choice.play!, d.main.upgraded, d.budget);
            }
            if (choice.breakMoney === true) return "wrong-choice";
            if (choice.play === null) return null;
            return validateSponsorPlay(state, seat, choice.play, isUpgraded(state, seat, "sponsors"), d.budget);
        case "manual":
            return choice.kind === "manualDone" ? null : "wrong-choice";
        case "moreAssociation":
            if (choice.kind !== "moreAssociation") return "wrong-choice";
            return validateMoreAssociation(state, seat, d, choice);
        case "moveIn": {
            if (choice.kind !== "moveIn") return "wrong-choice";
            const b = moveInBuilding(state, seat, d);
            if (b === undefined) return "wrong-building";
            return validateMoveInAll(state, seat, choice.cards, b, choice.from);
        }
        case "extraAction":
            // 要做就直接发行动指令；这里只回答"不做了"（M4-4）
            return choice.kind === "extraAction" ? null : "wrong-choice";
        case "pilfer":
            if (choice.kind !== "pilfer") return "wrong-choice";
            return pilferOptions(state, seat).includes(choice.give) ? null : "wrong-choice";
        case "freeEnclosure": {
            if (choice.kind !== "freeEnclosure") return "wrong-choice";
            if (choice.hexes === null) return freeEnclosureOptions(state, seat, d.size).length === 0 ? null : "wrong-choice";
            return validatePlacement(state.players[seat], enclosureOf(d.size), choice.hexes, isUpgraded(state, seat, "build"));
        }
    }
}

export function applyDecide(state: GameState, seat: Seat, id: string, choice: DecisionChoice): GameEvent[] {
    const d = findDecision(state, seat, id)!;
    const at = state.pending.indexOf(d);
    state.pending = state.pending.filter((x) => x !== d);
    const events: GameEvent[] = [];
    if (d.kind === "animalEffects" && choice.kind === "animalEffect") {
        // 结算点的这一样；它带出来的决定（育儿袋放哪几张……）和剩下的几样放回原来的位置，排在后面的决定前面（12-18 00:53）
        const before = state.pending.length;
        const card = animalById(d.card)!;
        const ownAppeal = runAnimalItems(state, seat, card, [choice.item], d.ownAppeal, events);
        continueAnimalEffects(state, seat, card, d.items.filter((i) => i !== choice.item), ownAppeal, events);
        state.pending.splice(at, 0, ...state.pending.splice(before));
        return afterDecide(state, events);
    }
    if (d.kind === "sponsorEffects" && choice.kind === "sponsorEffect") {
        // 结算点的这一样；它带出来的决定和剩下的几样放回原来的位置（和打动物一样）
        const before = state.pending.length;
        runSponsorItems(state, seat, d.card, [choice.item], events);
        continueSponsorEffects(state, seat, d.card, d.items.filter((i) => i !== choice.item), events);
        state.pending.splice(at, 0, ...state.pending.splice(before));
        return afterDecide(state, events);
    }
    if (d.kind === "projectEffects" && choice.kind === "projectEffect") {
        // 刚支持的保护项目（12-18 14:31）：拿点的这一样；它带出来的决定（地图左边的免费饲养区这些）和剩下的放回原来的位置
        const before = state.pending.length;
        runProjectItems(state, seat, d.card, d.slot, d.token, [choice.item], events);
        continueProjectEffects(state, seat, d.card, d.slot, d.token, d.items.filter((i) => i !== choice.item), events);
        state.pending.splice(at, 0, ...state.pending.splice(before));
        return afterDecide(state, events);
    }
    if (d.kind === "incomeEffects" && choice.kind === "incomeEffect") {
        // 结算点的这一样；剩一样直接做，还有好几样接着排（排在原来的位置）
        const before = state.pending.length;
        runIncomeItem(state, seat, choice.item, events);
        const rest = d.items.filter((i) => i !== choice.item);
        if (rest.length === 1) runIncomeItem(state, seat, rest[0], events);
        else if (rest.length > 1) state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "incomeEffects", items: rest });
        state.pending.splice(at, 0, ...state.pending.splice(before));
        return afterDecide(state, events);
    }
    if (isAbilityDecision(d)) {
        applyAbilityDecision(state, seat, d, choice, events);
        return afterDecide(state, events);
    }
    // 刨挖牌挖完：精选还是抽牌（12-18 20:32）
    if (d.kind === "cardsChoice" && choice.kind === "cardsChoice") {
        applyCardsChoice(state, seat, d, choice.snap, events);
        return afterDecide(state, events);
    }
    // 变体赞助商卡"行动之外"那一样，行动做完以后做（M7-5-3）
    if (d.kind === "sponsorExtra" && choice.kind === "sponsorExtra") {
        if (choice.option !== null) applySponsorExtra(state, seat, choice.option, events);
        return afterDecide(state, events);
    }
    // 轮抽变体行动卡（M7-5）
    if (d.kind === "draftPick" && choice.kind === "draftPick") {
        applyDraftPick(state, seat, d, choice.cards, events);
        return events;
    }
    // 开局选地图（12-18 11:39）：都选完了再发 8 张；开了变体卡的话先轮抽变体卡，抽完再留牌
    if (d.kind === "chooseMap" && choice.kind === "chooseMap") {
        setMap(state.players[seat], choice.map);
        events.push({ type: "mapChosen", seat, map: choice.map });
        if (!state.pending.some((x) => x.kind === "chooseMap")) {
            dealStartingHands(state);
            if (state.options.variantCards) startDraft(state);
        }
        return events;
    }
    if (choice.kind === "takeFromDisplay" && choice.slot !== null) {
        const card = state.board.display[choice.slot]!;
        state.board.display[choice.slot] = null; // 回合结束才补
        state.players[seat].hand.push(card);
        events.push({ type: "tookFromDisplay", seat, slot: choice.slot, card });
        // 休息里拿完马上补满，下一个人拿的时候展示区是满的（官方 FAQ）
        if (state.phase === "break") refillDisplay(state, events);
    }
    if (choice.kind === "drawCards" && d.kind === "drawCards") {
        applyDrawBatch(state, seat, choice, events);
        const remaining = d.remaining - choice.deck - choice.slots.length;
        // 还没抽完：换一个新编号的决定接着抽（旧的已经拿掉了）；抽完了：要弃的排上
        if (remaining > 0) state.pending.push({ ...d, id: `d${state.decisionSeq++}`, remaining });
        else queueDiscard(state, seat, d.thenDiscard);
        if (state.phase === "break") refillDisplay(state, events);
    }
    if (choice.kind === "discardCards") discardFromHand(state, seat, choice.cards, events);
    if (choice.kind === "playSponsor" && d.kind === "playSponsor" && d.main) {
        // 变体那一样先做了以后，赞助商行动本身（12-19 00:16）：play 为 null 就是推休息
        finishSponsors(state, seat, d.main.strength, d.main.upgraded, choice.play ?? undefined, choice.play === null, events);
    } else if (choice.kind === "playSponsor" && d.kind === "playSponsor" && choice.play !== null) {
        const level = sponsorLevelNow(state, seat, choice.play.card);
        playSponsor(state, seat, choice.play, events);
        const budget = d.budget - level;
        if (budget > 0) state.pending.push({ ...d, id: `d${state.decisionSeq++}`, budget });
    }
    if (choice.kind === "moreAssociation" && d.kind === "moreAssociation") applyMoreAssociation(state, seat, d, choice, events);
    if (choice.kind === "conservation2") {
        if (choice.upgrade !== undefined) {
            state.players[seat].actionSlots.find((a) => a.type === choice.upgrade)!.upgraded = true;
            events.push({ type: "upgraded", seat, card: choice.upgrade });
        } else {
            activateWorker(state, seat, "保护点 2 格", events);
        }
    }
    if (choice.kind === "conservationTile" && d.kind === "conservationTile") {
        if (choice.tile === null) {
            gainMoney(state, seat, CONSERVATION_TILE_MONEY, `保护点 ${d.space} 格`, events);
        } else {
            const [tile] = state.board.bonusTiles[d.space].splice(choice.tile, 1); // 拿走的板块移出游戏
            events.push({ type: "bonusTile", seat, tile, space: d.space });
            takeBonusTile(state, seat, tile, events);
        }
    }
    // 声望 15 格（海洋世界，M7-4）：拿那块奖励板块，或者 +1 吸引力
    if (choice.kind === "reputationTile" && d.kind === "reputationTile") {
        const tile = state.board.reputationTile;
        if (choice.take && tile !== undefined) {
            delete state.board.reputationTile;
            events.push({ type: "bonusTile", seat, tile, space: 15 });
            takeBonusTile(state, seat, tile, events);
        } else gainAppeal(state, seat, 1, "声望已满 15", events);
    }
    if (choice.kind === "pilfer" && d.kind === "pilfer") applyPilfer(state, d.thief, seat, choice.give, abilityWhy(d.from), events);
    if (choice.kind === "placeMultiplier") placeMultiplier(state, seat, choice.card, "奖励板块", events);
    // 倍数标记不再做了：卡这时才挪到 1 号位（M4-4）
    if (choice.kind === "extraAction" && d.kind === "extraAction" && d.remaining !== undefined) finishCard(state, seat, d.cards[0]);
    if (choice.kind === "takeUniversity" && choice.university !== null) gainUniversity(state, seat, choice.university, events);
    if (choice.kind === "takePartnerZoo" && choice.continent !== null) gainPartnerZoo(state, seat, choice.continent, events);
    if (choice.kind === "sponsorForMoney" && choice.play !== null) {
        const p = state.players[seat];
        const level = sponsorLevel(p, choice.play.card);
        p.money -= level;
        // 霍加狓马厩（M5-2）：用掉牌上 1 个标记
        const token = d.kind === "sponsorForMoney" ? d.token : undefined;
        if (token !== undefined && p.sponsorTokens) p.sponsorTokens[token] = (p.sponsorTokens[token] ?? 1) - 1;
        const from = d.kind === "sponsorForMoney" ? d.why : undefined;
        events.push({ type: "gain", seat, what: "money", amount: -level, why: token ? `赞助商 ${token}：付钱打赞助商` : from ? `${from}：付钱打赞助商` : "奖励板块：付钱打赞助商" });
        playSponsor(state, seat, choice.play, events);
    }
    if (choice.kind === "discardFinalScoring") {
        const p = state.players[seat];
        p.finalScoring = p.finalScoring.filter((c) => c !== choice.card);
        state.board.finalScoringDeck.push(choice.card); // 背面朝上放到剩下那叠的底下
        events.push({ type: "finalScoringDiscarded", seat, card: choice.card, privateTo: seat });
    }
    if (choice.kind === "laterReputation" && d.kind === "laterReputation") gainReputation(state, seat, d.amount, d.why, events);
    if (choice.kind === "upgradeAction") {
        state.players[seat].actionSlots.find((a) => a.type === choice.card)!.upgraded = true;
        events.push({ type: "upgraded", seat, card: choice.card });
    }
    if (choice.kind === "freeEnclosure" && d.kind === "freeEnclosure" && choice.hexes !== null) {
        const hexes = [...choice.hexes];
        const building = enclosureOf(d.size);
        state.players[seat].buildings.push({ type: building, hexes, occupied: false });
        events.push({ type: "built", seat, building, hexes: [...hexes], cost: 0 });
        afterBuilding(state, seat, { building, hexes }, events);
    }
    if (choice.kind === "playAnimal" && d.kind === "playAnimal") {
        if (choice.play !== null) playAnimal(state, seat, choice.play, events);
        if (d.waza) {
            // 世界动物园协会小型动物计划（M5-3）：打了再从展示区拿 1 张小型动物（有的话）
            if (choice.play !== null && takeableSlots(state, DISPLAY_SIZE, true).length > 0)
                state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "takeFromDisplay", range: DISPLAY_SIZE, smallAnimal: true });
        } else if (choice.play !== null && d.remaining > 1 && !variantUsed(state, IGNORE_USED)) state.pending.push({ ...d, id: `d${state.decisionSeq++}`, remaining: d.remaining - 1 });
        else afterAnimalsAction(state, seat);
    }
    if (choice.kind === "archaeologist" && choice.bonus !== null) takeMapBonus(state, seat, choice.bonus, "赞助商 221", events);
    if (choice.kind === "wazaSize") wazaReveal(state, seat, choice.size, events);
    if (choice.kind === "moveIn" && d.kind === "moveIn") {
        const b = moveInBuilding(state, seat, d)!;
        choice.cards.forEach((card, i) => moveAnimalIn(state, seat, card, b, events, choice.from?.[i] ?? undefined));
    }
    return afterDecide(state, events);
}

/**
 * 休息里：这一步的都选完了就往下走；终局计分：都答完了就打完。
 * 能力决定、打动物接着结算也要走这里（M5-6：休息里付钱打赞助商，盖到「1←」格会排出挪行动卡）
 */
function afterDecide(state: GameState, events: GameEvent[]): GameEvent[] {
    if (state.phase === "break") continueBreak(state, events);
    if (state.phase === "finalScoring") continueFinalScoring(state, events);
    return events;
}

/** size 格的标准饲养区 */
export const enclosureOf = (size: number) => `enclosure${size}` as BuildingType;

/** 免费的 size 格标准饲养区能放的每一种位置（照常的放置规则） */
export function freeEnclosureOptions(state: GameState, seat: Seat, size: number): HexId[][] {
    const p = state.players[seat];
    const upgraded = isUpgraded(state, seat, "build");
    const building = enclosureOf(size);
    return candidatePlacements(p, building).filter((hexes) => validatePlacement(p, building, hexes, upgraded) === null);
}

/** 奖励板块"拿一所大学"能拿的 */
export function universityOptions(state: GameState, seat: Seat): UniversityId[] {
    return state.board.universities.filter((u) => checkUniversity(state, seat, u) === null);
}

/** 奖励板块"拿一个伙伴动物园"能拿的 */
export function partnerZooOptions(state: GameState, seat: Seat): ContinentTag[] {
    const upgraded = isUpgraded(state, seat, "association");
    return state.board.partnerZoos.filter((c) => checkPartnerZoo(state, seat, c, upgraded) === null);
}

/** "搬动物"的决定说的是哪个建筑 */
export function moveInBuilding(state: GameState, seat: Seat, d: Extract<Decision, { kind: "moveIn" }>) {
    return state.players[seat].buildings.find((b) => b.type === d.building && b.hexes.join() === d.hexes.join());
}


/**
 * 被偷的人能怎么选（M4-5，说明册）：钱够 5 元能给钱，有手牌能给牌；钱不到 5 就只能给牌；
 * 没手牌就只能给钱；都没有就把钱全给他（0 也算）
 */
export function pilferOptions(state: GameState, victim: Seat): ("money" | "card")[] {
    const p = state.players[victim];
    const out: ("money" | "card")[] = [];
    if (p.money >= PILFER_MONEY || p.hand.length === 0) out.push("money");
    if (p.hand.length > 0) out.push("card");
    return out;
}

function applyPilfer(state: GameState, thief: Seat, victim: Seat, give: "money" | "card", why: string, events: GameEvent[]) {
    const from = state.players[victim];
    const to = state.players[thief];
    if (give === "money") {
        const money = Math.min(PILFER_MONEY, from.money);
        from.money -= money;
        to.money += money;
        events.push({ type: "pilfered", from: victim, to: thief, money, why });
        return;
    }
    // 随机抽 1 张：用局面里的随机数，重放时一样
    const [i, rng] = randomInt(state.rng, from.hand.length);
    state.rng = rng;
    const [card] = from.hand.splice(i, 1);
    to.hand.push(card);
    events.push({ type: "pilfered", from: victim, to: thief, card, why });
}


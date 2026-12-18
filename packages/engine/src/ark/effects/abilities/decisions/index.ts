// 动物能力排出来的决定：M4-2 六种，M4-3 加免费放建筑，M4-4 加挪行动卡
import type { DecisionChoice, GameEvent, GameState, RuleError, Seat } from "../../../types.js";
import type { AbilityDecision, AbilityDecisionKind } from "../types.js";
import { chooseCards } from "./chooseCards.js";
import { digging } from "./digging.js";
import { sellCards, tuckCards } from "./handCards.js";
import { snapCard } from "./snapCard.js";
import { takeBaseProject } from "./takeBaseProject.js";
import { placeBuilding } from "./placeBuilding.js";
import { moveActionCard } from "./moveActionCard.js";
import { pickPlayer } from "./pickPlayer.js";
import { hypnosis } from "./hypnosis.js";
import { marine } from "./marine.js";
import type { AbilityDecisionHandler } from "./types.js";

export { keepable } from "./chooseCards.js";
export { canPlaceAny, freePlacements } from "./placeBuilding.js";

const HANDLERS: { [K in AbilityDecisionKind]: AbilityDecisionHandler<K> } = {
    chooseCards,
    sellCards,
    tuckCards,
    digging,
    snapCard,
    takeBaseProject,
    placeBuilding,
    moveActionCard,
    pickPlayer,
    hypnosis,
    marine,
};

const handlerOf = (d: AbilityDecision) => HANDLERS[d.kind] as AbilityDecisionHandler;

export const validateAbilityDecision = (state: GameState, seat: Seat, d: AbilityDecision, choice: DecisionChoice): RuleError | null =>
    handlerOf(d).validate(state, seat, d as never, choice);

export const applyAbilityDecision = (state: GameState, seat: Seat, d: AbilityDecision, choice: DecisionChoice, events: GameEvent[]) =>
    handlerOf(d).apply(state, seat, d as never, choice, events);

export const abilityDecisionChoices = (state: GameState, seat: Seat, d: AbilityDecision): DecisionChoice[] => handlerOf(d).choices(state, seat, d as never);

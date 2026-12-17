// 动物能力排出来的六种决定（M4-2）
import type { DecisionChoice, GameEvent, GameState, RuleError, Seat } from "../../../types.js";
import type { AbilityDecision, AbilityDecisionKind } from "../types.js";
import { chooseCards } from "./chooseCards.js";
import { digging } from "./digging.js";
import { sellCards, tuckCards } from "./handCards.js";
import { snapCard } from "./snapCard.js";
import { takeBaseProject } from "./takeBaseProject.js";
import type { AbilityDecisionHandler } from "./types.js";

export { keepable } from "./chooseCards.js";

const HANDLERS: { [K in AbilityDecisionKind]: AbilityDecisionHandler<K> } = {
    chooseCards,
    sellCards,
    tuckCards,
    digging,
    snapCard,
    takeBaseProject,
};

const handlerOf = (d: AbilityDecision) => HANDLERS[d.kind] as AbilityDecisionHandler;

export const validateAbilityDecision = (state: GameState, seat: Seat, d: AbilityDecision, choice: DecisionChoice): RuleError | null =>
    handlerOf(d).validate(state, seat, d as never, choice);

export const applyAbilityDecision = (state: GameState, seat: Seat, d: AbilityDecision, choice: DecisionChoice, events: GameEvent[]) =>
    handlerOf(d).apply(state, seat, d as never, choice, events);

export const abilityDecisionChoices = (state: GameState, seat: Seat, d: AbilityDecision): DecisionChoice[] => handlerOf(d).choices(state, seat, d as never);

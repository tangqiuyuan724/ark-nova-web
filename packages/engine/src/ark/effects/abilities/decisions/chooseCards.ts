// 从几张里留几张（狩猎、食腐、洞察力、抵抗）：张数正好 keep（能留的不够 keep 张的时候不会排这个决定）
import { animalById, sponsorById } from "../../../content/index.js";
import { combinations } from "../../../combinations.js";
import { resolveChosen } from "../types.js";
import { checkCards, type AbilityDecisionHandler } from "./types.js";

/** 能留的那几张（狩猎只能留动物，潜水只能留赞助商） */
export const keepable = (d: { options: readonly string[]; animalsOnly?: boolean; sponsorsOnly?: boolean }) =>
    d.animalsOnly ? d.options.filter((c) => animalById(c) !== undefined) : d.sponsorsOnly ? d.options.filter((c) => sponsorById(c) !== undefined) : [...d.options];

export const chooseCards: AbilityDecisionHandler<"chooseCards"> = {
    kind: "chooseCards",
    validate(_state, _seat, d, choice) {
        if (choice.kind !== "chooseCards") return "wrong-choice";
        const err = checkCards(choice.cards, d.options, d.keep, d.keep, "not-in-options");
        if (err) return err;
        return choice.cards.every((c) => keepable(d).includes(c)) ? null : d.sponsorsOnly ? "not-a-sponsor" : "not-an-animal";
    },
    apply(state, seat, d, choice, events) {
        if (choice.kind !== "chooseCards") return;
        resolveChosen(state, seat, d, d.options, choice.cards, { finalScoring: d.finalScoring, shown: d.shown }, events);
    },
    choices(_state, _seat, d) {
        return combinations(keepable(d), d.keep).map((cards) => ({ kind: "chooseCards", cards }));
    },
};

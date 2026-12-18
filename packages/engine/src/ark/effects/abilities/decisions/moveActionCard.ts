// 机灵、推动（M4-4）：挑一张行动卡挪到 1 号位（推动还能挪到 5 号位），或者不挪。
// 挪到 1 号位：原来在它左边的往右挪一格；挪到 5 号位：原来在它右边的往左挪一格（FAQ）
import type { DecisionChoice } from "../../../types.js";
import { moveCardToFirstSlot, moveCardToLastSlot } from "../../../turn.js";
import { abilityWhy } from "../types.js";
import type { AbilityDecisionHandler } from "./types.js";

export const moveActionCard: AbilityDecisionHandler<"moveActionCard"> = {
    kind: "moveActionCard",
    validate(state, seat, d, choice) {
        if (choice.kind !== "moveActionCard") return "wrong-choice";
        if (choice.card === null) return choice.to === undefined ? null : "wrong-choice";
        if (d.cost !== undefined && state.players[seat].money < d.cost) return "not-enough-money";
        if (!d.cards.includes(choice.card)) return "wrong-choice";
        if (choice.to === undefined || !d.to.includes(choice.to)) return "wrong-choice";
        return null;
    },
    apply(state, seat, d, choice, events) {
        if (choice.kind !== "moveActionCard" || choice.card === null) return;
        if (d.cost !== undefined) state.players[seat].money -= d.cost; // 机灵牌 I：付 2 元（M7-5-2）
        if (choice.to === 5) moveCardToLastSlot(state, seat, choice.card);
        else moveCardToFirstSlot(state, seat, choice.card);
        events.push({ type: "actionCardMoved", seat, card: choice.card, to: choice.to!, why: abilityWhy(d) });
    },
    choices(state, seat, d) {
        const out: DecisionChoice[] = [{ kind: "moveActionCard", card: null }];
        if (d.cost !== undefined && state.players[seat].money < d.cost) return out;
        for (const card of d.cards) for (const to of d.to) out.push({ kind: "moveActionCard", card, to });
        return out;
    },
};

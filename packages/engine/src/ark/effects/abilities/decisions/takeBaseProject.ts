// 执着：从没翻开的基础保护项目里拿 1 张进手牌，或者不拿。能拿的是决定里照抄的那几张（视图里那一叠是背面，
// 只看决定里的，自己的视图上算出来的走法才和完整局面一样）；拿了哪张只有本人看得到
import type { DecisionChoice } from "../../../types.js";
import type { AbilityDecisionHandler } from "./types.js";

export const takeBaseProject: AbilityDecisionHandler<"takeBaseProject"> = {
    kind: "takeBaseProject",
    validate(_state, _seat, d, choice) {
        if (choice.kind !== "takeBaseProject") return "wrong-choice";
        if (choice.project === null) return null;
        return d.options.includes(choice.project) ? null : "not-available";
    },
    apply(state, seat, _d, choice, events) {
        if (choice.kind !== "takeBaseProject" || choice.project === null) return;
        const pile = state.board.baseProjectPile;
        pile.splice(pile.indexOf(choice.project), 1);
        state.players[seat].hand.push(choice.project);
        events.push({ type: "tookBaseProject", seat, card: choice.project, privateTo: seat });
    },
    choices(_state, _seat, d) {
        return [null, ...d.options].map((project): DecisionChoice => ({ kind: "takeBaseProject", project }));
    },
};

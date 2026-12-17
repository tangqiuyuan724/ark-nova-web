// 偷窃、催眠挑对象（M4-5）：最高的几个人并列时你挑一个；挑了自己没效果
import type { DecisionChoice } from "../../../types.js";
import { afterPick } from "../interaction.js";
import type { AbilityDecisionHandler } from "./types.js";

export const pickPlayer: AbilityDecisionHandler<"pickPlayer"> = {
    kind: "pickPlayer",
    validate(_state, _seat, d, choice) {
        if (choice.kind !== "pickPlayer") return "wrong-choice";
        return d.options.includes(choice.seat) ? null : "wrong-choice";
    },
    apply(state, seat, d, choice) {
        if (choice.kind !== "pickPlayer") return;
        afterPick(state, seat, { card: d.card, keyword: d.keyword, ...(d.value !== undefined ? { value: d.value } : {}) }, d.purpose, choice.seat);
    },
    choices(_state, _seat, d) {
        return d.options.map((s): DecisionChoice => ({ kind: "pickPlayer", seat: s }));
    },
};

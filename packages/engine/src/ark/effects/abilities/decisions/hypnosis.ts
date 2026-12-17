// 催眠（M4-5）：要做就发带 hypnosis 的行动指令（move.ts）；这里只回答"不做了"
import type { AbilityDecisionHandler } from "./types.js";

export const hypnosis: AbilityDecisionHandler<"hypnosis"> = {
    kind: "hypnosis",
    validate(_state, _seat, _d, choice) {
        return choice.kind === "hypnosis" ? null : "wrong-choice";
    },
    apply() {},
    choices() {
        return [{ kind: "hypnosis" }];
    },
};

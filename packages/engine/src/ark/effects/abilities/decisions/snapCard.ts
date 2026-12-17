// 捕捉：从展示区任意一格拿 1 张（不看声望范围；拿空的格子回合结束才补）。
// 捕捉 2 拿完第一张，排第二次，这时可以先补展示区（refill），补完再拿
import { refillDisplay } from "../../../display.js";
import type { DecisionChoice } from "../../../types.js";
import { requeue, type AbilityDecisionHandler } from "./types.js";

const filledSlots = (display: readonly (string | null)[]) => display.flatMap((c, i) => (c === null ? [] : [i]));

export const snapCard: AbilityDecisionHandler<"snapCard"> = {
    kind: "snapCard",
    validate(state, _seat, d, choice) {
        if (choice.kind !== "snapCard") return "wrong-choice";
        if (choice.refill) return d.canRefill && choice.slot === undefined ? null : "wrong-choice";
        if (choice.slot === undefined) return filledSlots(state.board.display).length === 0 ? null : "wrong-choice";
        if (!Number.isInteger(choice.slot) || choice.slot < 0 || choice.slot >= state.board.display.length) return "out-of-range";
        return state.board.display[choice.slot] === null ? "empty-slot" : null;
    },
    apply(state, seat, d, choice, events) {
        if (choice.kind !== "snapCard") return;
        if (choice.refill) {
            refillDisplay(state, events);
            requeue(state, d, { canRefill: false });
            return;
        }
        if (choice.slot === undefined) return; // 展示区空了
        const card = state.board.display[choice.slot]!;
        state.board.display[choice.slot] = null;
        state.players[seat].hand.push(card);
        events.push({ type: "tookFromDisplay", seat, slot: choice.slot, card });
        if (d.remaining > 1) requeue(state, d, { remaining: d.remaining - 1, canRefill: true });
    },
    choices(state, _seat, d) {
        const slots = filledSlots(state.board.display);
        const out: DecisionChoice[] = slots.map((slot) => ({ kind: "snapCard", slot }));
        if (d.canRefill) out.push({ kind: "snapCard", refill: true });
        if (slots.length === 0) out.push({ kind: "snapCard" });
        return out;
    },
};

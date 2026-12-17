// 刨挖一次：弃展示区一张、补展示区；或者弃一张手牌、从牌库抽一张；或者不挖了。还有次数就接着排
import { drawFromDeck } from "../../../deck.js";
import { refillDisplay } from "../../../display.js";
import type { DecisionChoice } from "../../../types.js";
import { requeue, type AbilityDecisionHandler } from "./types.js";

export const digging: AbilityDecisionHandler<"digging"> = {
    kind: "digging",
    validate(state, seat, _d, choice) {
        if (choice.kind !== "digging") return "wrong-choice";
        if (choice.slot !== undefined && choice.discard !== undefined) return "wrong-choice";
        if (choice.slot !== undefined) {
            if (!Number.isInteger(choice.slot) || choice.slot < 0 || choice.slot >= state.board.display.length) return "out-of-range";
            return state.board.display[choice.slot] === null ? "empty-slot" : null;
        }
        if (choice.discard !== undefined) return state.players[seat].hand.includes(choice.discard) ? null : "not-in-hand";
        return null; // 不挖了
    },
    apply(state, seat, d, choice, events) {
        if (choice.kind !== "digging") return;
        const b = state.board;
        const p = state.players[seat];
        if (choice.slot !== undefined) {
            const card = b.display[choice.slot]!;
            b.display[choice.slot] = null;
            b.discard.push(card);
            events.push({ type: "displayDiscarded", seat, slot: choice.slot, card });
            refillDisplay(state, events);
        } else if (choice.discard !== undefined) {
            p.hand.splice(p.hand.indexOf(choice.discard), 1);
            b.discard.push(choice.discard);
            events.push({ type: "discardedCards", seat, cards: [choice.discard], privateTo: seat });
            const drawn = drawFromDeck(state, 1, events);
            p.hand.push(...drawn);
            events.push({ type: "drewCards", seat, cards: drawn, privateTo: seat });
        } else {
            return; // 不挖了
        }
        if (d.remaining > 1) requeue(state, d, { remaining: d.remaining - 1 });
    },
    choices(state, seat) {
        const out: DecisionChoice[] = [{ kind: "digging" }];
        state.board.display.forEach((c, slot) => {
            if (c !== null) out.push({ kind: "digging", slot });
        });
        for (const discard of state.players[seat].hand) out.push({ kind: "digging", discard });
        return out;
    },
};

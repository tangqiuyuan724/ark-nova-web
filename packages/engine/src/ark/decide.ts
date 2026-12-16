// 待决定。按 id 认；同一个人的几个决定可以自己挑先后。
// 现在只有"从声望范围内的展示区拿 1 张"。
import type { Decision, DecisionChoice, GameEvent, GameState, RuleError, Seat } from "./types.js";

export function findDecision(state: GameState, seat: Seat, id: string): Decision | undefined {
    return state.pending.find((d) => d.id === id && d.seat === seat);
}

/** 展示区里在范围内、有牌的格子（0 起） */
export function takeableSlots(state: GameState, range: number): number[] {
    return state.board.display.slice(0, range).flatMap((c, i) => (c === null ? [] : [i]));
}

export function validateDecide(state: GameState, seat: Seat, id: string, choice: DecisionChoice): RuleError | null {
    if (state.phase === "ended") return "game-over";
    const d = findDecision(state, seat, id);
    if (d === undefined) return "no-such-decision";
    switch (d.kind) {
        case "keepCards":
            return "wrong-choice"; // 开局选牌用 keepCards 指令
        case "takeFromDisplay": {
            if (choice.kind !== "takeFromDisplay") return "wrong-choice";
            const slots = takeableSlots(state, d.range);
            if (choice.slot === null) return slots.length === 0 ? null : "wrong-choice";
            if (choice.slot < 0 || choice.slot >= d.range) return "out-of-range";
            if (state.board.display[choice.slot] === null) return "empty-slot";
            return null;
        }
    }
}

export function applyDecide(state: GameState, seat: Seat, id: string, choice: DecisionChoice): GameEvent[] {
    const d = findDecision(state, seat, id)!;
    state.pending = state.pending.filter((x) => x !== d);
    const events: GameEvent[] = [];
    if (choice.kind === "takeFromDisplay" && choice.slot !== null) {
        const card = state.board.display[choice.slot]!;
        state.board.display[choice.slot] = null; // 回合结束才补
        state.players[seat].hand.push(card);
        events.push({ type: "tookFromDisplay", seat, slot: choice.slot, card });
    }
    return events;
}

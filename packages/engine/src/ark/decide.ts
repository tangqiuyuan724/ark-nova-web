// 待决定。按 id 认；同一个人的几个决定可以自己挑先后。
// 现在有：从声望范围内的展示区拿 1 张、卡牌 II 继续抽、弃手牌。
import { playAnimal, validateAnimalPlay } from "./animals.js";
import { afterBuilding } from "./build.js";
import { playSponsor, validateSponsorPlay } from "./sponsors.js";
import { sponsorById } from "./content/index.js";
import { isUpgraded } from "./turn.js";
import { candidatePlacements, validatePlacement } from "./zoo.js";
import type { HexId } from "./hex.js";
import { applyDrawBatch, discardFromHand, queueDiscard, validateDiscardCards, validateDrawBatch } from "./cardsAction.js";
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
        case "drawCards":
            if (choice.kind !== "drawCards") return "wrong-choice";
            return validateDrawBatch(state, choice, d.remaining, d.range);
        case "discardCards":
            if (choice.kind !== "discardCards") return "wrong-choice";
            return validateDiscardCards(state, seat, choice.cards, d.count);
        case "playAnimal":
            if (choice.kind !== "playAnimal") return "wrong-choice";
            if (choice.play === null) return null;
            return validateAnimalPlay(state, seat, choice.play, isUpgraded(state, seat, "animals"));
        case "upgradeAction": {
            if (choice.kind !== "upgradeAction") return "wrong-choice";
            const c = state.players[seat].actionSlots.find((a) => a.type === choice.card);
            if (c === undefined) return "wrong-choice";
            return c.upgraded ? "already-upgraded" : null;
        }
        case "playSponsor":
            if (choice.kind !== "playSponsor") return "wrong-choice";
            if (choice.play === null) return null;
            return validateSponsorPlay(state, seat, choice.play, isUpgraded(state, seat, "sponsors"), d.budget);
        case "manual":
            return choice.kind === "manualDone" ? null : "wrong-choice";
        case "freeEnclosure2": {
            if (choice.kind !== "freeEnclosure2") return "wrong-choice";
            if (choice.hexes === null) return freeEnclosure2Options(state, seat).length === 0 ? null : "wrong-choice";
            return validatePlacement(state.players[seat], "enclosure2", choice.hexes, isUpgraded(state, seat, "build"));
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
    if (choice.kind === "drawCards" && d.kind === "drawCards") {
        applyDrawBatch(state, seat, choice, events);
        const remaining = d.remaining - choice.deck - choice.slots.length;
        // 还没抽完：换一个新编号的决定接着抽（旧的已经拿掉了）；抽完了：要弃的排上
        if (remaining > 0) state.pending.push({ ...d, id: `d${state.decisionSeq++}`, remaining });
        else queueDiscard(state, seat, d.thenDiscard);
    }
    if (choice.kind === "discardCards") discardFromHand(state, seat, choice.cards, events);
    if (choice.kind === "playSponsor" && d.kind === "playSponsor" && choice.play !== null) {
        playSponsor(state, seat, choice.play, events);
        const budget = d.budget - sponsorById(choice.play.card)!.strength;
        if (budget > 0) state.pending.push({ ...d, id: `d${state.decisionSeq++}`, budget });
    }
    if (choice.kind === "upgradeAction") {
        state.players[seat].actionSlots.find((a) => a.type === choice.card)!.upgraded = true;
        events.push({ type: "upgraded", seat, card: choice.card });
    }
    if (choice.kind === "freeEnclosure2" && choice.hexes !== null) {
        const hexes = [...choice.hexes];
        state.players[seat].buildings.push({ type: "enclosure2", hexes, occupied: false });
        events.push({ type: "built", seat, building: "enclosure2", hexes: [...hexes], cost: 0 });
        afterBuilding(state, seat, { building: "enclosure2", hexes }, events);
    }
    if (choice.kind === "playAnimal" && d.kind === "playAnimal" && choice.play !== null) {
        playAnimal(state, seat, choice.play, events);
        if (d.remaining > 1) state.pending.push({ ...d, id: `d${state.decisionSeq++}`, remaining: d.remaining - 1 });
    }
    return events;
}

/** 免费的 2 格饲养区能放的每一种位置（照常的放置规则） */
export function freeEnclosure2Options(state: GameState, seat: Seat): HexId[][] {
    const p = state.players[seat];
    const upgraded = isUpgraded(state, seat, "build");
    return candidatePlacements(p, "enclosure2").filter((hexes) => validatePlacement(p, "enclosure2", hexes, upgraded) === null);
}

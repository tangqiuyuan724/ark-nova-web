// 执行指令：validateMove 先查能不能走，applyMove 再走。都是纯函数，不改传进来的局面。
import { applyAnimals, validateAnimals } from "./animals.js";
import { applyManual, validateManual } from "./manual.js";
import { applySponsors, validateSponsors } from "./sponsors.js";
import { applyAssociation, validateAssociation } from "./association.js";
import { applyBuild, validateBuild } from "./build.js";
import { applyCards, validateCards } from "./cardsAction.js";
import { clone } from "./clone.js";
import { applyDecide, validateDecide } from "./decide.js";
import { applyEndTurn, applyXTokenAction, validateEndTurn, validateXTokenAction } from "./turn.js";
import { isKeepDecision, type Applied, type CardId, type GameEvent, type GameState, type Move, type RuleError, type Seat } from "./types.js";

/**
 * 第一次有人到保护点 10、大家要弃终局计分卡时：弃完之前谁都只能弃这张（你 12-17 定的"大家弃完才能继续"）
 */
export function waitingForFinalDiscards(state: GameState): boolean {
    return state.pending.some((d) => d.kind === "discardFinalScoring");
}

export function validateMove(state: GameState, seat: Seat, move: Move): RuleError | null {
    if (state.phase === "ended") return "game-over";
    if (waitingForFinalDiscards(state)) {
        const d = move.t === "decide" ? state.pending.find((x) => x.id === move.id) : undefined;
        if (d?.kind !== "discardFinalScoring") return "decision-pending";
    }
    switch (move.t) {
        case "keepCards":
            return validateKeepCards(state, seat, move.keep);
        case "build":
            return validateBuild(state, seat, move.x, move.builds);
        case "animals":
            return validateAnimals(state, seat, move.x, move.play, move.reputation);
        case "association":
            return validateAssociation(state, seat, move.x, move.tasks, move.donate);
        case "sponsors":
            return validateSponsors(state, seat, move.x, move.play, move.breakMoney);
        case "manual":
            return validateManual(state, seat, move.op);
        case "cards":
            return validateCards(state, seat, move.x, move.snap, move.draw);
        case "xToken":
            return validateXTokenAction(state, seat);
        case "decide":
            return validateDecide(state, seat, move.id, move.choice);
        case "endTurn":
            return validateEndTurn(state, seat);
    }
}

export function applyMove(before: GameState, seat: Seat, move: Move): Applied {
    const err = validateMove(before, seat, move);
    if (err !== null) throw new Error(`不能走这一步：${err}`);
    const state = clone(before);
    let events: GameEvent[];
    switch (move.t) {
        case "keepCards":
            events = applyKeepCards(state, seat, move.keep);
            break;
        case "build":
            events = applyBuild(state, seat, move.x, move.builds);
            break;
        case "animals":
            events = applyAnimals(state, seat, move.x, move.play, move.reputation);
            break;
        case "association":
            events = applyAssociation(state, seat, move.x, move.tasks, move.donate);
            break;
        case "sponsors":
            events = applySponsors(state, seat, move.x, move.play, move.breakMoney);
            break;
        case "manual":
            events = applyManual(state, seat, move.op);
            break;
        case "cards":
            events = applyCards(state, seat, move.x, move.snap, move.draw);
            break;
        case "xToken":
            events = applyXTokenAction(state, seat, move.card);
            break;
        case "decide":
            events = applyDecide(state, seat, move.id, move.choice);
            break;
        case "endTurn":
            events = applyEndTurn(state, seat);
            break;
    }
    state.version += 1;
    return { state, events };
}

// ---------- 开局选牌 ----------

function keepDecision(state: GameState, seat: Seat) {
    return state.pending.filter(isKeepDecision).find((d) => d.seat === seat);
}

function validateKeepCards(state: GameState, seat: Seat, keep: CardId[]): RuleError | null {
    if (state.phase !== "setup") return "wrong-phase";
    const d = keepDecision(state, seat);
    if (d === undefined) return "no-such-decision";
    if (keep.length !== d.keep) return "wrong-count";
    if (new Set(keep).size !== keep.length) return "duplicate-card";
    if (!keep.every((c) => d.options.includes(c))) return "not-in-options";
    return null;
}

function applyKeepCards(state: GameState, seat: Seat, keep: CardId[]): GameEvent[] {
    const d = keepDecision(state, seat)!;
    const discarded = d.options.filter((c) => !keep.includes(c));
    state.players[seat].hand = [...keep];
    // 弃牌堆背面朝上，弃了马上放进去，别人看不到弃了什么
    state.board.discard.push(...discarded);
    state.pending = state.pending.filter((x) => x !== d);
    const events: GameEvent[] = [{ type: "keptCards", seat, cards: [...keep], discarded, privateTo: seat }];

    // 还有人没选完：等
    if (state.pending.some((x) => x.kind === "keepCards")) return events;

    // 都选完了：翻开展示区，先手开始（规则书第 5 页 G）
    state.board.displayRevealed = true;
    state.phase = "actions";
    state.turn = state.turnOrder[0];
    events.push(
        { type: "displayRevealed", cards: state.board.display.filter((c): c is CardId => c !== null) },
        { type: "phase", phase: "actions", turn: state.turn },
    );
    return events;
}

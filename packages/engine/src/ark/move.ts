// 执行指令：validateMove 先查能不能走，applyMove 再走。都是纯函数，不改传进来的局面。
import { applyAnimals, applyBoostAnimal, validateAnimals, validateBoostAnimal } from "./animals.js";
import { applyManual, validateManual } from "./manual.js";
import { applySponsors, validateSponsors } from "./sponsors.js";
import { applyAssociation, validateAssociation } from "./association.js";
import { applyBuild, validateBuild } from "./build.js";
import { applyCards, validateCards } from "./cardsAction.js";
import { clone } from "./clone.js";
import { applyDecide, validateDecide } from "./decide.js";
import { applyEndTurn, applyXTokenAction, validateEndTurn, validateXTokenAction, withBorrowed } from "./turn.js";
import { decisionWait } from "./waits.js";
import { settleMarks } from "./effects/abilities/marine.js";
import { applyUseTile, validateUseTile } from "./marineBoard.js";
import { applyHarbor, validateHarbor } from "./mapAbilities.js";
import { isKeepDecision, type ActionType, type Applied, type CardId, type GameEvent, type GameState, type Move, type RuleError, type Seat } from "./types.js";

/**
 * 还有人没弃终局计分卡：大家都弃完才能结束这一回合、往下走。
 * 12-18 13:17 起每个人自己的别的决定、指令都要等自己先弃（waits.ts 的 decisionWait、validatePlain）
 */
export function waitingForFinalDiscards(state: GameState): boolean {
    return state.pending.some((d) => d.kind === "discardFinalScoring");
}

/** 行动指令用的是哪张卡（不是行动指令是 null） */
export function actionCardOf(move: Move): ActionType | null {
    if (move.t === "build") return "build";
    if (move.t === "animals" || move.t === "association" || move.t === "sponsors" || move.t === "cards") return move.t;
    return null;
}

/** 带 hypnosis 的行动指令（M4-5）：找到能做的催眠决定，卡要在对象的 1 ~ slots 号位 */
function hypnosisOf(state: GameState, seat: Seat, move: Move): RuleError | { actor: Seat; target: Seat; card: ActionType; decision: string } | null {
    const card = actionCardOf(move);
    if (card === null || !("hypnosis" in move) || !move.hypnosis) return null;
    const d = state.pending.find((x) => x.seat === seat && x.kind === "hypnosis" && decisionWait(state, x) === null);
    if (d?.kind !== "hypnosis") return "decision-pending";
    const at = state.players[d.target].actionSlots.findIndex((c) => c.type === card);
    if (at >= d.slots) return "wrong-choice";
    return { actor: seat, target: d.target, card, decision: d.id };
}

export function validateMove(state: GameState, seat: Seat, move: Move): RuleError | null {
    if (state.phase === "ended") return "game-over";
    const h = hypnosisOf(state, seat, move);
    if (typeof h === "string") return h;
    if (h !== null) return withBorrowed(h, () => validatePlain(state, seat, move));
    return validatePlain(state, seat, move);
}

function validatePlain(state: GameState, seat: Seat, move: Move): RuleError | null {
    // 要弃终局计分卡的人先弃，弃完才能做别的（工具箱的手动结算不拦，12-18 13:17）
    if (state.phase === "actions" && move.t !== "decide" && move.t !== "manual" && state.pending.some((d) => d.seat === seat && d.kind === "discardFinalScoring")) return "decision-pending";
    switch (move.t) {
        case "keepCards":
            return validateKeepCards(state, seat, move.keep);
        case "build":
            return validateBuild(state, seat, move.x, move.builds);
        case "animals":
            return validateAnimals(state, seat, move.x, move.play, move.reputation);
        case "association":
            return validateAssociation(state, seat, move.x, move.tasks, move.donate, move.pass);
        case "sponsors":
            return validateSponsors(state, seat, move.x, move.play, move.breakMoney, move.extra);
        case "manual":
            return validateManual(state, seat, move.op);
        case "cards":
            return validateCards(state, seat, move.x, move.snap, move.draw, move.snapAlso);
        case "xToken":
            return validateXTokenAction(state, seat, move.card);
        case "harbor":
            return validateHarbor(state, seat, move.card);
        case "tile":
            return validateUseTile(state, seat, move);
        case "boostAnimal":
            return validateBoostAnimal(state, seat);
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
    const h = hypnosisOf(before, seat, move);
    const events = h !== null && typeof h !== "string" ? withBorrowed(h, () => applyPlain(state, seat, move)) : applyPlain(state, seat, move);
    state.version += 1;
    return { state, events };
}

function applyPlain(state: GameState, seat: Seat, move: Move): GameEvent[] {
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
            events = applyAssociation(state, seat, move.x, move.tasks, move.donate, move.pass);
            break;
        case "sponsors":
            events = applySponsors(state, seat, move.x, move.play, move.breakMoney, move.extra);
            break;
        case "manual":
            events = applyManual(state, seat, move.op);
            break;
        case "cards":
            events = applyCards(state, seat, move.x, move.snap, move.draw, move.snapAlso);
            break;
        case "xToken":
            events = applyXTokenAction(state, seat, move.card);
            break;
        case "harbor":
            events = applyHarbor(state, seat, move.card);
            break;
        case "tile":
            events = applyUseTile(state, seat, move);
            break;
        case "boostAnimal":
            events = applyBoostAnimal(state, seat);
            break;
        case "decide":
            events = applyDecide(state, seat, move.id, move.choice);
            break;
        case "endTurn":
            events = applyEndTurn(state, seat);
            break;
    }
    // 标示过的牌离开展示区了（海洋世界，M7-2）
    settleMarks(state, events);
    return events;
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

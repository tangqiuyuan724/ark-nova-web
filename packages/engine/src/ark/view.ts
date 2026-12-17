// 座位视图：发给某个座位的局面和事件，去掉他不该知道的东西（总计划 4.3 节）。
//  - 随机数状态：知道它就能算出以后的牌
//  - 牌库：只留张数（每张换成 HIDDEN）
//  - 别人的手牌、终局计分卡：只留张数（打完以后终局计分卡翻开）
//  - 别人待决定里的牌（开局发给他的 8 张）
//  - 展示区：开局翻开之前
//  - 弃牌堆：背面朝上（你定的），只留张数
//  - 没翻开的基础保护项目：只留张数（M4-1）
//  - 事件：别人抽到、弃掉的是哪几张（从展示区拿的是公开的）
//  - 指令（M3-1，联机发日志时用）：别人留了、弃了哪几张，手动弃的哪张
// viewer 是 null 时是旁观的人：谁的手牌都看不到。
import { clone } from "./clone.js";
import { hideManualOp } from "./manual.js";
import { HIDDEN, type CardId, type Decision, type GameEvent, type GameState, type Move, type Seat } from "./types.js";

const hide = (cards: readonly CardId[]): CardId[] => cards.map(() => HIDDEN);

export function toPlayerView(state: GameState, viewer: Seat | null): GameState {
    const b = state.board;
    return {
        ...state,
        rng: 0,
        board: {
            ...b,
            deck: hide(b.deck),
            display: b.displayRevealed ? [...b.display] : b.display.map((c) => (c === null ? null : HIDDEN)),
            discard: hide(b.discard),
            finalScoringDeck: hide(b.finalScoringDeck),
            baseProjectPile: hide(b.baseProjectPile),
        },
        // 打完以后大家的终局计分卡都翻开（计分时要亮出来）；手牌还是看不到
        players: state.players.map((p) =>
            p.seat === viewer
                ? clone(p)
                : { ...clone(p), hand: hide(p.hand), finalScoring: state.phase === "ended" ? [...p.finalScoring] : hide(p.finalScoring) },
        ),
        pending: state.pending.map((d) => hideDecision(d, viewer)),
    };
}

function hideDecision(d: Decision, viewer: Seat | null): Decision {
    if (d.seat === viewer) return clone(d);
    switch (d.kind) {
        case "keepCards":
            return { ...d, options: hide(d.options) };
        case "takeFromDisplay":
        case "drawCards":
        case "discardCards":
        case "playAnimal":
        case "upgradeAction":
        case "freeEnclosure":
        case "playSponsor":
        case "moreAssociation":
        case "manual":
        case "conservation2":
        case "conservationTile":
        case "placeMultiplier":
        case "takeUniversity":
        case "takePartnerZoo":
        case "sponsorForMoney":
        case "discardFinalScoring":
        case "finalScore":
            return clone(d);
    }
}

/** 事件也按座位过滤：自己留了哪几张自己看得到，别人只看到"留了 4 张" */
export function eventsForViewer(events: readonly GameEvent[], viewer: Seat | null): GameEvent[] {
    return events.map((e) => {
        if (e.type === "keptCards" && e.privateTo !== viewer) return { ...e, cards: hide(e.cards), discarded: hide(e.discarded) };
        if ((e.type === "drewCards" || e.type === "discardedCards") && e.privateTo !== viewer) return { ...e, cards: hide(e.cards) };
        if (e.type === "manual" && e.seat !== viewer) return { ...e, op: hideManualOp(e.op) };
        if (e.type === "finalScoringDiscarded" && e.privateTo !== viewer) return { ...e, card: HIDDEN };
        return e;
    });
}

/**
 * 指令也按座位过滤（M3-1）：联机时服务器把每一步的指令发给大家写日志，别人的这几种指令里有看不到的牌：
 * 开局留了哪几张、弃了哪几张手牌、弃了哪张终局计分卡、手动弃的哪张。换成 HIDDEN，张数还在
 */
export function moveForViewer(move: Move, mover: Seat, viewer: Seat | null): Move {
    if (mover === viewer) return move;
    switch (move.t) {
        case "keepCards":
            return { ...move, keep: hide(move.keep) };
        case "manual":
            return { ...move, op: hideManualOp(move.op) };
        case "decide": {
            const c = move.choice;
            if (c.kind === "discardCards") return { ...move, choice: { ...c, cards: hide(c.cards) } };
            if (c.kind === "discardFinalScoring") return { ...move, choice: { ...c, card: HIDDEN } };
            return move;
        }
        default:
            return move;
    }
}

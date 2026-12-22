// 座位视图：发给某个座位的局面和事件，去掉他不该知道的东西（总计划 4.3 节）。
//  - 随机数状态：知道它就能算出以后的牌
//  - 牌库：只留张数（每张换成 HIDDEN）
//  - 别人的手牌、终局计分卡：只留张数（打完以后终局计分卡翻开）
//  - 别人待决定里的牌（开局发给他的 8 张）
//  - 展示区：开局翻开之前
//  - 弃牌堆：背面朝上（你定的），只留张数
//  - 没翻开的基础保护项目：只留张数（执着挑的时候，挑的人在决定里看得到）
//  - 别人动物下面育儿袋压的牌：只留张数（M4-2）
//  - 别人的能力决定里抽出来的牌（洞察力、食腐、抵抗；狩猎是翻开的，看得到）、执着能挑的那一叠
//  - 事件：别人抽到、弃掉的是哪几张（从展示区拿的是公开的）
//  - 指令（M3-1，联机发日志时用）：别人留了、弃了哪几张，手动弃的哪张
// viewer 是 null 时是旁观的人：谁的手牌都看不到。
import { clone } from "./clone.js";
import { hideManualOp } from "./manual.js";
import { HIDDEN, type CardId, type Decision, type GameEvent, type GameState, type Move, type Seat } from "./types.js";

const hide = (cards: readonly CardId[]): CardId[] => cards.map(() => HIDDEN);
/** 轮抽里看不到的变体行动卡（M7-5） */
export const HIDDEN_VARIANT = "?";
const hideV = (cards: readonly string[]): string[] => cards.map(() => HIDDEN_VARIANT);

export function toPlayerView(state: GameState, viewer: Seat | null): GameState {
    const b = state.board;
    return {
        ...state,
        rng: 0,
        // 轮抽（M7-5）：只看得到自己留了哪几张，传着的、没发的都看不到；收起来的开局决定照样过滤
        ...(state.draft
            ? {
                  draft: {
                      ...state.draft,
                      kept: state.draft.kept.map((k, s) => (s === viewer ? [...k] : hideV(k))),
                      passing: state.draft.passing.map((k, s) => (s === viewer ? [...k] : hideV(k))),
                      pool: hideV(state.draft.pool),
                      deferred: state.draft.deferred.map((d) => hideDecision(d, viewer)),
                  },
              }
            : {}),
        board: {
            ...b,
            deck: hide(b.deck),
            display: b.displayRevealed ? [...b.display] : b.display.map((c) => (c === null ? null : HIDDEN)),
            discard: hide(b.discard),
            finalScoringDeck: hide(b.finalScoringDeck),
            // 没翻开的基础保护项目：背面（执着拿了哪张别人不能知道，12-17 20:29）；挑的人在决定里看得到
            baseProjectPile: hide(b.baseProjectPile),
        },
        // 打完以后大家的终局计分卡都翻开（计分时要亮出来）；手牌还是看不到
        players: state.players.map((p) =>
            p.seat === viewer
                ? clone(p)
                : {
                      ...clone(p),
                      hand: hide(p.hand),
                      finalScoring: state.phase === "ended" ? [...p.finalScoring] : hide(p.finalScoring),
                      animals: p.animals.map((a) => (a.under ? { ...clone(a), under: hide(a.under) } : clone(a))),
                      ...(p.sponsorUnder ? { sponsorUnder: Object.fromEntries(Object.entries(p.sponsorUnder).map(([k, v]) => [k, hide(v)])) } : {}),
                  },
        ),
        pending: state.pending.map((d) => hideDecision(d, viewer)),
    };
}

function hideDecision(d: Decision, viewer: Seat | null): Decision {
    if (d.seat === viewer) return clone(d);
    switch (d.kind) {
        case "keepCards":
            return { ...d, options: hide(d.options) };
        case "draftPick":
            return { ...d, options: hideV(d.options) };
        case "chooseCards":
            return d.shown ? clone(d) : { ...clone(d), options: hide(d.options) };
        case "takeBaseProject":
            return { ...clone(d), options: hide(d.options) };
        case "marine":
            // 滑翔挑弃哪张手牌：别人看不到手牌
            return { ...clone(d), options: d.options.map((o) => (o.startsWith("card:") ? `card:${HIDDEN}` : o)) };
        case "sellCards":
        case "tuckCards":
        case "digging":
        case "snapCard":
        case "placeBuilding":
        case "moveActionCard":
        case "extraAction":
        case "pickPlayer":
        case "hypnosis":
        case "pilfer":
        case "takeFromDisplay":
        case "drawCards":
        case "discardCards":
        case "playAnimal":
        case "upgradeAction":
        case "laterReputation":
        case "freeEnclosure":
        case "moveIn":
        case "archaeologist":
        case "wazaSize":
        case "animalEffects":
        case "incomeEffects":
        case "sponsorEffects":
        case "projectEffects":
        case "playSponsor":
        case "moreAssociation":
        case "manual":
        case "conservation2":
        case "conservationTile":
        case "reputationTile":
        case "placeMultiplier":
        case "takeUniversity":
        case "takePartnerZoo":
        case "sponsorForMoney":
        case "discardFinalScoring":
        case "chooseMap":
        case "sponsorExtra":
        case "cardsChoice":
            return clone(d);
    }
}

/** 事件也按座位过滤：自己留了哪几张自己看得到，别人只看到"留了 4 张" */
export function eventsForViewer(events: readonly GameEvent[], viewer: Seat | null): GameEvent[] {
    return events.map((e) => {
        if (e.type === "draftPicked" && e.privateTo !== viewer) return { ...e, cards: hideV(e.cards) };
        if (e.type === "keptCards" && e.privateTo !== viewer) return { ...e, cards: hide(e.cards), discarded: hide(e.discarded) };
        if ((e.type === "drewCards" || e.type === "discardedCards") && e.privateTo !== viewer) return { ...e, cards: hide(e.cards) };
        if (e.type === "manual" && e.seat !== viewer) return { ...e, op: hideManualOp(e.op) };
        if (e.type === "finalScoringDiscarded" && e.privateTo !== viewer) return { ...e, card: HIDDEN };
        if (e.type === "lookedAtCards" && e.privateTo !== null && e.privateTo !== viewer) {
            const cards = e.until?.found && e.until.publicFound ? [...hide(e.cards.slice(0, -1)), e.cards.at(-1)!] : hide(e.cards);
            return { ...e, cards };
        }
        if (e.type === "choseCards" && e.privateTo !== null && e.privateTo !== viewer) return { ...e, kept: hide(e.kept), discarded: hide(e.discarded) };
        if ((e.type === "soldCards" || e.type === "tuckedCards") && e.privateTo !== viewer) return { ...e, cards: hide(e.cards) };
        if (e.type === "tookBaseProject" && e.privateTo !== undefined && e.privateTo !== viewer) return { ...e, card: HIDDEN };
        // 偷窃抽走的那张：只有两个当事人看得到（M4-5）
        if (e.type === "pilfered" && e.card !== undefined && viewer !== e.from && viewer !== e.to) return { ...e, card: HIDDEN };
        return e;
    });
}

/**
 * 指令也按座位过滤（M3-1）：联机时服务器把每一步的指令发给大家写日志，别人的这几种指令里有看不到的牌：
 * 开局留了哪几张、弃了哪几张手牌、弃了哪张终局计分卡、手动弃的哪张；M4-2 起还有卖了、压了、留了哪几张，刨挖弃的哪张手牌，
 * 执着拿的哪张。
 * 换成 HIDDEN，张数还在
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
            if (c.kind === "draftPick") return { ...move, choice: { ...c, cards: hideV(c.cards) } };
            // M4-2：卖了、压了、留了哪几张，刨挖弃的哪张手牌（狩猎留的那张其实大家看得到，事件里有；指令里一律藏起来）
            if (c.kind === "sellCards" || c.kind === "tuckCards" || c.kind === "chooseCards") return { ...move, choice: { ...c, cards: hide(c.cards) } };
            if (c.kind === "digging" && c.discard !== undefined) return { ...move, choice: { ...c, discard: HIDDEN } };
            if (c.kind === "takeBaseProject" && c.project !== null) return { ...move, choice: { ...c, project: HIDDEN } };
            return move;
        }
        default:
            return move;
    }
}

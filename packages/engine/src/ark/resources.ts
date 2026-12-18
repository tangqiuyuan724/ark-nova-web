// 加减钱、吸引力、保护点、声望、X 标记（唤醒工人在 bonuses.ts）。都在这里，事件也在这里记，免得各处写法不一样。
// 声望轨、保护点轨上的奖励格在 tracks.ts，走过就拿。
import { sponsorMoneyBonus } from "./sponsorVariants.js";
import { MAX_X_TOKENS, REPUTATION_CAP_WITHOUT_CARDS_II, REPUTATION_MAX } from "./constants.js";
import { takeMapBonus } from "./bonuses.js";
import { passConservation, passReputation } from "./tracks.js";
import type { GameEvent, GameState, Seat } from "./types.js";

export function gainMoney(state: GameState, seat: Seat, amount: number, why: string, events: GameEvent[]) {
    state.players[seat].money += amount;
    events.push({ type: "gain", seat, what: "money", amount, why });
    // 赞 3C（变体赞助商 2，M7-5-3）：这次赞助商行动里拿到钱，多拿 3 / 5 元（一次）
    if (amount > 0) sponsorMoneyBonus(state, seat, events);
}

/** 保护点。走过 2、5、8 格拿奖励（排成决定），第一次有人到 10 所有人弃终局计分卡（tracks.ts） */
export function gainConservation(state: GameState, seat: Seat, amount: number, why: string, events: GameEvent[]) {
    const p = state.players[seat];
    const from = p.conservation;
    p.conservation += amount;
    events.push({ type: "gain", seat, what: "conservation", amount, why });
    if (amount > 0) passConservation(state, seat, from, p.conservation, events);
}

export function gainAppeal(state: GameState, seat: Seat, amount: number, why: string, events: GameEvent[]) {
    state.players[seat].appeal += amount;
    events.push({ type: "gain", seat, what: "appeal", amount, why });
}

/** 拿 X 标记，最多 5 个，多的不要 */
export function gainXTokens(state: GameState, seat: Seat, amount: number, why: string, events: GameEvent[]) {
    const p = state.players[seat];
    const got = Math.min(amount, MAX_X_TOKENS - p.xTokens);
    p.xTokens += got;
    events.push({ type: "gain", seat, what: "xToken", amount: got, why });
}

/** 声望不升级卡牌时最多到 9；到 15 以后每多 1 改成 +1 吸引力（规则书第 9 页） */
export function reputationCap(state: GameState, seat: Seat): number {
    const cardsUpgraded = state.players[seat].actionSlots.some((c) => c.type === "cards" && c.upgraded);
    return cardsUpgraded ? REPUTATION_MAX : REPUTATION_CAP_WITHOUT_CARDS_II;
}

export function gainReputation(state: GameState, seat: Seat, amount: number, why: string, events: GameEvent[]) {
    const p = state.players[seat];
    const cap = reputationCap(state, seat);
    const from = p.reputation;
    const room = Math.max(0, cap - p.reputation);
    const got = Math.min(amount, room);
    p.reputation += got;
    if (got > 0) events.push({ type: "gain", seat, what: "reputation", amount: got, why });
    // 走过带奖励的格马上拿、每格只拿一次（规则书第 9 页）
    passReputation(state, seat, from, p.reputation, (bonus, w) => takeMapBonus(state, seat, bonus, w, events));
    // 到了 15 还多出来的改成吸引力；卡牌没升级、卡在 9 的，多出来的不要（规则书没说能存着）
    const extra = amount - got;
    if (extra > 0 && cap === REPUTATION_MAX) {
        // 海洋世界（M7-4）：15 格上有奖励板块时，多出来的一点可以换成那块（排成决定，二选一）
        const tile = state.board.reputationTile !== undefined && !state.pending.some((d) => d.seat === seat && d.kind === "reputationTile");
        if (extra - (tile ? 1 : 0) > 0) gainAppeal(state, seat, extra - (tile ? 1 : 0), `${why}（声望已满 15）`, events);
        if (tile) state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "reputationTile" });
    }
}

// 加减钱、吸引力、声望、X 标记、工人。都在这里，事件也在这里记，免得各处写法不一样。
// 声望轨上的奖励格（5、8、11……）在 M1-7 加，现在只管加减和上限。
import { MAX_X_TOKENS, REPUTATION_CAP_WITHOUT_CARDS_II, REPUTATION_MAX } from "./constants.js";
import type { GameEvent, GameState, Seat } from "./types.js";

export function gainMoney(state: GameState, seat: Seat, amount: number, why: string, events: GameEvent[]) {
    state.players[seat].money += amount;
    events.push({ type: "gain", seat, what: "money", amount, why });
}

/** 保护点。保护点轨上的奖励格（2、5、8、10）在 M1-7 加 */
export function gainConservation(state: GameState, seat: Seat, amount: number, why: string, events: GameEvent[]) {
    state.players[seat].conservation += amount;
    events.push({ type: "gain", seat, what: "conservation", amount, why });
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

/** 唤醒一个躺着的工人（没有躺着的就什么都不发生） */
export function activateWorker(state: GameState, seat: Seat, why: string, events: GameEvent[]) {
    const w = state.players[seat].workers;
    if (w.lying === 0) return;
    w.lying -= 1;
    w.active += 1;
    events.push({ type: "gain", seat, what: "worker", amount: 1, why });
}

/** 声望不升级卡牌时最多到 9；到 15 以后每多 1 改成 +1 吸引力（规则书第 9 页） */
export function reputationCap(state: GameState, seat: Seat): number {
    const cardsUpgraded = state.players[seat].actionSlots.some((c) => c.type === "cards" && c.upgraded);
    return cardsUpgraded ? REPUTATION_MAX : REPUTATION_CAP_WITHOUT_CARDS_II;
}

export function gainReputation(state: GameState, seat: Seat, amount: number, why: string, events: GameEvent[]) {
    const p = state.players[seat];
    const cap = reputationCap(state, seat);
    const room = Math.max(0, cap - p.reputation);
    const got = Math.min(amount, room);
    p.reputation += got;
    if (got > 0) events.push({ type: "gain", seat, what: "reputation", amount: got, why });
    // 到了 15 还多出来的改成吸引力；卡牌没升级、卡在 9 的，多出来的不要（规则书没说能存着）
    const extra = amount - got;
    if (extra > 0 && cap === REPUTATION_MAX) gainAppeal(state, seat, extra, `${why}（声望已满 15）`, events);
}

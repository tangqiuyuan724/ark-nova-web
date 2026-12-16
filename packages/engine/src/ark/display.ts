// 展示区（规则书第 9 页）：声望范围、回合结束补牌。
import { DISPLAY_SIZE } from "./constants.js";
import { drawFromDeck } from "./deck.js";
import type { GameEvent, GameState, Seat } from "./types.js";

/** 声望对着展示区第几格：1 → 1，2~3 → 2，4~6 → 3，7~9 → 4，10~12 → 5，13~15 → 6（规则书第 9 页的图） */
export function reputationFolder(reputation: number): number {
    if (reputation <= 1) return 1;
    if (reputation <= 3) return 2;
    if (reputation <= 6) return 3;
    if (reputation <= 9) return 4;
    if (reputation <= 12) return 5;
    return 6;
}

/** 声望范围：能从展示区拿第 1~几格 */
export function reputationRange(state: GameState, seat: Seat): number {
    return reputationFolder(state.players[seat].reputation);
}

/** 回合结束补展示区：高号格的牌往低号挪，顺序不变，空出来的从牌库补（规则书第 9 页）。牌库抽完了洗弃牌堆 */
export function refillDisplay(state: GameState, events: GameEvent[]) {
    const b = state.board;
    if (b.display.every((c) => c !== null) && b.display.length === DISPLAY_SIZE) return;
    const kept = b.display.filter((c): c is string => c !== null);
    kept.push(...drawFromDeck(state, DISPLAY_SIZE - kept.length, events));
    b.display = [...kept, ...Array<null>(DISPLAY_SIZE - kept.length).fill(null)];
    events.push({ type: "displayRefilled", cards: [...b.display] });
}

// 展示区（规则书第 9 页）：声望范围、回合结束补牌。
import { DISPLAY_SIZE } from "./constants.js";
import { drawFromDeck } from "./deck.js";
import { animalById } from "./content/index.js";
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
    let drawn = drawFromDeck(state, DISPLAY_SIZE - kept.length, events);
    kept.push(...drawn);
    // 海洋世界的波浪图标（M7-1）：补出来的每张带波浪的，弃掉展示区最下面那张（1 号格），再补；补出来的又有波浪接着弃
    for (let waves = drawn.filter(hasWave).length, guard = 0; waves > 0 && kept.length > 0 && guard < 200; guard++) {
        const gone = kept.shift()!;
        b.discard.push(gone);
        events.push({ type: "waveDiscarded", card: gone });
        waves -= 1;
        drawn = drawFromDeck(state, DISPLAY_SIZE - kept.length, events);
        kept.push(...drawn);
        waves += drawn.filter(hasWave).length;
    }
    b.display = [...kept, ...Array<null>(DISPLAY_SIZE - kept.length).fill(null)];
    events.push({ type: "displayRefilled", cards: [...b.display] });
}

/** 牌上有没有波浪图标（海洋世界的海洋动物） */
export const hasWave = (card: string): boolean => animalById(card)?.wave === true;

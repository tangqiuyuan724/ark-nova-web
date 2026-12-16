// 牌库：抽牌、抽完了把弃牌堆洗成新牌库。
// 规则书没写牌库抽完怎么办；按常见的玩法：弃牌堆洗混当新牌库（你确认过再定）。弃牌堆也空了就抽不到。
import { shuffle } from "./rng.js";
import type { CardId, GameEvent, GameState } from "./types.js";

/** 从牌库顶抽 n 张（不放进谁的手里，调用的人自己放）。抽不够就有几张给几张 */
export function drawFromDeck(state: GameState, n: number, events: GameEvent[]): CardId[] {
    const b = state.board;
    const out: CardId[] = [];
    while (out.length < n) {
        if (b.deck.length === 0) {
            if (b.discard.length === 0) break;
            reshuffleDiscard(state, events);
        }
        out.push(b.deck.shift()!);
    }
    return out;
}

function reshuffleDiscard(state: GameState, events: GameEvent[]) {
    const b = state.board;
    const [deck, rng] = shuffle(b.discard, state.rng);
    state.rng = rng;
    b.deck = deck;
    b.discard = [];
    events.push({ type: "deckReshuffled", count: deck.length });
}

/** 牌库加弃牌堆一共还能抽几张 */
export function drawableCount(state: GameState): number {
    return state.board.deck.length + state.board.discard.length;
}

// 变体行动卡的效果（M7-5-2 起）：共用的小工具。各张卡的效果写在各自的行动里（build.ts、animals.ts、cardsAction.ts……），
// 这里只管"现在这个行动是不是用某张变体卡做的"。
import type { ActionType, GameState, Seat } from "./types.js";
import { cardState } from "./turn.js";

/** 这个人正在用 card 做的行动是几号变体；不是变体、不在做这个行动是 0 */
export function variantNow(state: GameState, seat: Seat, card: ActionType): number {
    const v = state.variantAction;
    return v !== undefined && v.seat === seat && v.card === card ? v.variant : 0;
}

/** 这个人要用的那张 card 是几号变体（还没开始行动时，列走法、算预览用；催眠时是对象的那张）；基础卡是 0 */
export function variantOfCard(state: GameState, seat: Seat, card: ActionType): number {
    return cardState(state, seat, card).variant ?? 0;
}

/** 这次变体行动里某样用过没有 */
export const variantUsed = (state: GameState, key: string): boolean => state.variantAction?.used?.includes(key) ?? false;
export function useVariant(state: GameState, key: string) {
    const v = state.variantAction;
    if (v !== undefined) (v.used ??= []).push(key);
}

// 支配："灵长类"基础保护项目（108）还在没翻开的那一叠里，就拿进手牌（那叠里挑出来，别的不动）。
// 已经在场上（协会板下方翻开了、被人拿走了）就没效果（说明册）
import type { AbilityEffect } from "./types.js";

export const PRIMATES_PROJECT = "108";

export const dominance: AbilityEffect = {
    keyword: "DOMINANCE",
    play(ctx) {
        const pile = ctx.state.board.baseProjectPile;
        const i = pile.indexOf(PRIMATES_PROJECT);
        if (i < 0) return;
        pile.splice(i, 1);
        ctx.state.players[ctx.seat].hand.push(PRIMATES_PROJECT);
        ctx.events.push({ type: "tookBaseProject", seat: ctx.seat, card: PRIMATES_PROJECT });
    },
};

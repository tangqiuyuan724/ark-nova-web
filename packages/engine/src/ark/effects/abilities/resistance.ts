// 抵抗：抽 2 张终局计分卡进手里（只有自己看得到），再从手里所有终局计分卡中弃 1 张放回那叠底下。
// 说明册：还没人到保护点 10 时，你就多了一张终局计分卡，等有人到 10 时照常弃一张；已经有人到过 10，就是多留 1 张
import type { AbilityEffect } from "./types.js";

export const RESISTANCE_DRAW = 2;

export const resistance: AbilityEffect = {
    keyword: "RESISTANCE",
    play(ctx) {
        const drawn = ctx.state.board.finalScoringDeck.splice(0, RESISTANCE_DRAW);
        if (drawn.length === 0) return;
        ctx.events.push({ type: "lookedAtCards", seat: ctx.seat, card: ctx.card.id, keyword: ctx.keyword, cards: [...drawn], from: "finalScoring", privateTo: ctx.seat });
        ctx.state.players[ctx.seat].finalScoring.push(...drawn);
        if (drawn.length === 1) return;
        ctx.state.pending.push({ id: `d${ctx.state.decisionSeq++}`, seat: ctx.seat, kind: "discardFinalScoring" });
    },
};

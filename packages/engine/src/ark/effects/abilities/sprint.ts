// 疾跑 X：从牌库抽 X 张（牌库空了洗弃牌堆，都没了就抽到哪算哪）
import { drawFromDeck } from "../../deck.js";
import { amount, type AbilityEffect } from "./types.js";

export const sprint: AbilityEffect = {
    keyword: "SPRINT",
    play(ctx) {
        const cards = drawFromDeck(ctx.state, amount(ctx), ctx.events);
        ctx.state.players[ctx.seat].hand.push(...cards);
        ctx.events.push({ type: "drewCards", seat: ctx.seat, cards, privateTo: ctx.seat });
    },
};

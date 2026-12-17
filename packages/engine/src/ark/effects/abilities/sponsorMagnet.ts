// 招商：展示区里所有赞助商牌拿进手牌，不看声望范围（说明册）。拿空的格子回合结束才补
import { sponsorById } from "../../content/index.js";
import type { AbilityEffect } from "./types.js";

export const sponsorMagnet: AbilityEffect = {
    keyword: "SPONSOR_MAGNET",
    play(ctx) {
        const b = ctx.state.board;
        b.display.forEach((c, slot) => {
            if (c === null || sponsorById(c) === undefined) return;
            b.display[slot] = null;
            ctx.state.players[ctx.seat].hand.push(c);
            ctx.events.push({ type: "tookFromDisplay", seat: ctx.seat, slot, card: c });
        });
    },
};

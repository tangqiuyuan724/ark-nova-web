// M4-4 挪行动卡、多做一个行动、倍数标记（15 个关键词）。
//  - 机灵：任意一张行动卡挪到 1 号位（可以不挪）
//  - 推动：牌上写的那张挪到 1 号位或 5 号位（可以不挪）
//  - 双重：牌上写的那张卡上放 1 个倍数标记（打出来马上放；下次用这张卡同样的强度做两次，turn.ts）
//  - 行动：再做一个那张卡的行动（照常的强度、能花 X 标记，不能改成拿 X 标记；可以不做）
//  - 果断：再做一个行动，哪张卡都行（也可以改成拿 X 标记；可以不做）
// 除了双重，都是"当前行动做完以后"：排成决定，等这次行动带出来的别的决定都做完（waits.ts 的 2 层）
import { ACTION_TYPES } from "../../constants.js";
import { placeMultiplier } from "../../turn.js";
import type { ActionType } from "../../types.js";
import { queueAbilityDecision, sourceOf, why, type AbilityEffect } from "./types.js";

/** 关键词后半截 → 行动卡（E神数据里卡牌有 CARD、CARDS 两种写法） */
const CARD_OF: Record<string, ActionType> = {
    ASSOCIATION: "association",
    BUILDING: "build",
    CARD: "cards",
    CARDS: "cards",
    SPONSORS: "sponsors",
    ANIMAL: "animals",
};

export const clever: AbilityEffect = {
    keyword: "CLEVER",
    play(ctx) {
        queueAbilityDecision(ctx, "moveActionCard", { cards: [...ACTION_TYPES], to: [1] });
    },
};

const boost = (suffix: string): AbilityEffect => ({
    keyword: `BOOST_${suffix}`,
    play(ctx) {
        queueAbilityDecision(ctx, "moveActionCard", { cards: [CARD_OF[suffix]], to: [1, 5] });
    },
});

const multiplier = (suffix: string): AbilityEffect => ({
    keyword: `MULTIPLIER_${suffix}`,
    play(ctx) {
        placeMultiplier(ctx.state, ctx.seat, CARD_OF[suffix], why(ctx), ctx.events);
    },
});

/** 排"再做一个行动"（行动、果断） */
const extra = (keyword: string, cards: readonly ActionType[], xToken: boolean): AbilityEffect => ({
    keyword,
    play(ctx) {
        ctx.state.pending.push({ id: `d${ctx.state.decisionSeq++}`, seat: ctx.seat, kind: "extraAction", cards: [...cards], xToken, from: sourceOf(ctx) });
    },
});

export const ACTION_CARD_EFFECTS: AbilityEffect[] = [
    clever,
    ...["ASSOCIATION", "BUILDING", "CARD", "SPONSORS", "ANIMAL"].map(boost),
    ...["ASSOCIATION", "BUILDING", "CARD", "SPONSORS"].map(multiplier),
    ...(["ASSOCIATION", "BUILDING", "CARDS", "SPONSORS"] as const).map((s) => extra(`ACTION_${s}`, [CARD_OF[s]], false)),
    extra("DETERMINATION", ACTION_TYPES, true),
];

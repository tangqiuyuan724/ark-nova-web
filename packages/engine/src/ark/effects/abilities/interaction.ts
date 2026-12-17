// M4-5 牵涉别人的（说明册的共同规矩）：
//  - 挑对象时不算这只动物自己刚加的吸引力（ctx.ownAppeal）；
//  - 吸引力不到 5 的人不受影响；
//  - 并列时你挑一个（排"挑对象"的决定）；挑出来的是你自己：没效果。
// 偷窃 1：吸引力最高的那个人选给你 5 元还是让你随机抽 1 张手牌（他在你的回合里做决定）
// 偷窃 2：吸引力最高的、保护点最高的（≥1 才算）各偷一次
// 毒液 X：吸引力比你高的每个人，最左边 X 张行动卡上各放 1 个毒液标记（已经有的不叠）
// 缠绕：吸引力比你高、保护点比你高各算一样：比你高几样，最右边几张卡上放缠绕标记
// 催眠 X：行动做完以后，可以用吸引力最高那个人 1 ~ X 号位上一张卡做一个行动（排"催眠"的决定，turn.ts、move.ts）
import type { ActionType, AbilitySource, GameState, Seat } from "../../types.js";
import { amount, queueAbilityDecision, sourceOf, why, type AbilityContext, type AbilityEffect } from "./types.js";

/** 受影响要的最低吸引力 */
export const TARGET_MIN_APPEAL = 5;
/** 偷窃给多少钱 */
export const PILFER_MONEY = 5;

const appealOf = (ctx: AbilityContext, s: Seat) => ctx.state.players[s].appeal - (s === ctx.seat ? (ctx.ownAppeal ?? 0) : 0);

/** 吸引力 / 保护点最高的几个人（保护点要 ≥1 才算）。都没有是空 */
function top(ctx: AbilityContext, metric: "appeal" | "conservation"): Seat[] {
    const seats = ctx.state.players.map((p) => p.seat);
    const value = (s: Seat) => (metric === "appeal" ? appealOf(ctx, s) : ctx.state.players[s].conservation);
    const max = Math.max(...seats.map(value));
    if (metric === "conservation" && max < 1) return [];
    return seats.filter((s) => value(s) === max);
}

/** 能受影响的别人 */
const affected = (state: GameState, self: Seat, s: Seat) =>
    s !== self && state.players[s].appeal >= TARGET_MIN_APPEAL && !state.players[s].sponsors.includes("225"); // 检疫实验室（M5-3）：对他无效

/**
 * 挑对象：最高的只有一个就是他；并列的排"挑对象"（并列里有自己的话自己也能挑，挑了没效果）。
 * 能受影响的一个都没有就什么都不做
 */
function target(ctx: AbilityContext, metric: "appeal" | "conservation", purpose: "pilfer" | "hypnosis", then: (victim: Seat) => void) {
    const t = top(ctx, metric);
    const ok = t.filter((s) => affected(ctx.state, ctx.seat, s));
    if (ok.length === 0) return;
    const options = [...(t.includes(ctx.seat) ? [ctx.seat] : []), ...ok];
    if (options.length === 1) return then(options[0]);
    queueAbilityDecision(ctx, "pickPlayer", { options, purpose });
}

/** 挑好了（或者只有一个）：偷窃排被偷的人的决定；催眠排"催眠" */
export function afterPick(state: GameState, seat: Seat, src: AbilitySource, purpose: "pilfer" | "hypnosis", victim: Seat) {
    if (!affected(state, seat, victim)) return;
    if (purpose === "pilfer") state.pending.push({ id: `d${state.decisionSeq++}`, seat: victim, kind: "pilfer", thief: seat, from: src });
    else state.pending.push({ id: `d${state.decisionSeq++}`, seat, ...src, kind: "hypnosis", target: victim, slots: typeof src.value === "number" ? src.value : 3 });
}

const pilfer = (keyword: string, metrics: ("appeal" | "conservation")[]): AbilityEffect => ({
    keyword,
    play(ctx) {
        for (const m of metrics) target(ctx, m, "pilfer", (v) => afterPick(ctx.state, ctx.seat, sourceOf(ctx), "pilfer", v));
    },
});

export const pilfering1 = pilfer("PILFERING_1", ["appeal"]);
export const pilfering2 = pilfer("PILFERING_2", ["appeal", "conservation"]);

export const venom: AbilityEffect = {
    keyword: "VENOM",
    play(ctx) {
        const mine = appealOf(ctx, ctx.seat);
        for (const p of ctx.state.players) {
            if (!affected(ctx.state, ctx.seat, p.seat) || p.appeal <= mine) continue;
            const cards: ActionType[] = [];
            for (const c of p.actionSlots.slice(0, amount(ctx))) {
                if (c.venom) continue;
                c.venom = true;
                cards.push(c.type);
            }
            if (cards.length > 0) ctx.events.push({ type: "tokensPlaced", seat: p.seat, kind: "venom", cards, why: why(ctx) });
        }
    },
};

export const constriction: AbilityEffect = {
    keyword: "CONSTRICTION",
    play(ctx) {
        const me = ctx.state.players[ctx.seat];
        const mine = appealOf(ctx, ctx.seat);
        for (const p of ctx.state.players) {
            if (!affected(ctx.state, ctx.seat, p.seat)) continue;
            const n = (p.appeal > mine ? 1 : 0) + (p.conservation > me.conservation ? 1 : 0);
            const cards: ActionType[] = [];
            for (const c of p.actionSlots.slice(p.actionSlots.length - n)) {
                if (c.constriction) continue;
                c.constriction = true;
                cards.push(c.type);
            }
            if (cards.length > 0) ctx.events.push({ type: "tokensPlaced", seat: p.seat, kind: "constriction", cards, why: why(ctx) });
        }
    },
};

export const hypnosis: AbilityEffect = {
    keyword: "HYPNOSIS",
    play(ctx) {
        target(ctx, "appeal", "hypnosis", (v) => afterPick(ctx.state, ctx.seat, sourceOf(ctx), "hypnosis", v));
    },
};

export const INTERACTION_EFFECTS: AbilityEffect[] = [pilfering1, pilfering2, venom, constriction, hypnosis];

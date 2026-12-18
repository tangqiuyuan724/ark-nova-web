// 先后那一排里每一样"会拿到什么"（12-18 12:17：按钮上写具体效果，括号写是哪张牌）。
// 在局面的拷贝上真的做一遍，看拿了什么、排出了什么决定；不改原来的局面
import { animalById, sponsorById } from "./content/index.js";
import { runOnPlay, runTriggerItem } from "./effects/sponsors/index.js";
import { runIncomeItem } from "./breakTrack.js";
import { clone } from "./clone.js";
import { TOWER_APPEAL } from "./zoo.js";
import type { CardId, Decision, GameEvent, GameState, Seat } from "./types.js";
import { runReefEffect } from "./effects/abilities/marine.js";

export type Gain = Extract<GameEvent, { type: "gain" }>;

export interface EffectPreview {
    /** 拿到的（谁、什么、多少）；别人拿的也在里面（研究类赞助商给别人钱） */
    gains: Gain[];
    /** 排出来要选的决定（育儿袋放哪几张、免费放建筑……） */
    decisions: Decision[];
    /** 要抽牌：休息里排队的"从牌库或声望范围抽 1 张"，翻牌进手牌的 */
    draws: number;
    /** 休息里排队等着"从展示区任意拿 1 张"的 */
    displayTakes: number;
}

/** 合并同一个人同一种的几笔 */
function merge(gains: Gain[]): Gain[] {
    const out: Gain[] = [];
    for (const g of gains) {
        const same = out.find((x) => x.seat === g.seat && x.what === g.what);
        if (same) same.amount += g.amount;
        else out.push({ ...g });
    }
    return out.filter((g) => g.amount !== 0);
}

/**
 * 打一张牌时先后那一排里的一样：赞助商的触发（"sponsor:247"）、赞助商打出时的效果（"effect"）、观测塔（"tower"）、
 * 珊瑚礁效果（"reef:529"，M7-2）。
 * 牌先当作已经放进动物园（实际结算时也是放进去以后才做这些）
 */
export function previewPlayItem(state: GameState, seat: Seat, card: CardId, item: string): EffectPreview {
    if (item === "tower") return { gains: [{ type: "gain", seat, what: "appeal", amount: TOWER_APPEAL, why: "观测塔" }], decisions: [], draws: 0, displayTakes: 0 };
    const s = clone(state);
    const p = s.players[seat];
    if (animalById(card) !== undefined && !p.animals.some((a) => a.card === card)) p.animals.push({ card, housing: "standard", tokens: 0 });
    if (sponsorById(card) !== undefined && !p.sponsors.includes(card)) p.sponsors.push(card);
    const before = s.pending.length;
    const events: GameEvent[] = [];
    if (item.startsWith("sponsor:")) runTriggerItem(s, seat, item.slice("sponsor:".length), card, events);
    else if (item === "effect") runOnPlay(s, seat, card, events);
    else if (item.startsWith("reef:")) runReefEffect(s, seat, item.slice("reef:".length), events);
    return result(s, events, before, 0, 0);
}

/** 休息收入的一样（"money" / "left:3" / "sponsor:231"） */
export function previewIncomeItem(state: GameState, seat: Seat, item: string): EffectPreview {
    const s = clone(state);
    const before = s.pending.length;
    const [display, draw] = [s.board.breakDisplayQueue.length, s.board.breakDrawQueue.length];
    const events: GameEvent[] = [];
    runIncomeItem(s, seat, item, events);
    return result(s, events, before, s.board.breakDrawQueue.length - draw, s.board.breakDisplayQueue.length - display);
}

function result(s: GameState, events: GameEvent[], before: number, queuedDraws: number, displayTakes: number): EffectPreview {
    const draws = events.filter((e) => e.type === "drewCards").reduce((n, e) => n + (e.type === "drewCards" ? e.cards.length : 0), 0);
    return {
        gains: merge(events.filter((e): e is Gain => e.type === "gain")),
        decisions: s.pending.slice(before),
        draws: draws + queuedDraws,
        displayTakes,
    };
}

// 打出时的赞助商（M5-4）：
//  201 科学实验室 / 254 动物园学校：从牌库抽 1 张，或者从声望范围拿 1 张（和 201 的收入一样的决定）
//  207 基础研究：每 2 种不同的大洲 / 类目图标 +1 保护点；每 +1，别人各 2 元
//  216 天才沟通者：多 1 个协会工人（和保护点轨上拿工人一样，工人格上的奖励照拿）
//  222 公开专利：每个研究图标 +1 保护点（最多 3）；每 +1，别人各 2 元
//  258 本地海鸟 / 259 本地蜥蜴：每个相连的水域 / 岩石格 +1 吸引力
//  260 本地农场动物：每个相连的、没建筑的边界格 +1 吸引力
//  264 散养新世界猴：每个相连的、有放置奖励的格子 +1 吸引力
// "相连的"（12-18 00:10 定的）：没被盖住、挨着你的建筑。被你的建筑盖住的格子既不算相连也不算孤立（12-18 01:59 定的）；
// "孤立的"（终局那一半 M5-5 用）：没被盖住、也不挨着你的建筑
import { activateWorker } from "../../bonuses.js";
import type { Tag } from "../../content/index.js";
import { reputationRange } from "../../display.js";
import { neighbors, type HexId } from "../../hex.js";
import { ANIMAL_CATEGORIES, CONTINENT_TAGS, iconCount } from "../../icons.js";
import { gainAppeal, gainConservation, gainMoney } from "../../resources.js";
import type { GameState, PlayerState, Seat } from "../../types.js";
import { coveredHexes, isBorder, mapHexes } from "../../zoo.js";
import type { MapHex } from "../../content/maps/index.js";
import { sponsorWhy, type SponsorContext, type SponsorEffect } from "./types.js";

/** 基础研究、公开专利：每 +1 保护点，别人各拿几元 */
export const RESEARCH_OTHERS_MONEY = 2;
/** 公开专利最多几个保护点 */
export const PATENTS_MAX = 3;

const KINDS: readonly Tag[] = [...CONTINENT_TAGS, ...ANIMAL_CATEGORIES];

/** 动物园里有几种不同的大洲、类目图标 */
export const distinctKinds = (p: PlayerState) => KINDS.filter((t) => iconCount(p, t) > 0).length;

/** 满足 pred、没被盖住的格子：挨着你建筑的（"相连的"）和不挨着的（"孤立的"）；盖住的两边都不算（12-18 01:59） */
export function splitHexes(p: PlayerState, pred: (id: HexId, h: MapHex) => boolean): { connected: HexId[]; isolated: HexId[] } {
    const covered = coveredHexes(p);
    const connected: HexId[] = [];
    const isolated: HexId[] = [];
    for (const [id, h] of mapHexes(p)) {
        if (!pred(id, h) || covered.has(id)) continue;
        (neighbors(id).some((n) => covered.has(n)) ? connected : isolated).push(id);
    }
    return { connected, isolated };
}

/** "相连的"格子 */
export const connectedHexes = (p: PlayerState, pred: (id: HexId, h: MapHex) => boolean): HexId[] => splitHexes(p, pred).connected;

/** 本地海鸟、本地蜥蜴、本地农场动物、散养新世界猴：打出时拿几个吸引力 */
export function nativeAppeal(p: PlayerState, card: string): number {
    switch (card) {
        case "258":
            return connectedHexes(p, (_, h) => h.terrain === "water").length;
        case "259":
            return connectedHexes(p, (_, h) => h.terrain === "rock").length;
        case "260":
            return connectedHexes(p, (id, h) => h.terrain !== "water" && h.terrain !== "rock" && isBorder(p, id)).length;
        case "264":
            return connectedHexes(p, (_, h) => h.bonus !== undefined).length;
        default:
            return 0;
    }
}

/** 拿保护点，别人每个保护点各 2 元 */
function conservationAndOthers(ctx: SponsorContext, cp: number) {
    if (cp <= 0) return;
    const why = sponsorWhy(ctx.card);
    gainConservation(ctx.state, ctx.owner, cp, why, ctx.events);
    ctx.state.players.forEach((_, s) => s !== ctx.owner && gainMoney(ctx.state, s as Seat, cp * RESEARCH_OTHERS_MONEY, why, ctx.events));
}

/** 从牌库抽 1 张或者从声望范围拿 1 张 */
export function queueDrawOne(state: GameState, seat: Seat) {
    state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "drawCards", remaining: 1, range: reputationRange(state, seat), thenDiscard: 0 });
}

const native = (card: string): SponsorEffect => ({
    covers: ["immediate"],
    onPlay: ({ state, owner, events }) => {
        const n = nativeAppeal(state.players[owner], card);
        if (n > 0) gainAppeal(state, owner, n, sponsorWhy(card), events);
    },
});

export const IMMEDIATE_EFFECTS: Record<string, SponsorEffect> = {
    "201": { covers: ["immediate"], onPlay: ({ state, owner }) => queueDrawOne(state, owner) },
    "254": { covers: ["immediate"], onPlay: ({ state, owner }) => queueDrawOne(state, owner) },
    "207": { covers: ["immediate"], onPlay: (ctx) => conservationAndOthers(ctx, Math.floor(distinctKinds(ctx.state.players[ctx.owner]) / 2)) },
    "216": { covers: ["immediate"], onPlay: ({ state, owner, card, events }) => activateWorker(state, owner, sponsorWhy(card), events) },
    "222": { covers: ["immediate"], onPlay: (ctx) => conservationAndOthers(ctx, Math.min(PATENTS_MAX, iconCount(ctx.state.players[ctx.owner], "science"))) },
    "258": native("258"),
    "259": native("259"),
    "260": native("260"),
    "264": native("264"),
};

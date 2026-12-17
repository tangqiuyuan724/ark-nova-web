// 终局自动计分（M5-5）：11 张基础版终局计分卡 + 14 张赞助商的终局效果。
// 都按游戏结束时（弃完终局计分卡以后、加分之前）的动物园算；先把每个人的都算出来，再一起加上。
//
// 终局计分卡（档位用 E神数据里的 scoreArray，就是现在卡面印的；数到某档就拿那档的保护点，每张最多 4）：
//  001 大型动物园：≥ 4 格的动物几只          002 小型动物园：≤ 2 格的动物几只
//  003 研究动物园：研究图标几个              004 建筑动物园：下面四条，每条 1 个
//  005 保护动物园：支持过几次保护项目        006 自然主义动物园：空着的能建造的格子几个
//  007 人气动物园：声望                      008 赞助动物园：打出的赞助商牌几张
//  009 多样物种动物园：每种动物类目图标比右手边的人（行动顺序在你前一个的人）多，+1，最多 4
//  010 攀岩公园：岩石图标几个                011 水上乐园：水域图标几个
// 004 的四条：所有水域格都相连、所有岩石格都相连、所有边界格都盖住了、整张地图都盖住了
//   "都相连"：没被盖住的那种格子都挨着你的建筑（盖住的不算，12-18 01:59）；"边界格""地图"只算能建造的格子（水域、岩石盖不了）
//
// 赞助商：
//  201 科学实验室：研究图标 3 / 6 个 → 1 / 2 保护点
//  208 科学图书馆、261 野生动物学家：5 种不同的动物类目图标 → 1 保护点
//  215 全球繁育计划、218 育种计划：支持过 5 次保护项目 → 1 保护点
//  225 检疫实验室、226 国际事务官：5 种不同的大洲图标 → 1 保护点
//  241 水文学家 / 242 地质学家：所有水域 / 岩石格都相连 → 1 保护点
//  257 侧门：整张地图都盖住了 → +5 吸引力
//  258 本地海鸟 / 259 本地蜥蜴 / 264 散养新世界猴：每 2 个孤立的水域 / 岩石 / 有放置奖励的格子 → 1 保护点
//      "孤立"：没被盖住、也不挨着你的建筑（盖住的既不算相连也不算孤立）
//  260 本地农场动物：没建筑的能建造的格子连成的每一片，每 6 格 → 1 保护点
import { animalById, END_GAMES } from "./content/index.js";
import type { MapHex } from "./content/maps/index.js";
import { splitHexes } from "./effects/sponsors/immediate.js";
import { neighbors, type HexId } from "./hex.js";
import { ANIMAL_CATEGORIES, CONTINENT_TAGS, iconCount } from "./icons.js";
import type { FinalScoreItem, GameState, PlayerState, Seat } from "./types.js";
import { coveredHexes, isBorder, mapHexes } from "./zoo.js";

/** 终局计分卡每张最多给几个保护点（规则书第 19 页） */
export const FINAL_SCORING_MAX_PER_CARD = 4;

const buildable = (h: MapHex) => h.terrain !== "water" && h.terrain !== "rock";

/** 满足 pred 的格子都相连了吗：没有孤立的（盖住的不算，一个都没有也算） */
const allConnected = (p: PlayerState, pred: (h: MapHex) => boolean): boolean => splitHexes(p, (_, h) => pred(h)).isolated.length === 0;

/** 满足 pred 的孤立格子几个 */
const isolatedHexes = (p: PlayerState, pred: (h: MapHex) => boolean): number => splitHexes(p, (_, h) => pred(h)).isolated.length;

/** 空着的能建造的格子 */
function emptyBuildable(p: PlayerState): HexId[] {
    const covered = coveredHexes(p);
    return [...mapHexes(p)].filter(([id, h]) => buildable(h) && !covered.has(id)).map(([id]) => id);
}

/** 空着的能建造的格子连成的一片片，每片几格 */
export function emptyRegions(p: PlayerState): number[] {
    const left = new Set(emptyBuildable(p));
    const sizes: number[] = [];
    for (const start of [...left]) {
        if (!left.has(start)) continue;
        let n = 0;
        const stack = [start];
        left.delete(start);
        while (stack.length > 0) {
            const h = stack.pop()!;
            n++;
            for (const x of neighbors(h)) if (left.has(x)) (left.delete(x), stack.push(x));
        }
        sizes.push(n);
    }
    return sizes;
}

/** 建筑动物园的四条 */
export function architectureChecks(p: PlayerState): [water: boolean, rock: boolean, border: boolean, full: boolean] {
    const covered = coveredHexes(p);
    const map = [...mapHexes(p)];
    return [
        allConnected(p, (h) => h.terrain === "water"),
        allConnected(p, (h) => h.terrain === "rock"),
        map.every(([id, h]) => !buildable(h) || !isBorder(p, id) || covered.has(id)),
        map.every(([id, h]) => !buildable(h) || covered.has(id)),
    ];
}

const kinds = (p: PlayerState, tags: readonly string[]) => tags.filter((t) => iconCount(p, t as never) > 0).length;

/** 右手边的人：行动顺序在你前一个的人（12-18 00:10 定的） */
export function rightHand(state: GameState, seat: Seat): Seat {
    const o = state.turnOrder;
    return o[(o.indexOf(seat) - 1 + o.length) % o.length];
}

/** 数到 count 时这张终局计分卡给几个保护点 */
export function tierPoints(card: string, count: number): number {
    const c = END_GAMES.find((e) => e.id === card);
    let cp = 0;
    for (const t of c?.scoreArray ?? []) if (typeof t.requirement === "number" && count >= t.requirement) cp = Math.max(cp, t.conservationPoint);
    return Math.min(cp, FINAL_SCORING_MAX_PER_CARD);
}

/** 一张终局计分卡：数到几、拿几个保护点 */
export function scoreFinalCard(state: GameState, seat: Seat, card: string): FinalScoreItem {
    const p = state.players[seat];
    const tiered = (count: number): FinalScoreItem => ({ source: card, kind: "final", count, conservation: tierPoints(card, count), appeal: 0 });
    switch (card) {
        case "001":
            return tiered(p.animals.filter((a) => animalById(a.card)!.size >= 4).length);
        case "002":
            return tiered(p.animals.filter((a) => animalById(a.card)!.size <= 2).length);
        case "003":
            return tiered(iconCount(p, "science"));
        case "004": {
            const checks = architectureChecks(p);
            const n = checks.filter(Boolean).length;
            return { source: card, kind: "final", count: n, checks, conservation: n, appeal: 0 };
        }
        case "005":
            return tiered(p.leftTaken.length);
        case "006":
            return tiered(emptyBuildable(p).length);
        case "007":
            return tiered(p.reputation);
        case "008":
            return tiered(p.sponsors.length);
        case "009": {
            const other = state.players[rightHand(state, seat)];
            const n = other.seat === seat ? 0 : ANIMAL_CATEGORIES.filter((t) => iconCount(p, t) > iconCount(other, t)).length;
            return { source: card, kind: "final", count: n, conservation: Math.min(n, FINAL_SCORING_MAX_PER_CARD), appeal: 0 };
        }
        case "010":
            return tiered(iconCount(p, "rock"));
        case "011":
            return tiered(iconCount(p, "water"));
        default:
            return { source: card, kind: "final", count: 0, conservation: 0, appeal: 0 };
    }
}

/** 一张赞助商的终局效果；没有终局效果的是 null */
export function scoreSponsorEnd(p: PlayerState, card: string): FinalScoreItem | null {
    const item = (count: number, conservation: number, appeal = 0): FinalScoreItem => ({ source: card, kind: "sponsor", count, conservation, appeal });
    switch (card) {
        case "201": {
            const n = iconCount(p, "science");
            return item(n, n >= 6 ? 2 : n >= 3 ? 1 : 0);
        }
        case "208":
        case "261": {
            const n = kinds(p, ANIMAL_CATEGORIES);
            return item(n, n >= 5 ? 1 : 0);
        }
        case "215":
        case "218":
            return item(p.leftTaken.length, p.leftTaken.length >= 5 ? 1 : 0);
        case "225":
        case "226": {
            const n = kinds(p, CONTINENT_TAGS);
            return item(n, n >= 5 ? 1 : 0);
        }
        case "241":
        case "242": {
            const ok = allConnected(p, (h) => h.terrain === (card === "241" ? "water" : "rock"));
            return item(ok ? 1 : 0, ok ? 1 : 0);
        }
        case "257": {
            const ok = architectureChecks(p)[3];
            return item(ok ? 1 : 0, 0, ok ? 5 : 0);
        }
        case "258":
        case "259":
        case "264": {
            const pred = card === "258" ? (h: MapHex) => h.terrain === "water" : card === "259" ? (h: MapHex) => h.terrain === "rock" : (h: MapHex) => h.bonus !== undefined;
            const n = isolatedHexes(p, pred);
            return item(n, Math.floor(n / 2));
        }
        case "260": {
            const groups = emptyRegions(p).reduce((s, r) => s + Math.floor(r / 6), 0);
            return item(groups, groups);
        }
        default:
            return null;
    }
}

/** 一个人终局要加的每一项：终局计分卡在前，赞助商按打出的先后 */
export function finalBreakdown(state: GameState, seat: Seat): FinalScoreItem[] {
    const p = state.players[seat];
    const out = p.finalScoring.map((c) => scoreFinalCard(state, seat, c));
    for (const id of p.sponsors) {
        const it = scoreSponsorEnd(p, id);
        if (it) out.push(it);
    }
    return out;
}

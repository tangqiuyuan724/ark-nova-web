// 终局自动计分（M5-5）：11 张基础版终局计分卡 + 30 张赞助商的终局效果。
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
// 海洋世界的终局计分卡（M7-3，档位照 E神数据）：
//  012 设计动物园：动物园里不同形状的建筑几种（转过、翻过一样的算一种；贩售亭、休憩亭、1 格饲养区都是 1 格，算一种）
//  013 专门栖息地动物园：挑一种你没支持过那种基础保护项目的大洲，数那种图标（自动挑最多的）
//  014 专门物种动物园：同上，动物类目
//  015 野餐区：贩售亭 + 休憩亭几套（不用挨着）
//  016 无障碍动物园：动物园里的牌上一共几个打出条件
//  017 国际动物园：每种大洲图标比右手边的人多，+1（你的伙伴动物园上的图标算两个），最多 4
//
// 赞助商：
//  201 科学实验室：研究图标 3 / 6 个 → 1 / 2 保护点
//  208 科学图书馆、261 导游学校参观：5 种不同的动物类目图标 → 1 保护点
//  215 全球繁育计划、218 育种计划：支持过 5 次保护项目 → 1 保护点
//  225 检疫实验室、226 国际事务官：5 种不同的大洲图标 → 1 保护点
//  241 水文学家 / 242 地质学家：所有水域 / 岩石格都相连 → 1 保护点
//  257 侧门：整张地图都盖住了 → +5 吸引力
//  258 本地海鸟 / 259 本地蜥蜴 / 264 散养新世界猴：每 2 个孤立的水域 / 岩石 / 有放置奖励的格子 → 1 保护点
//      "孤立"：没被盖住、也不挨着你的建筑（盖住的既不算相连也不算孤立）
//  260 本地农场动物：没建筑的能建造的格子连成的每一片，每 6 格 → 1 保护点
// 卡面棕框（⌛）里有、E神说明里没写的（12-18 02:40 核对，你 02:44 确认；见《核对-赞助商卡面和效果》）：
//  203 兽医、209 技术研究所：3 所大学 → 1 保护点       210 美洲专家：5 个贩售亭 → 1 保护点
//  211 欧洲专家：5 个 1 格饲养区 → 1 保护点            214 非洲专家：每个 X 标记 1 吸引力
//  216 天才沟通者、220 联邦资助金：声望 ≥ 9 → 1 保护点  217 工程师：地图盖满 → 5 吸引力
//  219 综合研究员：每一对水域图标 + 岩石图标 2 吸引力，最多 3 对
//  221 考古学家：边界格都盖住了 → 1 保护点
//  243 狐獴窝 / 244 企鹅池 / 247 狒狒岩：食草 / 鸟 / 灵长图标 ≥ 6 → 1 保护点
//  245 水族馆 / 246 空中索道：水域 / 岩石图标 ≥ 6 → 1 保护点
//  251 北极熊馆：熊图标 3 / 6 个 → 1 / 2 保护点
import { animalById, END_GAMES, projectById, sponsorById } from "./content/index.js";
import type { MapHex } from "./content/maps/index.js";
import { splitHexes } from "./effects/sponsors/immediate.js";
import { ARCADE_END_APPEAL } from "./effects/sponsors/promo.js";
import { neighbors, orientations, type HexId } from "./hex.js";
import { BUILDINGS, isAquarium } from "./buildings.js";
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
        case "012":
            return tiered(new Set(p.buildings.map((b) => shapeKey(b.type))).size);
        case "013":
            return tiered(Math.max(0, ...unsupportedBase(state, seat, CONTINENT_TAGS).map((t) => iconCount(p, t))));
        case "014":
            return tiered(Math.max(0, ...unsupportedBase(state, seat, ANIMAL_CATEGORIES).map((t) => iconCount(p, t))));
        case "015":
            return tiered(Math.min(p.buildings.filter((b) => b.type === "kiosk").length, p.buildings.filter((b) => b.type === "pavilion").length));
        case "016":
            return tiered(conditionCount(p));
        case "017": {
            const other = state.players[rightHand(state, seat)];
            const mine = (t: (typeof CONTINENT_TAGS)[number]) => iconCount(p, t) + p.partnerZoos.filter((c) => c === t).length;
            const n = other.seat === seat ? 0 : CONTINENT_TAGS.filter((t) => mine(t) > iconCount(other, t)).length;
            return { source: card, kind: "final", count: n, conservation: Math.min(n, FINAL_SCORING_MAX_PER_CARD), appeal: 0 };
        }
        default:
            return { source: card, kind: "final", count: 0, conservation: 0, appeal: 0 };
    }
}

/** 建筑的形状：转过、翻过一样的算同一种（设计动物园 012） */
const shapeKey = (type: keyof typeof BUILDINGS): string => orientations(BUILDINGS[type].shape, true).sort()[0];

/** 这几种图标里，seat 没支持过那种基础保护项目的（专门栖息地 / 专门物种动物园 013、014） */
function unsupportedBase<T extends string>(state: GameState, seat: Seat, tags: readonly T[]): T[] {
    const supported = new Set<string>();
    for (const pr of [...state.board.projects, ...state.board.baseProjects]) {
        const card = projectById(pr.card);
        if (card?.type === "Base" && pr.tokens.includes(seat)) supported.add(card.tag);
    }
    return tags.filter((t) => !supported.has(t));
}

/** 动物园里的牌（动物、赞助商）上一共几个打出条件（无障碍动物园 016）。岩石、水域是饲养区要求，不是条件 */
export function conditionCount(p: PlayerState): number {
    const animals = p.animals.reduce((s, a) => s + (animalById(a.card)?.requirements?.length ?? 0), 0);
    return animals + p.sponsors.reduce((s, id) => s + (sponsorById(id)?.requirements?.length ?? 0), 0);
}

/** 挨着至少 3 个空的能建造格子的贩售亭几个（农场猫 267） */
export function lonelyKiosks(p: PlayerState): number {
    const covered = coveredHexes(p);
    const map = mapHexes(p);
    return p.buildings.filter((b) => b.type === "kiosk" && neighbors(b.hexes[0]).filter((n) => {
        const h = map.get(n);
        return h !== undefined && buildable(h) && !covered.has(n);
    }).length >= 3).length;
}

/** 农场猫终局最多几个保护点 */
export const FARM_CAT_END_MAX = 3;

/** 终局给吸引力的赞助商（其余给保护点；桌上牌右边的牌子用吸引力图标） */
export const SPONSOR_END_APPEAL: readonly string[] = ["214", "217", "219", "257", "281", "269", "274", "279", "280"];

/** 澳洲会议：育儿袋里每张 1 吸引力，最多几个 */
export const POUCH_END_MAX = 5;
/** 海底隧道：挨着 1 / 2 个水族馆几个吸引力 */
export const TUNNEL_APPEAL = [0, 3, 5];
/** 吉祥物雕像：吸引力比你高的每个人几个吸引力 */
export const MASCOT_END_APPEAL = 2;

/** 一张赞助商的终局效果；没有终局效果的是 null */
export function scoreSponsorEnd(p: PlayerState, card: string, state?: GameState): FinalScoreItem | null {
    const item = (count: number, conservation: number, appeal = 0): FinalScoreItem => ({ source: card, kind: "sponsor", count, conservation, appeal });
    switch (card) {
        case "281": {
            // 游戏厅（推广牌）：吸引力比你少的每个人 +2 吸引力；要看别人，没给局面就不算
            if (state === undefined) return null;
            const n = state.players.filter((q) => q.seat !== p.seat && q.appeal < p.appeal).length;
            return item(n, 0, n * ARCADE_END_APPEAL);
        }
        // 海洋世界（M7-3）
        case "265": {
            const n = p.buildings.filter((b) => b.type === "kiosk").length;
            return item(n, n >= 5 ? 1 : 0);
        }
        case "267": {
            const n = lonelyKiosks(p);
            return item(n, Math.min(n, FARM_CAT_END_MAX));
        }
        case "268": {
            const n = p.donations ?? 0;
            return item(n, n >= 3 ? 1 : 0);
        }
        case "269": {
            const n = p.animals.reduce((s, a) => s + (a.under?.length ?? 0), 0);
            return item(n, 0, Math.min(n, POUCH_END_MAX));
        }
        case "271": {
            const covered = coveredHexes(p);
            const ok = [...mapHexes(p)].every(([id, h]) => h.bonus === undefined || covered.has(id));
            return item(ok ? 1 : 0, ok ? 1 : 0);
        }
        case "272": {
            const ok = architectureChecks(p)[2];
            return item(ok ? 1 : 0, ok ? 1 : 0);
        }
        case "279": {
            const tunnel = p.buildings.find((b) => b.type === "unique279");
            const n = tunnel === undefined ? 0 : p.buildings.filter((b) => isAquarium(b.type) && b.hexes.some((h) => tunnel.hexes.some((t) => neighbors(t).includes(h)))).length;
            return item(n, 0, TUNNEL_APPEAL[Math.min(n, 2)]);
        }
        case "280": {
            const ok = architectureChecks(p)[3];
            return item(ok ? 1 : 0, 0, ok ? 5 : 0);
        }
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
        case "257":
        case "217": {
            const ok = architectureChecks(p)[3];
            return item(ok ? 1 : 0, 0, ok ? 5 : 0);
        }
        case "203":
        case "209":
            return item(p.universities.length, p.universities.length >= 3 ? 1 : 0);
        case "210": {
            const n = p.buildings.filter((b) => b.type === "kiosk").length;
            return item(n, n >= 5 ? 1 : 0);
        }
        case "211": {
            const n = p.buildings.filter((b) => b.type === "enclosure1").length;
            return item(n, n >= 5 ? 1 : 0);
        }
        case "214":
            return item(p.xTokens, 0, p.xTokens);
        case "216":
        case "220":
            return item(p.reputation, p.reputation >= 9 ? 1 : 0);
        case "219": {
            const pairs = Math.min(iconCount(p, "water"), iconCount(p, "rock"), 3);
            return item(pairs, 0, 2 * pairs);
        }
        case "221": {
            const ok = architectureChecks(p)[2];
            return item(ok ? 1 : 0, ok ? 1 : 0);
        }
        case "243":
        case "244":
        case "245":
        case "246":
        case "247": {
            const tag = ({ "243": "herbivore", "244": "bird", "245": "water", "246": "rock", "247": "primate" } as const)[card];
            const n = iconCount(p, tag);
            return item(n, n >= 6 ? 1 : 0);
        }
        case "251": {
            const n = iconCount(p, "bear");
            return item(n, n >= 6 ? 2 : n >= 3 ? 1 : 0);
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

/** 一个人终局要加的每一项：终局计分卡在前，赞助商按打出的先后；吉祥物雕像（274）排最后 */
export function finalBreakdown(state: GameState, seat: Seat): FinalScoreItem[] {
    const p = state.players[seat];
    const out = baseBreakdown(state, seat);
    // 吉祥物雕像（274，M7-3）："最后算"：大家别的终局分都加上以后，吸引力比你高的每个人 +2
    if (p.sponsors.includes("274")) {
        const after = (q: PlayerState) => q.appeal + baseBreakdown(state, q.seat).reduce((s, i) => s + i.appeal, 0);
        const mine = after(p);
        const n = state.players.filter((q) => q.seat !== seat && after(q) > mine).length;
        out.push({ source: "274", kind: "sponsor", count: n, conservation: 0, appeal: n * MASCOT_END_APPEAL });
    }
    return out;
}

/** 吉祥物雕像以外的终局分。游戏厅（281）牌上写"此效果最先结算"：排在最前面，按终局开始时的吸引力比 */
function baseBreakdown(state: GameState, seat: Seat): FinalScoreItem[] {
    const p = state.players[seat];
    const arcade = p.sponsors.includes("281") ? [scoreSponsorEnd(p, "281", state)!] : [];
    const out = [...arcade, ...p.finalScoring.map((c) => scoreFinalCard(state, seat, c))];
    for (const id of p.sponsors) {
        if (id === "281" || id === "274") continue;
        const it = scoreSponsorEnd(p, id, state);
        if (it) out.push(it);
    }
    return out;
}

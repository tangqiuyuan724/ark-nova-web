// 地图的特殊能力。观测塔、户外营地放在 animals.ts / zoo.ts 里（翻饲养区、算饲养区多大），这里是别的：
//  - 商业港口（地图 4，M5-6）：港口连上以后（地图数据 harbor 那几格上有你的建筑；12-18 你定的：只有 (0,5)），
//    自己回合里每回合 1 次，随时可以弃 1 张手牌换 3 元：行动前、行动中、行动后都行；休息里、别人回合里不行
//  - 主题餐厅（地图 5，M5-7）：收入时挨着餐厅的每个被盖住的格子 1 元（什么建筑、饲养区有没有动物都不管）
//  - 研究院（地图 6）：连上以后（只有 (0,5)，12-18 你定的）打动物可以少 1 个条件（岩石、水域不算条件，本来就不能少）
//  - 冰淇淋甜品店（地图 7）：印着贩售亭图标的 3 格都被盖住（任何建筑都算，12-18 你定的）以后，收入时每个贩售亭多 1 元
//  - 好莱坞山（地图 8）：每盖一个 H 格，从牌库一张张翻，第一张赞助商牌进手牌，别的弃掉（不算放置奖励，考古学家不管）；
//    H 都盖住以后，打赞助商牌等级 −1
import { discardFromHand } from "./cardsAction.js";
import { sponsorById } from "./content/index.js";
import { zooMap } from "./content/maps/index.js";
import { drawableCount, drawFromDeck } from "./deck.js";
import { neighbors, type HexId } from "./hex.js";
import { gainMoney } from "./resources.js";
import type { CardId, GameEvent, GameState, PlayerState, RuleError, Seat } from "./types.js";
import { coveredHexes, mapHexes } from "./zoo.js";

export const HARBOR_MONEY = 3;

/** 港口连上了没有（不是地图 4 就是 false） */
export function harborConnected(p: PlayerState): boolean {
    const harbor = zooMap(p.map).harbor;
    if (harbor === undefined) return false;
    const covered = coveredHexes(p);
    return harbor.some((h) => covered.has(h));
}

export function validateHarbor(state: GameState, seat: Seat, card: CardId): RuleError | null {
    if (state.phase !== "actions") return "wrong-phase";
    if (state.turn !== seat) return "not-your-turn";
    const p = state.players[seat];
    if (!harborConnected(p)) return "harbor-not-connected";
    if (state.harborUsed) return "harbor-used";
    if (!p.hand.includes(card)) return "not-in-hand";
    return null;
}

export function applyHarbor(state: GameState, seat: Seat, card: CardId): GameEvent[] {
    const events: GameEvent[] = [];
    discardFromHand(state, seat, [card], events);
    gainMoney(state, seat, HARBOR_MONEY, "商业港口", events);
    state.harborUsed = true;
    return events;
}

// ---------- 研究院（地图 6） ----------

/** 研究院连上了没有（不是地图 6 就是 false） */
export function instituteConnected(p: PlayerState): boolean {
    const hexes = zooMap(p.map).institute;
    if (hexes === undefined) return false;
    const covered = coveredHexes(p);
    return hexes.some((h) => covered.has(h));
}

// ---------- 收入：主题餐厅（地图 5）、冰淇淋甜品店（地图 7） ----------

export const RESTAURANT_MONEY = 1;
export const ICE_CREAM_MONEY = 1;
/** 冰淇淋甜品店盖住印的贩售亭，免费放一个贩售亭（排的决定用这个关键词） */
export const ICE_CREAM_KEYWORD = "MAP_ICE_CREAM";

/** 主题餐厅：挨着餐厅的格子里被盖住的有几格，每格 1 元 */
export function restaurantIncome(p: PlayerState): number {
    const map = mapHexes(p);
    const covered = coveredHexes(p);
    const around = new Set<HexId>();
    for (const [id, h] of map) if (h.feature === "restaurant") for (const n of neighbors(id)) around.add(n);
    return [...around].filter((h) => covered.has(h)).length * RESTAURANT_MONEY;
}

/** 冰淇淋甜品店的 3 格是不是都盖住了 */
export function iceCreamDone(p: PlayerState): boolean {
    const spots = zooMap(p.map).iceCream;
    if (spots === undefined) return false;
    const covered = coveredHexes(p);
    return spots.every((h) => covered.has(h));
}

/** 冰淇淋甜品店：都盖住以后每个贩售亭多 1 元 */
export function iceCreamIncome(p: PlayerState): number {
    return iceCreamDone(p) ? p.buildings.filter((b) => b.type === "kiosk").length * ICE_CREAM_MONEY : 0;
}

/** 地图带来的收入（餐厅、冰淇淋），休息第 ⑤ 步和贩售亭一起拿 */
export const mapIncome = (p: PlayerState) => restaurantIncome(p) + iceCreamIncome(p);

// ---------- 好莱坞山（地图 8） ----------

/** H 格是不是都盖住了 */
export function hollywoodDone(p: PlayerState): boolean {
    const h = zooMap(p.map).hollywood;
    if (h === undefined) return false;
    const covered = coveredHexes(p);
    return h.every((x) => covered.has(x));
}

/** 打这张赞助商牌算几级：好莱坞山的 H 都盖住了 −1（最低 0） */
export function sponsorLevel(p: PlayerState, card: CardId): number {
    const strength = sponsorById(card)!.strength;
    return Math.max(0, strength - (hollywoodDone(p) ? 1 : 0));
}

export const HOLLYWOOD_KEYWORD = "HOLLYWOOD";

/** 刚盖住的格子里有几个 H：每个从牌库一张张翻，第一张赞助商进手牌，别的翻完一起弃掉 */
export function coverHollywood(state: GameState, seat: Seat, hexes: readonly HexId[], events: GameEvent[]) {
    const h = zooMap(state.players[seat].map).hollywood;
    if (h === undefined) return;
    for (const id of hexes) if (h.includes(id)) revealUntil(state, seat, (c) => sponsorById(c) !== undefined, "map", HOLLYWOOD_KEYWORD, events);
}

/**
 * 从牌库一张张翻，翻到第一张 wanted 的进 seat 的手牌，前面翻的都弃掉（好莱坞山、推销团队 282）。大家都看得到翻出来的。
 * 最多翻到牌库、弃牌堆都翻过一遍（翻出来的这时还没进弃牌堆，不会再翻到）
 */
export function revealUntil(
    state: GameState,
    seat: Seat,
    wanted: (card: CardId) => boolean,
    source: CardId,
    keyword: string,
    events: GameEvent[],
    /** 没要的放哪：弃牌堆，或者塞回牌库底（猴群，M7-2） */
    rest: "discard" | "bottom" = "discard",
    /** 找到并拿进手牌的那一张是否对所有人公开（物种大学） */
    publicFound = false,
) {
    // 造建筑的检查在轻拷贝上试走（clone.ts 的 scratchFor：版图里的数组和原局面共用），换成新数组再改，不动到原局面
    state.board.deck = [...state.board.deck];
    state.board.discard = [...state.board.discard];
    const revealed: CardId[] = [];
    let found: CardId | null = null;
    for (let left = rest === "bottom" ? state.board.deck.length + state.board.discard.length : drawableCount(state); left > 0 && found === null; left--) {
        const [c] = drawFromDeck(state, 1, events);
        if (c === undefined) break;
        if (wanted(c)) found = c;
        else revealed.push(c);
    }
    // 翻了哪几张默认只有自己看得到；物种大学拿进手牌的那张（publicFound）对所有人公开
    events.push({
        type: "lookedAtCards",
        seat,
        card: source,
        keyword,
        cards: found ? [...revealed, found] : [...revealed],
        from: "deck",
        privateTo: seat,
        until: { found: found !== null, ...(rest === "bottom" ? { bottom: true } : {}), ...(publicFound ? { publicFound: true } : {}) },
    });
    if (rest === "bottom") state.board.deck.push(...revealed);
    else state.board.discard.push(...revealed);
    if (found !== null) {
        state.players[seat].hand.push(found);
        events.push({ type: "drewCards", seat, cards: [found], privateTo: seat });
    }
}

// 建造行动（规则书第 10 页）。
//  - 建造 I：造 1 个建筑，面积 ≤ 强度
//  - 建造 II：造 1 个或多个不同的建筑，面积加起来 ≤ 强度；多了鸟禽馆、爬行馆；能盖要建造 II 的格子
//  - 每格 2 元，一个一个造、一个一个付钱；盖住放置奖励马上拿，再造下一个
//  - 休憩亭马上 +1 吸引力；盖满整张地图 +7 吸引力（一局一次）
//  - 造好爬行馆、鸟禽馆时，可以把已经在标准饲养区里、也能住那里的动物搬进去（只有这一次）：造完排一个"搬动物"的决定（M4-3-1），
//    见 animals.ts
import { MOVE_IN_BUILDINGS, movableInto } from "./animals.js";
import { BUILD_COST_PER_HEX, BUILDINGS, FULL_MAP_APPEAL } from "./buildings.js";
import { scratchFor } from "./clone.js";
import { MAP_SOURCE_CARD, takeMapBonus } from "./bonuses.js";
import { canPlaceAny } from "./effects/abilities/decisions/placeBuilding.js";
import { zooMap } from "./content/maps/index.js";
import { gainAppeal, gainMoney, gainXTokens } from "./resources.js";
import { owns } from "./effects/sponsors/rules.js";
import { neighbors } from "./hex.js";
import type { BuildingType } from "./buildings.js";
import type { MapBonus } from "./content/maps/index.js";
import { beginMainAction, endMainAction, isUpgraded, validateMainAction } from "./turn.js";
import type { BuildSpec, GameEvent, GameState, PlayerState, RuleError, Seat } from "./types.js";
import { coveredHexes, isBorder, isMapFull, mapHexes, validatePlacement } from "./zoo.js";
import { coverHollywood, ICE_CREAM_KEYWORD } from "./mapAbilities.js";

export function validateBuild(state: GameState, seat: Seat, x: number, builds: BuildSpec[]): RuleError | null {
    const err = validateMainAction(state, seat, x, "build");
    if (err !== null) return err;
    // 在拷贝上真的造一遍：钱是一个一个付的，前一个盖到的奖励可能给后一个付钱。
    // 造建筑只改自己（钱、建筑、声望、X 标记、工人、动物住处）和往待决定里加东西，用轻的拷贝就够
    const copy = scratchFor(state, seat);
    const strength = beginMainAction(copy, seat, "build", x, []);
    return runBuild(copy, seat, strength, builds, []);
}

export function applyBuild(state: GameState, seat: Seat, x: number, builds: BuildSpec[]): GameEvent[] {
    const events: GameEvent[] = [];
    const strength = beginMainAction(state, seat, "build", x, events);
    const err = runBuild(state, seat, strength, builds, events);
    if (err !== null) throw new Error(`不能造：${err}`);
    endMainAction(state, seat, "build");
    return events;
}

function runBuild(state: GameState, seat: Seat, strength: number, builds: BuildSpec[], events: GameEvent[]): RuleError | null {
    if (builds.length === 0) return "nothing-to-do";
    // 水族馆只有开了海洋世界才能造（M7-1）
    if (state.options.marine !== true && builds.some((b) => BUILDINGS[b.building]?.marine === true)) return "wrong-choice";
    const upgraded = isUpgraded(state, seat, "build");
    const p = state.players[seat];
    // 工程师（217，M5-3）：多造 1 个和这次某个一样的建筑（特殊饲养区除外），照常付钱，不占强度、不算建造 I 的那 1 个
    const extra = engineerExtra(p, builds);
    if (extra === "bad") return "same-building-twice";
    const counted = builds.length - (extra ? 1 : 0);
    if (!upgraded && counted > 1) return "too-many-buildings";
    if (builds.reduce((s, b) => s + BUILDINGS[b.building].size, 0) - (extra ? BUILDINGS[extra].size : 0) > strength) return "too-big";

    for (const b of builds) {
        const info = BUILDINGS[b.building];
        if (info === undefined || info.sponsor !== undefined) return "wrong-building";
        const placeErr = validatePlacement(p, b.building, b.hexes, upgraded);
        if (placeErr !== null) return placeErr;
        const cost = info.size * BUILD_COST_PER_HEX;
        if (p.money < cost) return "not-enough-money";
        p.money -= cost;
        p.buildings.push({ type: b.building, hexes: [...b.hexes], ...(info.standard ? { occupied: false } : {}) });
        events.push({ type: "built", seat, building: b.building, hexes: [...b.hexes], cost });
        afterBuilding(state, seat, b, events);
    }
    return null;
}

/**
 * 这次造的里有没有工程师多造的那 1 个（M5-3）：没有重复的是 null；有工程师、只重复了 1 个、不是特殊饲养区的，是那种建筑；
 * 别的重复都不行（"bad"）
 */
export function engineerExtra(p: PlayerState, builds: readonly BuildSpec[]): BuildingType | null | "bad" {
    const seen = new Set<BuildingType>();
    const dup: BuildingType[] = [];
    for (const b of builds) {
        if (seen.has(b.building)) dup.push(b.building);
        seen.add(b.building);
    }
    if (dup.length === 0) return null;
    if (dup.length > 1 || !owns(p, "217") || BUILDINGS[dup[0]].special || BUILDINGS[dup[0]].unique) return "bad";
    return dup[0];
}

/**
 * 造好一个建筑以后的事：休憩亭 +1 吸引力、放置奖励、盖满地图 +7；爬行馆、鸟禽馆有能搬进去的动物就排"搬动物"（M4-3-1）。
 * 独特建筑（M1-6）、手动结算里放建筑、动物能力免费放的也走这里
 */
export function afterBuilding(state: GameState, seat: Seat, b: BuildSpec, events: GameEvent[]) {
    const p = state.players[seat];
    if (b.building === "pavilion") {
        gainAppeal(state, seat, 1, "休憩亭", events);
        // 园艺师（276，M7-3）：造休憩亭拿 1 个 X 标记，每次行动最多 1 个
        if (owns(p, "276") && !p.gardenerUsed) {
            p.gardenerUsed = true;
            gainXTokens(state, seat, 1, "赞助商 276", events);
        }
    }
    if (MOVE_IN_BUILDINGS.includes(b.building)) {
        const placed = p.buildings.find((x) => x.type === b.building && x.hexes.join() === b.hexes.join());
        if (placed && movableInto(p, placed).length > 0) state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "moveIn", building: b.building, hexes: [...b.hexes] });
    }
    const map = mapHexes(p);
    // 改建（280，M7-3）：打出以后不再拿放置奖励；发掘现场（271）：放它时放置奖励拿两次
    const times = owns(p, "280") ? 0 : b.building === "unique271" ? 2 : 1;
    for (const id of times > 0 ? b.hexes : []) {
        const bonus = map.get(id)?.bonus;
        if (bonus === undefined) continue;
        for (let i = 0; i < times; i++) takeMapBonus(state, seat, bonus, b.building === "unique271" ? "放置奖励（发掘现场拿两次）" : "放置奖励", events);
        // 考古学家（221，M5-3）：地图边上格子的放置奖励，再拿 1 个别的没盖住的放置奖励（挑一种）
        if (owns(p, "221") && isBorder(p, id)) {
            const options = archaeologistOptions(p);
            if (options.length > 0) state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "archaeologist", options });
        }
    }
    // 好莱坞山（地图 8，M5-7）：盖住 H 格，翻牌库到第一张赞助商进手牌（不算放置奖励）
    coverHollywood(state, seat, b.hexes, events);
    // 冰淇淋甜品店（地图 7，12-18 17:11 你说的）：盖住地图上印的贩售亭，马上可以免费放一个贩售亭（照常的放法，可以不放）；
    // 盖住几个就排几个。放下去的贩售亭又盖住一个，接着再给一个
    const iceCream = zooMap(p.map).iceCream ?? [];
    for (const id of b.hexes) {
        if (!iceCream.includes(id) || !canPlaceAny(state, seat, ["kiosk"], false)) continue;
        state.pending.push({ id: `d${state.decisionSeq++}`, seat, card: MAP_SOURCE_CARD, keyword: ICE_CREAM_KEYWORD, kind: "placeBuilding", buildings: ["kiosk"], remaining: 1 });
    }
    // 水文学家（241）/ 地质学家（242）：每盖 1 格挨着水域 / 岩石的格子 1 元（M5-3）
    for (const [card, terrain] of [["241", "water"], ["242", "rock"]] as const) {
        if (!owns(p, card)) continue;
        const n = b.hexes.filter((id) => neighbors(id).some((nb) => map.get(nb)?.terrain === terrain)).length;
        if (n > 0) gainMoney(state, seat, n, `赞助商 ${card}`, events);
    }
    if (!p.fullMapBonus && isMapFull(p)) {
        p.fullMapBonus = true;
        gainAppeal(state, seat, FULL_MAP_APPEAL, "盖满整张地图", events);
    }
}

/** 考古学家能拿的：地图上还没盖住的放置奖励，每种一个（拿哪格结果都一样，M5-3） */
export function archaeologistOptions(p: PlayerState): MapBonus[] {
    const covered = coveredHexes(p);
    const out: MapBonus[] = [];
    for (const [id, h] of mapHexes(p)) if (h.bonus !== undefined && !covered.has(id) && !out.includes(h.bonus)) out.push(h.bonus);
    return out;
}

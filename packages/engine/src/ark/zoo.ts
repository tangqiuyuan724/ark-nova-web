// 动物园地图：格子、建筑能不能放（规则书第 10 页 BUILD）。
import { BUILDINGS, KIOSK_MIN_DISTANCE, type BuildingType } from "./buildings.js";
import { zooMap, type MapHex } from "./content/maps/index.js";
import { hexDistance, hexId, matchesShape, neighbors, placements, type HexId } from "./hex.js";
import type { PlacedBuilding, PlayerState, RuleError } from "./types.js";

const hexCache = new Map<string, Map<HexId, MapHex>>();

/** 地图的格子，按编号查。每张地图只建一次 */
export function mapHexes(p: PlayerState): Map<HexId, MapHex> {
    let m = hexCache.get(p.map);
    if (m === undefined) {
        m = new Map(zooMap(p.map).hexes.map((h) => [hexId(h.q, h.r), h]));
        hexCache.set(p.map, m);
    }
    return m;
}

/** 地图上能盖的格子（岩石、水除外） */
export function buildableHexes(p: PlayerState): HexId[] {
    return [...mapHexes(p).entries()].filter(([, h]) => h.terrain === "land").map(([id]) => id);
}

/** 边界格：至少有一个邻居不在地图上 */
export function isBorder(p: PlayerState, id: HexId): boolean {
    const hexes = mapHexes(p);
    return neighbors(id).some((n) => !hexes.has(n));
}

export function coveredHexes(p: PlayerState): Set<HexId> {
    return new Set(p.buildings.flatMap((b) => b.hexes));
}

/** 地图上有没有某种建筑 */
export const hasBuilding = (p: PlayerState, type: BuildingType) => p.buildings.some((b) => b.type === type);

/**
 * 这个建筑能不能放在这几格（不管钱和行动强度，那些由行动自己查）。
 * buildUpgraded：建造卡升级了没有（要建造 II 的格子、鸟禽馆和爬行馆）
 */
/** ignoreBuildII：这个建筑本身不要建造 II（炫耀免费放鸟禽馆，M4-3）；建造 II 才能盖的格子照样要 */
/** terrain：最多能盖几格岩石 / 水域（山水建，变体建造 4，M7-5-2） */
export function validatePlacement(p: PlayerState, building: BuildingType, hexes: HexId[], buildUpgraded: boolean, ignoreBuildII = false, terrain = 0): RuleError | null {
    const info = BUILDINGS[building];
    if (info.needsBuildII && !buildUpgraded && !ignoreBuildII) return "needs-build-ii";
    if (info.unique && hasBuilding(p, building)) return "unique-building";
    if (!matchesShape(hexes, info.shape, info.allowMirror)) return "bad-shape";

    const map = mapHexes(p);
    const covered = coveredHexes(p);
    let terrainLeft = terrain;
    for (const id of hexes) {
        const h = map.get(id);
        if (h === undefined) return "off-map";
        // 海底隧道（279，M7-3）：只能放在水域格上
        if (info.onWater === true) {
            if (h.terrain !== "water") return "not-water";
        } else if (h.terrain !== "land" && !p.sponsors.includes("219")) {
            // 综合研究员（219）：能盖水域、岩石格（M5-3）；山水建：这次行动能盖 1 格（M7-5-2）
            if (terrainLeft <= 0) return "not-land";
            terrainLeft--;
        }
        // 观测塔、户外营地（地图 1、2）：印在地图上的建筑，综合研究员也不能盖（M5-6）
        if (h.feature !== undefined) return "not-land";
        if (covered.has(id)) return "covered";
        if (h.buildII === true && !buildUpgraded) return "build-ii-space";
    }

    // 第一个建筑要碰到边界；以后每个都要和已有的建筑共一条边（园区边门不用）
    if (info.ignoreAdjacency !== true) {
        if (p.buildings.length === 0) {
            if (!hexes.some((id) => isBorder(p, id))) return "not-on-border";
        } else if (!hexes.some((id) => neighbors(id).some((n) => covered.has(n)))) {
            return "not-adjacent";
        }
    }

    // 独特建筑：至少几格在边上、要挨着几格岩石 / 水
    if (info.minBorder !== undefined && hexes.filter((id) => isBorder(p, id)).length < info.minBorder) return "not-on-border";
    if ((info.rock !== undefined || info.water !== undefined) && !p.sponsors.includes("219")) {
        const t = adjacentTerrain(p, hexes);
        if (t.rock < (info.rock ?? 0)) return "needs-rock";
        if (t.water < (info.water ?? 0)) return "needs-water";
    }

    if (building === "kiosk") {
        const kiosks = p.buildings.filter((b) => b.type === "kiosk").flatMap((b) => b.hexes);
        if (kiosks.some((k) => hexDistance(k, hexes[0]) < KIOSK_MIN_DISTANCE)) return "kiosk-too-close";
    }
    return null;
}

/** 能盖的格子是不是全盖满了（规则书第 10 页：盖满 +7 吸引力，岩石和水不算） */
export function isMapFull(p: PlayerState): boolean {
    const covered = coveredHexes(p);
    return buildableHexes(p).every((id) => covered.has(id));
}

/** 这几格有没有挨着地图上印的观测塔 / 户外营地（地图 1、2，M5-6） */
export function touchesFeature(p: PlayerState, hexes: readonly HexId[], feature: "tower" | "camp"): boolean {
    const map = mapHexes(p);
    return hexes.some((h) => neighbors(h).some((n) => map.get(n)?.feature === feature));
}

/** 户外营地（地图 2）：挨着营地的标准饲养区当作大 2 格（放动物、放归时挑哪个翻都按这个，官方 FAQ "for all purposes"） */
export const CAMP_BONUS_SIZE = 2;
/** 观测塔（地图 1）：挨着塔的标准饲养区翻到有动物那面，+2 吸引力 */
export const TOWER_APPEAL = 2;

/** 标准饲养区算多大（户外营地旁边的大 2 格） */
export function enclosureSize(p: PlayerState, b: PlacedBuilding): number {
    // 扩建区（272，M7-3）：至少 1 格在边界上的 3 格饲养区当 5 格用
    const base = b.type === "enclosure3" && p.sponsors.includes("272") && b.hexes.some((id) => isBorder(p, id)) ? EXPANSION_SIZE : b.hexes.length;
    return base + (BUILDINGS[b.type].standard && touchesFeature(p, b.hexes, "camp") ? CAMP_BONUS_SIZE : 0);
}

/** 扩建区（272）：边上的 3 格饲养区当几格用 */
export const EXPANSION_SIZE = 5;

/** 这几格外面一圈有几格岩石、几格水（动物、独特建筑的"挨着岩石 / 水"） */
export function adjacentTerrain(p: PlayerState, hexes: readonly HexId[]): { rock: number; water: number } {
    const map = mapHexes(p);
    const inside = new Set(hexes);
    const around = new Set(hexes.flatMap((h) => neighbors(h)).filter((h) => !inside.has(h)));
    let rock = 0;
    let water = 0;
    for (const h of around) {
        const t = map.get(h)?.terrain;
        if (t === "rock") rock++;
        if (t === "water") water++;
    }
    return { rock, water };
}

/**
 * 这个建筑所有"格子都是空着的地"的放法（还没查相邻、贩售亭距离这些）。
 * 列合法走法时先用它筛一遍，再对剩下的跑 validatePlacement，快很多
 */
export function candidatePlacements(p: PlayerState, building: BuildingType, anyTerrain = false): HexId[][] {
    const covered = coveredHexes(p);
    // 综合研究员（219）：水域、岩石格也能盖（M5-3）
    const info = BUILDINGS[building];
    // 海底隧道（279，M7-3）：只放在水域格上
    const all = info.onWater
        ? [...mapHexes(p).entries()].filter(([, h]) => h.terrain === "water").map(([id]) => id)
        : p.sponsors.includes("219") || anyTerrain
          ? [...mapHexes(p).entries()].filter(([, h]) => h.feature === undefined).map(([id]) => id)
          : buildableHexes(p);
    const free = new Set(all.filter((id) => !covered.has(id)));
    const seen = new Set<string>();
    const out: HexId[][] = [];
    for (const at of free) {
        for (const hexes of placements(info.shape, info.allowMirror, at)) {
            if (!hexes.every((h) => free.has(h))) continue;
            const key = [...hexes].sort().join(" ");
            if (seen.has(key)) continue;
            seen.add(key);
            out.push(hexes);
        }
    }
    return out;
}

// 动物园地图：格子、建筑能不能放（规则书第 10 页 BUILD）。
import { BUILDINGS, KIOSK_MIN_DISTANCE, type BuildingType } from "./buildings.js";
import { zooMap, type MapHex } from "./content/maps/index.js";
import { hexDistance, hexId, matchesShape, neighbors, type HexId } from "./hex.js";
import type { PlayerState, RuleError } from "./types.js";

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
export function validatePlacement(p: PlayerState, building: BuildingType, hexes: HexId[], buildUpgraded: boolean): RuleError | null {
    const info = BUILDINGS[building];
    if (info.needsBuildII && !buildUpgraded) return "needs-build-ii";
    if (info.unique && hasBuilding(p, building)) return "unique-building";
    if (!matchesShape(hexes, info.shape, info.allowMirror)) return "bad-shape";

    const map = mapHexes(p);
    const covered = coveredHexes(p);
    for (const id of hexes) {
        const h = map.get(id);
        if (h === undefined) return "off-map";
        if (h.terrain !== "land") return "not-land";
        if (covered.has(id)) return "covered";
        if (h.buildII === true && !buildUpgraded) return "build-ii-space";
    }

    // 第一个建筑要碰到边界；以后每个都要和已有的建筑共一条边
    if (p.buildings.length === 0) {
        if (!hexes.some((id) => isBorder(p, id))) return "not-on-border";
    } else if (!hexes.some((id) => neighbors(id).some((n) => covered.has(n)))) {
        return "not-adjacent";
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

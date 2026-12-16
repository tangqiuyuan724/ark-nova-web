// 地图的格子数据。现在只有地图 A，其余地图 M5 加。
import mapAJson from "./mapA.json";
import type { BuildingType } from "../../buildings.js";

export type Terrain = "land" | "rock" | "water";

/** 放置奖励（盖住这一格马上拿，规则书第 10 页） */
export type PlacementBonus = "money5" | "money10" | "xToken" | "reputation2" | "worker" | "cardInRange";

export interface MapHex {
    q: number;
    r: number;
    terrain: Terrain;
    /** 要建造 II 才能盖 */
    buildII?: boolean;
    bonus?: PlacementBonus;
}

export interface ZooMapData {
    id: string;
    image: string;
    /** 格子在图片上的位置：q=0,r=0 的中心 (x0,y0)，size 是中心到角的距离（原图像素） */
    layout: { x0: number; y0: number; size: number };
    hexes: MapHex[];
    /** 开局就放在地图上的建筑 */
    start: { building: BuildingType; hexes: string[] }[];
}

export const ZOO_MAPS: Record<string, ZooMapData> = {
    mA: mapAJson as ZooMapData,
};

export function zooMap(id: string): ZooMapData {
    const m = ZOO_MAPS[id];
    if (m === undefined) throw new Error(`没有这张地图：${id}`);
    return m;
}

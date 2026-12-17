// 地图的格子数据。现在只有地图 A，其余地图 M5 加。
import mapAJson from "./mapA.json";
import type { BuildingType } from "../../buildings.js";

export type Terrain = "land" | "rock" | "water";

/**
 * 地图上印的奖励，一套用到底：格子上的放置奖励、左边 7 个标记格、右边伙伴动物园 / 大学 / 躺着的工人格子。
 * 每张地图在自己的 JSON 里填哪个位置印着哪一种，任何位置都能填任何一种（不同地图印的不一样）。
 * 加新的一种：这里加名字、MAP_BONUSES 里加上、bonuses.ts 的 takeMapBonus 里写怎么拿。
 */
export const MAP_BONUSES = [
    "money5",
    "money10",
    "money12",
    "xToken",
    "xToken3",
    "reputation2",
    "conservation1",
    "conservation2",
    "worker", // 唤醒一个工人
    "upgrade", // 升级一张行动卡（要选）
    "cardInRange", // 从牌库抽 1 张，或者从声望范围内的展示区拿 1 张（要选）
    "displayCard", // 从展示区任意一格拿 1 张（要选）
    "enclosure2", // 免费造一个 2 格标准饲养区（要选）
] as const;
export type MapBonus = (typeof MAP_BONUSES)[number];

export interface MapHex {
    q: number;
    r: number;
    terrain: Terrain;
    /** 要建造 II 才能盖 */
    buildII?: boolean;
    bonus?: MapBonus;
}

export interface ZooMapData {
    id: string;
    image: string;
    /** 格子在图片上的位置：q=0,r=0 的中心 (x0,y0)，size 是中心到角的距离（原图像素） */
    layout: { x0: number; y0: number; size: number };
    hexes: MapHex[];
    /** 开局就放在地图上的建筑 */
    start: { building: BuildingType; hexes: string[] }[];
    /** 左边 7 个玩家标记格，从上到下。recurring：拿走时马上拿，以后每次休息再拿 */
    leftSide: { bonus: MapBonus; recurring: boolean }[];
    /** 右边第 1、2、3、4 个伙伴动物园格子上的奖励（null 是没有） */
    partnerZooSpaces: (MapBonus | null)[];
    /** 右边第 1、2、3 个大学格子上的奖励 */
    universitySpaces: (MapBonus | null)[];
    /** 躺着的工人从最下面那格开始拿，第 1、2、3 个拿走时露出来的奖励 */
    workerSpaces: (MapBonus | null)[];
}

export const ZOO_MAPS: Record<string, ZooMapData> = {
    mA: mapAJson as ZooMapData,
};

export function zooMap(id: string): ZooMapData {
    const m = ZOO_MAPS[id];
    if (m === undefined) throw new Error(`没有这张地图：${id}`);
    return m;
}

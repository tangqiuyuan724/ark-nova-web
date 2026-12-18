// 地图的格子数据：地图 A、0、1~4（M5-6），其余地图 M5-7、M5-8 加。
import mapAJson from "./mapA.json";
import map0Json from "./map0.json";
import map1Json from "./map1.json";
import map2Json from "./map2.json";
import map3Json from "./map3.json";
import map4Json from "./map4.json";
import type { BuildingType } from "../../buildings.js";

export type Terrain = "land" | "rock" | "water";

/**
 * 地图上印的奖励，一套用到底：格子上的放置奖励、左边 7 个标记格、右边伙伴动物园 / 大学 / 躺着的工人格子。
 * 每张地图在自己的 JSON 里填哪个位置印着哪一种，任何位置都能填任何一种（不同地图印的不一样）。
 * 加新的一种：这里加名字、MAP_BONUSES 里加上、bonuses.ts 的 takeMapBonus 里写怎么拿。
 */
export const MAP_BONUSES = [
    "money2",
    "money5",
    "money10",
    "money12",
    "xToken",
    "xToken3",
    "reputation1",
    "reputation2",
    "conservation1",
    "conservation2",
    "worker", // 唤醒一个工人
    "upgrade", // 升级一张行动卡（要选）
    "cardInRange", // 从牌库抽 1 张，或者从声望范围内的展示区拿 1 张（要选）
    "displayCard", // 从展示区任意一格拿 1 张（要选）
    "enclosure2", // 免费造一个 2 格标准饲养区（要选）
    // M5-6 地图 0~4 上新出现的（12-18 你确认的）
    "clever", // 「1←」：挑一张行动卡挪到第 1 格，也可以不挪（和机灵一样）
    "partnerZoo", // 握手：免费拿一个伙伴动物园
    "university", // 大学楼：免费拿一所大学
    "multiplier", // ×2：放一个乘数标记到一张行动卡上
    "sponsorByLevel", // 「X 叠在 @ 上」：可以付这张赞助商等级那么多钱打 1 张赞助商（照样要满足条件）
    "extraAction", // 「↻ 行动卡」：再做一个行动
] as const;
export type MapBonus = (typeof MAP_BONUSES)[number];

export interface MapHex {
    q: number;
    r: number;
    terrain: Terrain;
    /** 要建造 II 才能盖 */
    buildII?: boolean;
    bonus?: MapBonus;
    /** 地图上印的特殊建筑，不能盖：观测塔（地形算岩石）、户外营地（地形算水域）（12-18 你定的） */
    feature?: "tower" | "camp";
}

export interface ZooMapData {
    id: string;
    image: string;
    name: string;
    /** 格子在图片上的位置：q=0,r=0 的中心 (x0,y0)，size 是中心到角的距离（原图像素） */
    layout: { x0: number; y0: number; size: number };
    hexes: MapHex[];
    /** 开局就放在地图上的建筑 */
    start: { building: BuildingType; hexes: string[] }[];
    /** 左边 7 个玩家标记格，从上到下。recurring：拿走时马上拿，以后每次休息再拿 */
    leftSide: { bonus: MapBonus; recurring: boolean }[];
    /** 左边 7 格在图上的中心 y（按 4038×2130 原图；紫黄分界各图不一样，前端画标记用） */
    leftSpaceY: number[];
    /** 右边第 1、2、3、4 个伙伴动物园格子上的奖励（null 是没有） */
    partnerZooSpaces: (MapBonus | null)[];
    /** 右边第 1、2、3 个大学格子上的奖励 */
    universitySpaces: (MapBonus | null)[];
    /** 躺着的工人从最下面那格开始拿，第 1、2、3 个拿走时露出来的奖励 */
    workerSpaces: (MapBonus | null)[];
    /** 商业港口（地图 4）：画在地图外面，这几格上有建筑就算连上了（12-18 你定的：只有 (0,5)） */
    harbor?: string[];
}

export const ZOO_MAPS: Record<string, ZooMapData> = {
    mA: mapAJson as ZooMapData,
    m0: map0Json as ZooMapData,
    m1: map1Json as ZooMapData,
    m2: map2Json as ZooMapData,
    m3: map3Json as ZooMapData,
    m4: map4Json as ZooMapData,
};

/** 能选的地图，按这个顺序列在开局设置里 */
export const MAP_IDS: readonly string[] = Object.keys(ZOO_MAPS);

export function zooMap(id: string): ZooMapData {
    const m = ZOO_MAPS[id];
    if (m === undefined) throw new Error(`没有这张地图：${id}`);
    return m;
}

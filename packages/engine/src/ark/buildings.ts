// 建筑（规则书第 10 页；形状照地图右边印的图）。平顶六角格，轴坐标。
// 独特建筑（赞助商 243~257 带的，规则书第 17 页）：形状照卡面上画的格子读的，只能靠打赞助商牌放，建造行动造不了。
import type { Axial } from "./hex.js";

export type BuildingType =
    | "kiosk"
    | "pavilion"
    | "enclosure1"
    | "enclosure2"
    | "enclosure3"
    | "enclosure4"
    | "enclosure5"
    | "pettingZoo"
    | "reptileHouse"
    | "largeBirdAviary"
    | "smallAquarium"
    | "largeAquarium"
    | UniqueBuildingType;

/** 独特建筑：名字就是"unique" + 赞助商牌的编号 */
export type UniqueBuildingType =
    | "unique243"
    | "unique244"
    | "unique245"
    | "unique246"
    | "unique247"
    | "unique248"
    | "unique249"
    | "unique250"
    | "unique251"
    | "unique252"
    | "unique253"
    | "unique254"
    | "unique255"
    | "unique256"
    | "unique257"
    // 海洋世界（M7-3）
    | "unique271"
    | "unique274"
    | "unique278"
    | "unique279";

export interface BuildingInfo {
    size: number;
    shape: Axial[];
    /** 能不能翻面放。标准饲养区要空的那面朝上，不能翻；特殊饲养区两面一样，可以翻（规则书第 10 页） */
    allowMirror: boolean;
    /** 每个动物园只能有一个 */
    unique: boolean;
    /** 要建造 II 才能造 */
    needsBuildII: boolean;
    /** 标准饲养区（有空 / 有动物两面） */
    standard: boolean;
    /** 特殊饲养区（萌宠园、爬行馆、鸟禽馆），贩售亭收入算它，空的也算 */
    special: boolean;
    /** 独特建筑：哪张赞助商牌带的（建造行动造不了） */
    sponsor?: string;
    /** 独特建筑：要挨着几格岩石、水（卡面左上角，赞助商数据的 rock / water） */
    rock?: number;
    water?: number;
    /** 独特建筑：要放在水域格上（海底隧道 279，M7-3） */
    onWater?: boolean;
    /** 独特建筑：至少几格在地图边上 */
    minBorder?: number;
    /** 独特建筑：不用挨着别的建筑（园区边门） */
    ignoreAdjacency?: boolean;
    /** 海洋世界才有（水族馆，M7-1）：没开海洋世界造不了 */
    marine?: boolean;
}

/** 独特建筑的共同部分。只能转、不能翻（你 12-17 05:16 确认的） */
function uniqueBuilding(sponsor: string, shape: Axial[], extra: Partial<BuildingInfo> = {}): BuildingInfo {
    return { size: shape.length, shape, allowMirror: false, unique: true, needsBuildII: false, standard: false, special: false, sponsor, ...extra };
}

const P = (q: number, r: number): Axial => ({ q, r });

export const BUILDINGS: Record<BuildingType, BuildingInfo> = {
    kiosk: { size: 1, shape: [P(0, 0)], allowMirror: false, unique: false, needsBuildII: false, standard: false, special: false },
    pavilion: { size: 1, shape: [P(0, 0)], allowMirror: false, unique: false, needsBuildII: false, standard: false, special: false },
    enclosure1: { size: 1, shape: [P(0, 0)], allowMirror: false, unique: false, needsBuildII: false, standard: true, special: false },
    // 两格相邻
    enclosure2: { size: 2, shape: [P(0, 0), P(1, 0)], allowMirror: false, unique: false, needsBuildII: false, standard: true, special: false },
    // 三格两两相邻（三角）
    enclosure3: { size: 3, shape: [P(0, 0), P(1, 0), P(0, 1)], allowMirror: false, unique: false, needsBuildII: false, standard: true, special: false },
    // 四格菱形
    enclosure4: { size: 4, shape: [P(0, 0), P(1, -1), P(2, -1), P(1, 0)], allowMirror: false, unique: false, needsBuildII: false, standard: true, special: false },
    // 菱形再多一格
    enclosure5: {
        size: 5,
        shape: [P(0, 0), P(1, -1), P(2, -1), P(1, 0), P(2, 0)],
        allowMirror: false,
        unique: false,
        needsBuildII: false,
        standard: true,
        special: false,
    },
    // 三格折线
    pettingZoo: { size: 3, shape: [P(0, 0), P(1, -1), P(2, -1)], allowMirror: true, unique: true, needsBuildII: false, standard: false, special: true },
    // 上两格、中间一格、下两格
    reptileHouse: {
        size: 5,
        shape: [P(0, 0), P(2, -1), P(1, 0), P(0, 1), P(2, 0)],
        allowMirror: true,
        unique: true,
        needsBuildII: true,
        standard: false,
        special: true,
    },
    // 上两格、中间一格、左下一格、下面一格
    largeBirdAviary: {
        size: 5,
        shape: [P(0, 0), P(2, -1), P(1, 0), P(0, 1), P(1, 1)],
        allowMirror: true,
        unique: true,
        needsBuildII: true,
        standard: false,
        special: true,
    },
    // ---------- 海洋世界的水族馆（M7-1）：建造 I 就能造，每种一个，要挨着至少 1 格水域；放海洋动物 ----------
    // 小水族馆：两格相邻；大水族馆：竖着一列 4 格，第 2、3 格中间的左边再挂 1 格（12-18 15:08 你发的板块图）。各带一个水域图标
    smallAquarium: { size: 2, shape: [P(0, 0), P(1, 0)], allowMirror: true, unique: true, needsBuildII: false, standard: false, special: true, water: 1, marine: true },
    largeAquarium: {
        size: 5,
        shape: [P(0, 0), P(0, 1), P(0, 2), P(0, 3), P(-1, 2)],
        allowMirror: true,
        unique: true,
        needsBuildII: false,
        standard: false,
        special: true,
        water: 1,
        marine: true,
    },
    // ---------- 独特建筑（卡面画的形状，平顶六角格，和地图同一套坐标） ----------
    unique243: uniqueBuilding("243", [P(0, 0), P(1, -1), P(2, -1)], { rock: 1 }), // 狐獴窝：三格折线
    unique244: uniqueBuilding("244", [P(0, 0), P(1, 0), P(2, -1), P(2, 0)], { water: 1 }), // 企鹅馆
    unique245: uniqueBuilding("245", [P(0, 0), P(-1, 1), P(1, 0), P(1, 1)], { water: 2 }), // 水族馆
    unique246: uniqueBuilding("246", [P(0, 0), P(1, -1), P(2, -2), P(3, -3)], { rock: 2 }), // 空中索道：斜着一条线
    unique247: uniqueBuilding("247", [P(-1, 0), P(0, 0), P(1, 0), P(0, 1)], { rock: 1 }), // 狒狒栖息岩
    unique248: uniqueBuilding("248", [P(0, 0), P(1, -1), P(2, -1), P(3, -1)]), // 猕猴园
    unique249: uniqueBuilding("249", [P(0, 0), P(1, 0), P(2, 0)]), // 猫头鹰棚屋
    unique250: uniqueBuilding("250", [P(0, 0), P(-1, 0), P(1, -1), P(0, 1)], { water: 1 }), // 海龟水族箱：三个方向各一格
    unique251: uniqueBuilding("251", [P(0, 0), P(1, -1), P(2, -1), P(3, -2)]), // 北极熊展
    unique252: uniqueBuilding("252", [P(0, 0), P(1, 0), P(2, -1), P(3, -2)], { rock: 1 }), // 斑鬣狗围场
    unique253: uniqueBuilding("253", [P(0, 0), P(1, 0), P(2, -1), P(3, -1)]), // 霍加狓棚厩
    unique254: uniqueBuilding("254", [P(0, 0), P(1, 0), P(2, -1)], { minBorder: 2 }), // 动物园课外学校：至少 2 格在边上
    unique255: uniqueBuilding("255", [P(0, 0), P(1, 0)], { rock: 1 }), // 儿童游乐园
    unique256: uniqueBuilding("256", [P(0, 0), P(1, 0)], { water: 1 }), // 水上乐园
    unique257: uniqueBuilding("257", [P(0, 0), P(1, 0)], { minBorder: 2, ignoreAdjacency: true }), // 园区边门：2 格都在边上，不用挨着别的建筑
    // ---------- 海洋世界的独特建筑（M7-3，照卡面画的格子读） ----------
    unique271: uniqueBuilding("271", [P(0, 0), P(1, -1), P(2, -1), P(3, -2), P(0, 1)], { marine: true }), // 发掘现场：折线 4 格，第一格下面再一格
    unique274: uniqueBuilding("274", [P(0, 0)], { marine: true }), // 吉祥物雕像：1 格
    unique278: uniqueBuilding("278", [P(0, 0), P(1, 0), P(2, -1), P(3, -2), P(2, 0)], { rock: 1, water: 1, marine: true }), // 亚马逊馆：要挨着岩石和水
    unique279: uniqueBuilding("279", [P(0, 0), P(1, 0)], { onWater: true, marine: true }), // 海底隧道：放在 2 格水域上，能住海洋动物（2 个标记）
};

export const BUILDING_TYPES = Object.keys(BUILDINGS) as BuildingType[];
/** 建造行动能造的（独特建筑除外；水族馆要开了海洋世界，见 buildableTypes） */
export const BUILDABLE_TYPES = BUILDING_TYPES.filter((t) => BUILDINGS[t].sponsor === undefined);
/** 这一局建造行动能造的：没开海洋世界不能造水族馆 */
export const buildableTypes = (marine: boolean | undefined): BuildingType[] => BUILDABLE_TYPES.filter((t) => marine === true || BUILDINGS[t].marine !== true);
/** 两种水族馆 */
export const AQUARIUMS: readonly BuildingType[] = ["smallAquarium", "largeAquarium"];
export const isAquarium = (t: string): boolean => t === "smallAquarium" || t === "largeAquarium";
/** 赞助商牌编号 → 它带的独特建筑 */
export const UNIQUE_BUILDING_OF: Record<string, BuildingType> = Object.fromEntries(
    BUILDING_TYPES.filter((t) => BUILDINGS[t].sponsor !== undefined).map((t) => [BUILDINGS[t].sponsor!, t]),
);

/** 造一个建筑每格 2 元（规则书第 10 页） */
export const BUILD_COST_PER_HEX = 2;
/** 盖满整张地图（岩石、水除外）+7 吸引力 */
export const FULL_MAP_APPEAL = 7;
/** 贩售亭之间至少隔 2 格，也就是距离至少 3 */
export const KIOSK_MIN_DISTANCE = 3;

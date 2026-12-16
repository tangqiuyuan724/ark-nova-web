// 建筑（规则书第 10 页；形状照地图右边印的图）。平顶六角格，轴坐标。
// 独特建筑（赞助商带的）M1-6 再加。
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
    | "largeBirdAviary";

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
};

export const BUILDING_TYPES = Object.keys(BUILDINGS) as BuildingType[];

/** 造一个建筑每格 2 元（规则书第 10 页） */
export const BUILD_COST_PER_HEX = 2;
/** 盖满整张地图（岩石、水除外）+7 吸引力 */
export const FULL_MAP_APPEAL = 7;
/** 贩售亭之间至少隔 2 格，也就是距离至少 3 */
export const KIOSK_MIN_DISTANCE = 3;

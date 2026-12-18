// 开局分地图（M5-6，12-17 23:55 定的三种）：本地试玩、联机房间的开局设置共用。
//  - 都用同一张：选一张，大家一样
//  - 每人自己选：开局后、发 8 张之前，每人在底部悬浮框里自己点（12-18 11:39），可以重复
//  - 随机发：开局时从进阶地图里每人发一张（不重复），用对局的种子
import { MAP_IDS, zooMap, type SetupOptions } from "@ark/engine";

export type MapMode = "same" | "each" | "random";
export interface MapSetup {
    mode: MapMode;
    /** 都用同一张时选的那张 */
    map: string;
}

export const DEFAULT_MAP_SETUP: MapSetup = { mode: "same", map: "mA" };

/** 下拉框里的地图：地图 A、0、1~4 */
export const MAP_CHOICES: readonly string[] = MAP_IDS;
export const mapName = (id: string): string => {
    const m = zooMap(id);
    return /^m\d/.test(id) && !m.name.startsWith("地图") ? `地图 ${id.slice(1)} ${m.name}` : m.name;
};

export type MapOptions = Pick<SetupOptions, "map" | "maps" | "randomMaps" | "chooseMaps">;

/** 写成引擎的开局设置 */
export function mapOptions(s: MapSetup): MapOptions {
    if (s.mode === "random") return { randomMaps: true };
    if (s.mode === "each") return { chooseMaps: true };
    return s.map === "mA" ? {} : { map: s.map };
}

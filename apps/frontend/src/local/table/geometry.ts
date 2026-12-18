// 动物园地图上的位置（按地图原图 4038×2130 的像素）。
// 六角格：平顶，轴坐标 q,r，中心 = (x0 + 1.5·size·q, y0 + √3·size·(r + q/2))，和地图标注页一样。
// 地图两边的格子、下面五张行动卡的格子，是对着 maps/plana.jpg 量的；左边 7 格各张图不一样，记在地图数据的 leftSpaceY（M5-6）。
import type { HexId, ZooMapData } from "@ark/engine";

export const MAP_W = 4038;
export const MAP_H = 2130;

export function hexCenter(map: ZooMapData, id: HexId): { x: number; y: number } {
    const [q, r] = id.split(",").map(Number);
    const { x0, y0, size } = map.layout;
    return { x: x0 + 1.5 * size * q, y: y0 + Math.sqrt(3) * size * (r + q / 2) };
}

/** 六角格的六个角（shrink < 1 往里缩一点，相邻格之间留缝） */
export function hexPoints(map: ZooMapData, id: HexId, shrink = 1): string {
    const c = hexCenter(map, id);
    const s = map.layout.size * shrink;
    return Array.from({ length: 6 }, (_, i) => {
        const a = (Math.PI / 3) * i;
        return `${(c.x + s * Math.cos(a)).toFixed(1)},${(c.y + s * Math.sin(a)).toFixed(1)}`;
    }).join(" ");
}

/** 地图左边 7 个玩家标记格（从上到下：紫色在上、黄色在下，各图分界不一样）的中心 */
export const leftSpaces = (map: ZooMapData): { x: number; y: number }[] => map.leftSpaceY.map((y) => ({ x: 128, y }));

/** 地图下面 5 个行动卡格子的中心 x（强度 1~5），每格宽 */
export const ACTION_SLOT_X: readonly number[] = [422, 1211, 2012, 2808, 3616];
export const ACTION_SLOT_W = 740;
/** 行动卡格子的上沿 */
export const ACTION_SLOT_TOP = 1960;

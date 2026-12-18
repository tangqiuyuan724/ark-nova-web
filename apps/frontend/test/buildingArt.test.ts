// 建筑实物图：每种建筑、每个朝向（转 6 个方向，能翻面的再翻），都找得到图集里的板块，而且每一格都正好叠在地图的格子上。
import { BUILDINGS, placements, zooMap, type BuildingType } from "@ark/engine";
import { describe, expect, it } from "vitest";

import { artFor, atlasCenter } from "../src/local/table/buildingArt";
import { hexCenter } from "../src/local/table/geometry";

const map = zooMap("mA");
const TYPES = Object.keys(BUILDINGS) as BuildingType[];

/** 图集里的一点按这块图的贴法变到地图上 */
function place(piece: NonNullable<ReturnType<typeof artFor>>[number], p: { x: number; y: number }) {
    const a = atlasCenter(piece.from, piece.atlas);
    const t = hexCenter(map, piece.to);
    const ang = (Math.PI / 3) * piece.turns;
    const dx = p.x - a.x;
    const dy = p.y - a.y;
    return { x: t.x + dx * Math.cos(ang) - dy * Math.sin(ang), y: t.y + dx * Math.sin(ang) + dy * Math.cos(ang) };
}

describe("建筑实物图", () => {
    it.each(TYPES)("%s：每个朝向都贴得上，空的、有动物的两面都行", (type) => {
        // 引擎列出的每一种摆法（转 6 个方向，能翻面的再翻），都放在 3,2 这一格附近
        const all = placements(BUILDINGS[type].shape, true, "3,2");
        expect(all.length).toBeGreaterThan(0);
        for (const hexes of all) {
            for (const occupied of [false, true]) {
                const art = artFor(type, hexes, occupied);
                expect(art, `${type} ${hexes.join(" ")}`).not.toBeNull();
                if (art!.length === 1 && !type.startsWith("unique")) {
                    // 整块板块：图集里每一格的中心，都落在地图上某一格的中心
                    const piece = art![0];
                    const want = hexes.map((h) => hexCenter(map, h));
                    for (const h of hexes) expect(piece.clip).toContain(h);
                    const srcCells = allSourceCells(type, occupied);
                    for (const c of srcCells) {
                        const p = place(piece, atlasCenter(c, piece.atlas));
                        expect(want.some((w) => Math.hypot(w.x - p.x, w.y - p.y) < 0.5), `${type} ${c}`).toBe(true);
                    }
                }
            }
        }
    });
});

/** 测试里再写一遍图集里的格子（和 buildingArt.ts 里的对着看） */
function allSourceCells(type: BuildingType, occupied: boolean): [number, number][] {
    const T: Record<string, { empty: [number, number][]; full?: [number, number][] }> = {
        kiosk: { empty: [[0, 2]] },
        pavilion: { empty: [[3, 1]] },
        enclosure1: { empty: [[-2, 1]], full: [[-2, 4]] },
        enclosure2: { empty: [[-2, 2], [-2, 3]], full: [[-2, 5], [-2, 6]] },
        enclosure3: { empty: [[-1, 1], [0, 1], [-1, 2]], full: [[-1, 3], [0, 3], [-1, 4]] },
        enclosure4: { empty: [[1, 0], [2, 0], [1, 1], [2, 1]], full: [[1, 2], [2, 2], [1, 3], [2, 3]] },
        enclosure5: { empty: [[3, -1], [3, 0], [4, -2], [4, -1], [4, 0]], full: [[3, 2], [3, 3], [4, 1], [4, 2], [4, 3]] },
        pettingZoo: { empty: [[0, 4], [-1, 5], [-1, 6]] },
        reptileHouse: { empty: [[-2, 7], [-2, 8], [-1, 7], [0, 6], [0, 7]] },
        largeBirdAviary: { empty: [[1, 5], [1, 6], [2, 5], [2, 6], [3, 4]] },
        // 水族馆（12-18 15:10）：各自一张图
        smallAquarium: { empty: [[0, 0], [1, -1]] },
        largeAquarium: { empty: [[0, 0], [0, 1], [0, 2], [0, 3], [-1, 2]] },
    };
    const t = T[type];
    return occupied && t.full ? t.full : t.empty;
}

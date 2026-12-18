// 建筑的实物图：从 img/enclosures.jpg（一张拼好的建筑板块图集）里裁出来，贴到地图上。
// 图集也是平顶六角格，格子大小和地图原图一样（136 像素），所以只要转 60° 的整数倍、再平移，不用缩放。
// 图集里的格子坐标（q,r）是对着图量的：q=0,r=0 的中心在 (544.5, 117.5)，就是左上那个桂冠格。
//  - 标准饲养区、贩售亭、休憩亭、萌宠园、爬行馆、鸟禽馆：整块板块。标准饲养区有两面：黄底是空的，绿底是有动物的
//  - 独特建筑：图集里是一格格的地形（水、沙地、草地、岩石）和一格格的图标，每格贴地形，第一格贴图标
import { BUILDINGS, type BuildingType, type HexId } from "@ark/engine";

export const ATLAS = { src: "/img/enclosures.jpg", w: 2516, h: 2120, size: 136, x0: 544.5, y0: 117.5 } as const;

type Cell = readonly [q: number, r: number];

export function atlasCenter([q, r]: Cell): { x: number; y: number } {
    return { x: ATLAS.x0 + 1.5 * ATLAS.size * q, y: ATLAS.y0 + Math.sqrt(3) * ATLAS.size * (r + q / 2) };
}

/** 整块板块在图集里占哪几格。full 是有动物的那面（只有标准饲养区有） */
const TILES: Partial<Record<BuildingType, { empty: Cell[]; full?: Cell[] }>> = {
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
};

/** 地形格（独特建筑用） */
const TERRAIN = {
    water: [6, -3],
    sand: [5, -2],
    grass: [5, -1],
    meadow: [6, 2],
    rock: [9, 2],
    earth: [8, 1],
} as const satisfies Record<string, Cell>;

/** 独特建筑：铺什么地形、第一格贴哪个图标 */
const UNIQUE: Record<string, { terrain: keyof typeof TERRAIN; icon: Cell }> = {
    // 海洋世界的水族馆（M7-1）：图集里没有，铺水、第一格贴水族馆赞助商的图标
    smallAquarium: { terrain: "water", icon: [8, -2] },
    largeAquarium: { terrain: "water", icon: [8, -2] },
    unique243: { terrain: "sand", icon: [1, 4] }, // 狐獴窝
    unique244: { terrain: "water", icon: [7, -3] }, // 企鹅馆
    unique245: { terrain: "water", icon: [8, -2] }, // 水族馆
    unique246: { terrain: "rock", icon: [9, 1] }, // 空中索道
    unique247: { terrain: "rock", icon: [6, -1] }, // 狒狒栖息岩
    unique248: { terrain: "grass", icon: [6, -1] }, // 猕猴园
    unique249: { terrain: "grass", icon: [5, 0] }, // 猫头鹰棚屋
    unique250: { terrain: "water", icon: [5, 3] }, // 海龟水族箱
    unique251: { terrain: "water", icon: [-1, 8] }, // 北极熊展
    unique252: { terrain: "earth", icon: [8, 2] }, // 斑鬣狗围场
    unique253: { terrain: "grass", icon: [5, 4] }, // 霍加狓棚厩
    unique254: { terrain: "meadow", icon: [3, 6] }, // 动物园课外学校
    unique255: { terrain: "meadow", icon: [6, 1] }, // 儿童游乐园
    unique256: { terrain: "water", icon: [5, 5] }, // 水上乐园
    unique257: { terrain: "meadow", icon: [7, 4] }, // 园区边门
};

const parse = (h: HexId): Cell => {
    const [q, r] = h.split(",").map(Number);
    return [q, r];
};
/** 转 60°（和 SVG 的 rotate(60) 同一个方向：平顶格 (1,0) 转到 (0,1)） */
const rot = ([q, r]: Cell): Cell => [-r, q + r];
const key = (cs: readonly Cell[]) => {
    const minQ = Math.min(...cs.map((c) => c[0]));
    const minR = Math.min(...cs.map((c) => c[1]));
    return cs
        .map(([q, r]) => `${q - minQ},${r - minR}`)
        .sort()
        .join(" ");
};

/** 一块图怎么贴：图集里的哪一格对着地图上的哪一格、转几个 60° */
export interface ArtPiece {
    /** 图集里的格子 */
    from: Cell;
    /** 地图上的格子 */
    to: HexId;
    /** 转几个 60°（0~5） */
    turns: number;
    /** 要剪成哪几格（地图上的） */
    clip: HexId[];
}

/**
 * 一个建筑的实物图怎么贴。整块板块：找出转几个 60° 能把图集里那几格叠到地图上这几格，一整块贴；
 * 独特建筑：每格各贴一块地形，第一格贴图标。找不到（图集里没有这种板块，或者形状对不上）返回 null，界面退回色块
 */
export function artFor(type: BuildingType, hexes: readonly HexId[], occupied: boolean): ArtPiece[] | null {
    const unique = UNIQUE[type];
    if (unique) {
        const terrain = TERRAIN[unique.terrain];
        return hexes.map((h, i) => ({ from: i === 0 ? unique.icon : terrain, to: h, turns: 0, clip: [h] }));
    }
    const tile = TILES[type];
    if (!tile) return null;
    const src = occupied && tile.full ? tile.full : tile.empty;
    if (src.length !== hexes.length || BUILDINGS[type].size !== hexes.length) return null;
    const target = hexes.map(parse);
    const want = key(target);
    let cells: Cell[] = [...src];
    for (let turns = 0; turns < 6; turns++) {
        if (key(cells) === want) {
            // 转好以后两边按"左上角"对齐：找出转过的第一格落在地图的哪一格
            const minQ = Math.min(...cells.map((c) => c[0]));
            const minR = Math.min(...cells.map((c) => c[1]));
            const tMinQ = Math.min(...target.map((c) => c[0]));
            const tMinR = Math.min(...target.map((c) => c[1]));
            const [q, r] = cells[0];
            const to = `${q - minQ + tMinQ},${r - minR + tMinR}`;
            return [{ from: src[0], to, turns, clip: [...hexes] }];
        }
        cells = cells.map(rot);
    }
    return null;
}

/** 板块在图集里的那几格（没有动物的那面；放建筑小窗里画建筑的样子用，12-17 22:36）；图集里没有的返回 null */
export function atlasCells(type: BuildingType): readonly Cell[] | null {
    return TILES[type]?.empty ?? null;
}

/** 铺地形加图标的建筑（独特建筑、水族馆）：放建筑小窗里画样子用；不是这种的返回 null */
export function tiledArt(type: BuildingType): { terrain: Cell; icon: Cell } | null {
    const u = UNIQUE[type];
    return u ? { terrain: TERRAIN[u.terrain], icon: u.icon } : null;
}

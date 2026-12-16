// 六角格（平顶，轴坐标 q,r）。格子编号写成字符串 "q,r"。
// 平顶六角格的六个邻居方向，从右下开始顺时针：右下、下、左下、左上、上、右上。

export type HexId = string;

export interface Axial {
    q: number;
    r: number;
}

export const hexId = (q: number, r: number): HexId => `${q},${r}`;

export function parseHex(id: HexId): Axial {
    const [q, r] = id.split(",").map(Number);
    return { q, r };
}

export const DIRECTIONS: readonly Axial[] = [
    { q: 1, r: 0 },
    { q: 0, r: 1 },
    { q: -1, r: 1 },
    { q: -1, r: 0 },
    { q: 0, r: -1 },
    { q: 1, r: -1 },
];

export function neighbors(id: HexId): HexId[] {
    const { q, r } = parseHex(id);
    return DIRECTIONS.map((d) => hexId(q + d.q, r + d.r));
}

/** 两格之间隔几步（相邻是 1） */
export function hexDistance(a: HexId, b: HexId): number {
    const p = parseHex(a);
    const o = parseHex(b);
    const dq = p.q - o.q;
    const dr = p.r - o.r;
    return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}

/** 绕原点转 60°（顺时针），轴坐标里是 (q, r) → (-r, q + r) */
function rotate({ q, r }: Axial): Axial {
    return { q: -r, r: q + r };
}

/** 翻面（左右镜像），平顶格里是 (q, r) → (-q, q + r) */
function mirror({ q, r }: Axial): Axial {
    return { q: -q, r: q + r };
}

/** 把一组格子挪到"最小的那一格在原点"，排好序，用来比较两个形状是不是同一个 */
function normalize(cells: readonly Axial[]): string {
    const sorted = [...cells].sort((a, b) => a.q - b.q || a.r - b.r);
    const base = sorted[0];
    return sorted.map((c) => hexId(c.q - base.q, c.r - base.r)).join(" ");
}

/** 一个形状转 6 个方向（可以翻面的再加镜像的 6 个），去掉重复的。每个结果都已经 normalize 过 */
export function orientations(shape: readonly Axial[], allowMirror: boolean): string[] {
    const out = new Set<string>();
    const starts = allowMirror ? [shape, shape.map(mirror)] : [shape];
    for (const s of starts) {
        let cur = [...s];
        for (let i = 0; i < 6; i++) {
            out.add(normalize(cur));
            cur = cur.map(rotate);
        }
    }
    return [...out];
}

/** 这几格是不是这个形状（转过、翻过的都算） */
export function matchesShape(hexes: readonly HexId[], shape: readonly Axial[], allowMirror: boolean): boolean {
    if (hexes.length !== shape.length || new Set(hexes).size !== hexes.length) return false;
    return orientations(shape, allowMirror).includes(normalize(hexes.map(parseHex)));
}

/** 形状放到某一格上：返回每个方向放下去占的格子（形状里最小的那一格对准 at） */
export function placements(shape: readonly Axial[], allowMirror: boolean, at: HexId): HexId[][] {
    const { q, r } = parseHex(at);
    return orientations(shape, allowMirror).map((o) =>
        o.split(" ").map((c) => {
            const p = parseHex(c);
            return hexId(p.q + q, p.r + r);
        }),
    );
}

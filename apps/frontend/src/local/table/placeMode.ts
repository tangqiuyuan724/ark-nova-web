// 在地图上放建筑的状态（计划第 4 节"建造"那一行）：
//  - 建造行动：选一种建筑 → 地图上跟着鼠标出现虚影，R 键或滚轮转向 → 点能放的位置加进"这次造的" → II 面可以接着造 → 确定
//  - 免费饲养区（地图左边、奖励板块给的）：建筑固定，点下去就放
//  - 赞助商牌带的独特建筑：打牌时接着放，点下去就打出这张牌
// 能不能放、要多少钱，都问引擎的 validateMove（把"这次造的"加上这一个，整条指令一起查），界面不重复写规则。
import {
    BUILDINGS,
    orientations,
    parseHex,
    validateMove,
    zooMap,
    type BuildingType,
    type BuildSpec,
    type GameState,
    type HexId,
    type Move,
    type RuleError,
    type Seat,
} from "@ark/engine";
import { create } from "zustand";

import { takePreX } from "./actMode";

export type PlaceMode =
    /** anchors：每个"这次造的"放在哪格、哪个方向（确定前还能再转，M2-6） */
    | { kind: "build"; seat: Seat; x: number; planned: BuildSpec[]; anchors: { at: HexId; rot: number }[]; type: BuildingType | null; rot: number }
    | { kind: "free"; seat: Seat; decision: string; type: BuildingType; rot: number }
    /**
     * 打一张带独特建筑的赞助商牌，接着放它的建筑。从赞助商行动来的带 x；从决定来的（再打一张、奖励板块付钱打）带 decision
     */
    | {
          kind: "sponsor";
          seat: Seat;
          type: BuildingType;
          rot: number;
          card: string;
          from: "hand" | number;
          x: number;
          decision?: { id: string; kind: "playSponsor" | "sponsorForMoney" };
      }

    /** 工具箱：放 1 个建筑，照常的放置规则，不要钱（M2-5） */
    | { kind: "manual"; seat: Seat; type: BuildingType | null; rot: number };

export const usePlace = create<{ mode: PlaceMode | null; hover: HexId | null }>(() => ({ mode: null, hover: null }));

const setMode = (mode: PlaceMode | null) => usePlace.setState({ mode });
export const clearPlace = () => usePlace.setState({ mode: null, hover: null });

export function startBuild(seat: Seat) {
    setMode({ kind: "build", seat, x: takePreX(), planned: [], anchors: [], type: null, rot: 0 });
}

export function startFree(seat: Seat, decision: string, size: number) {
    setMode({ kind: "free", seat, decision, type: `enclosure${size}` as BuildingType, rot: 0 });
}

export function startSponsorPlace(seat: Seat, card: string, from: "hand" | number, type: BuildingType, x: number, decision?: { id: string; kind: "playSponsor" | "sponsorForMoney" }) {
    setMode({ kind: "sponsor", seat, type, rot: 0, card, from, x, ...(decision ? { decision } : {}) });
}

export function startManualPlace(seat: Seat) {
    setMode({ kind: "manual", seat, type: null, rot: 0 });
}

export function pickType(type: BuildingType) {
    const m = usePlace.getState().mode;
    if (m?.kind === "build" || m?.kind === "manual") setMode({ ...m, type, rot: 0 });
}

export function setX(x: number) {
    const m = usePlace.getState().mode;
    if (m?.kind === "build") setMode({ ...m, x: Math.max(0, x) });
}

/** 转一下（顺时针 60°；形状转了以后一样的方向会跳过） */
export function rotate(step = 1) {
    const m = usePlace.getState().mode;
    if (m === null || m.type === null) return;
    const n = shapesOf(m.type).length;
    setMode({ ...m, rot: (((m.rot + step) % n) + n) % n });
}

export function unplan(i: number) {
    const m = usePlace.getState().mode;
    if (m?.kind === "build") setMode({ ...m, planned: m.planned.filter((_, j) => j !== i), anchors: m.anchors.filter((_, j) => j !== i) });
}

export function plan(spec: BuildSpec, buildII: boolean, at: HexId, rot: number) {
    const m = usePlace.getState().mode;
    if (m?.kind !== "build") return;
    // I 面只能造一个：新选的替掉原来的；II 面接着加，加完回到"选建筑"
    const anchor = { at, rot };
    setMode({
        ...m,
        planned: buildII ? [...m.planned, spec] : [spec],
        anchors: buildII ? [...m.anchors, anchor] : [anchor],
        type: buildII ? null : m.type,
    });
}

/**
 * 已经放上去、还没确定的第 i 个建筑转一下：锚点那格不动，换到下一个能放的方向（整条建造指令问引擎）。
 * 哪个方向都放不下就不动，返回 false
 */
export function rotatePlanned(state: GameState, i: number): boolean {
    const m = usePlace.getState().mode;
    if (m?.kind !== "build" || !m.planned[i]) return false;
    const { at, rot } = m.anchors[i];
    const type = m.planned[i].building;
    const n = shapesOf(type).length;
    for (let k = 1; k < n; k++) {
        const r = (rot + k) % n;
        const hexes = hexesAt(type, r, at);
        const planned = m.planned.map((b, j) => (j === i ? { building: type, hexes } : b));
        if (validateMove(state, m.seat, { t: "build", x: m.x, builds: planned }) === null) {
            setMode({ ...m, planned, anchors: m.anchors.map((a, j) => (j === i ? { at, rot: r } : a)) });
            return true;
        }
    }
    return false;
}

// ---------- 形状和位置 ----------

/** 一种建筑的每个方向：相对"锚点"（离中心最近的那一格）的偏移。虚影的锚点跟着鼠标 */
const shapeCache = new Map<BuildingType, [number, number][][]>();
export function shapesOf(type: BuildingType): [number, number][][] {
    const hit = shapeCache.get(type);
    if (hit) return hit;
    const info = BUILDINGS[type];
    const out = orientations(info.shape, info.allowMirror).map((o) => {
        const cells = o.split(" ").map((c) => {
            const { q, r } = parseHex(c);
            return [q, r] as [number, number];
        });
        // 锚点：离几何中心最近的那一格（平顶格的像素位置）
        const px = cells.map(([q, r]) => [1.5 * q, Math.sqrt(3) * (r + q / 2)]);
        const cx = px.reduce((s, p) => s + p[0], 0) / px.length;
        const cy = px.reduce((s, p) => s + p[1], 0) / px.length;
        let best = 0;
        px.forEach((p, i) => {
            if (Math.hypot(p[0] - cx, p[1] - cy) < Math.hypot(px[best][0] - cx, px[best][1] - cy)) best = i;
        });
        const [aq, ar] = cells[best];
        return cells.map(([q, r]) => [q - aq, r - ar] as [number, number]);
    });
    shapeCache.set(type, out);
    return out;
}

/** 锚点放在 at 上，第 rot 个方向，占哪几格 */
export function hexesAt(type: BuildingType, rot: number, at: HexId): HexId[] {
    const { q, r } = parseHex(at);
    const shape = shapesOf(type)[rot % shapesOf(type).length];
    return shape.map(([dq, dr]) => `${q + dq},${r + dr}`);
}

/** 这一个放在这里，整条指令（建造：这次造的 + 它；免费饲养区：这一个决定）是什么 */
export function moveFor(mode: PlaceMode, hexes: HexId[]): Move {
    if (mode.kind === "free") return { t: "decide", id: mode.decision, choice: { kind: "freeEnclosure", hexes } };
    if (mode.kind === "sponsor") {
        const play = { card: mode.card, from: mode.from, building: hexes };
        if (mode.decision?.kind === "playSponsor") return { t: "decide", id: mode.decision.id, choice: { kind: "playSponsor", play } };
        if (mode.decision?.kind === "sponsorForMoney") return { t: "decide", id: mode.decision.id, choice: { kind: "sponsorForMoney", play } };
        return { t: "sponsors", x: mode.x, play };
    }
    if (mode.kind === "manual") return { t: "manual", op: { op: "build", building: mode.type!, hexes } };
    return { t: "build", x: mode.x, builds: [...mode.planned, { building: mode.type!, hexes }] };
}

export function checkAt(state: GameState, mode: PlaceMode, hexes: HexId[]): RuleError | null {
    return validateMove(state, mode.seat, moveFor(mode, hexes));
}

/** 当前这种建筑、这个方向，所有能放的位置（每个位置一组格子） */
export function legalSpots(state: GameState, mode: PlaceMode): HexId[][] {
    if (mode.type === null) return [];
    const map = zooMap(state.players[mode.seat].map);
    const out: HexId[][] = [];
    for (const h of map.hexes) {
        const hexes = hexesAt(mode.type, mode.rot, `${h.q},${h.r}`);
        if (checkAt(state, mode, hexes) === null) out.push(hexes);
    }
    return out;
}

/** 地图原图上的一点落在哪一格（平顶格，轴坐标四舍五入） */
export function hexAtPixel(state: GameState, seat: Seat, x: number, y: number): HexId {
    const { x0, y0, size } = zooMap(state.players[seat].map).layout;
    const fx = (x - x0) / size;
    const fy = (y - y0) / size;
    const q = (2 / 3) * fx;
    const r = -fx / 3 + (Math.sqrt(3) / 3) * fy;
    // 立方坐标取整
    let rq = Math.round(q);
    let rr = Math.round(r);
    const rs = Math.round(-q - r);
    const dq = Math.abs(rq - q);
    const dr = Math.abs(rr - r);
    const ds = Math.abs(rs - (-q - r));
    if (dq > dr && dq > ds) rq = -rr - rs;
    else if (dr > ds) rr = -rq - rs;
    return `${rq},${rr}`;
}

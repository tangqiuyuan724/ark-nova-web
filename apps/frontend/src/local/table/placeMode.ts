// 在地图上放建筑的状态（计划第 4 节"建造"那一行）：
//  - 建造行动：选一种建筑 → 地图上跟着鼠标出现虚影，R 键转向 → 点能放的位置加进"这次造的" → II 面可以接着造 → 确定。
//    放上去的建筑旁边有转向、取消两个小图标（12-17 18:07）；转的时候绕着锚点转，一圈 6 个方向（12-17 21:17）。
//    锚点是鼠标点的那格（没转过的建筑就是最左上那格，地图上画绿色小十字）；放上去以后它就定了，转过以后不一定还是最左上的
//  - 免费饲养区（地图左边、奖励板块给的）：建筑固定
//  - 赞助商牌带的独特建筑：打牌时接着放，放好就打出这张牌
//  - 动物能力免费放建筑（姿态、炫耀，M4-3）
//  - 工具箱放建筑
//    这几种只放一个：多格的点下去先摆在地图上，旁边有确认、转向、取消三个小图标（和建造一样），点确认才放（12-17 21:31）；
//    1 格的转了都一样，点下去就放
// 能不能放、要多少钱，都问引擎的 validateMove（把"这次造的"加上这一个，整条指令一起查），界面不重复写规则。
import {
    BUILDINGS,
    buildPlanError,
    engineerExtra,
    parseHex,
    sponsorById,
    sponsorPlayItems,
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

import { send, useLocalGame } from "../localGame";
import { clearStage, stageOrSend } from "./effectStage";
import { sendChecked } from "./confirm";
import { clearAct, takePreX } from "./actMode";

export type PlaceMode =
    /** anchors：每个"这次造的"放在哪格、哪个方向（确定前还能再转，M2-6） */
    /** hypnosis：回答催眠，用对象的建造卡（M4-5） */
    | { kind: "build"; seat: Seat; x: number; planned: BuildSpec[]; anchors: { at: HexId; rot: number }[]; type: BuildingType | null; rot: number; hypnosis?: boolean }
    /** spot：多格的建筑点下去先摆在这里，确认了才放（free、sponsor、manual、ability 都有，12-17 21:31） */
    | { kind: "free"; seat: Seat; decision: string; type: BuildingType; rot: number; spot?: Spot | null }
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
          spot?: Spot | null;
          hypnosis?: boolean;
          /** 变体赞助商卡行动前先做的那一样（M7-5-3） */
          extra?: string;
      }

    /** 工具箱：放 1 个建筑，照常的放置规则，不要钱（M2-5） */
    | { kind: "manual"; seat: Seat; type: BuildingType | null; rot: number; spot?: Spot | null }
    /** 动物能力免费放建筑（M4-3）：姿态（贩售亭、休憩亭里挑）、炫耀（鸟禽馆）；types 是能放的几种 */
    | { kind: "ability"; seat: Seat; decision: string; types: BuildingType[]; type: BuildingType | null; rot: number; spot?: Spot | null };

/** 摆在地图上还没确认的一个建筑：锚点在哪格、转了几次 */
export type Spot = { at: HexId; rot: number };
/** 只放一个建筑的几种（不是建造行动） */
export type OnePlace = Exclude<PlaceMode, { kind: "build" }>;

export const usePlace = create<{ mode: PlaceMode | null; hover: HexId | null }>(() => ({ mode: null, hover: null }));

const setMode = (mode: PlaceMode | null) => usePlace.setState({ mode });
export const clearPlace = () => usePlace.setState({ mode: null, hover: null });

export function startBuild(seat: Seat, hypnosis = false) {
    setMode({ kind: "build", seat, x: takePreX(), planned: [], anchors: [], type: null, rot: 0, ...(hypnosis ? { hypnosis: true } : {}) });
}

/** 建筑固定的几种：方向挑第一个哪里能放下的（12-17 21:49：以前固定是第 0 个，那个方向哪都放不下时地图上一格都不亮，放不了） */
const withWorkingRot = (mode: PlaceMode, state?: GameState): PlaceMode => ({ ...mode, rot: (state && workingRots(state, mode)[0]) ?? 0 });

export function startFree(seat: Seat, decision: string, size: number, state?: GameState) {
    setMode(withWorkingRot({ kind: "free", seat, decision, type: `enclosure${size}` as BuildingType, rot: 0 }, state));
}

export function startSponsorPlace(
    seat: Seat,
    card: string,
    from: "hand" | number,
    type: BuildingType,
    x: number,
    decision?: { id: string; kind: "playSponsor" | "sponsorForMoney" },
    state?: GameState,
    hypnosis = false,
    extra?: string,
) {
    setMode(withWorkingRot({ kind: "sponsor", seat, type, rot: 0, card, from, x, ...(decision ? { decision } : {}), ...(hypnosis ? { hypnosis: true } : {}), ...(extra ? { extra } : {}) }, state));
}

/** 动物能力免费放建筑：放得下的只有一种就直接选上（方向挑一个放得下的） */
export function startAbilityPlace(seat: Seat, decision: string, types: BuildingType[], state: GameState) {
    const mode: PlaceMode = { kind: "ability", seat, decision, types, type: null, rot: 0 };
    const placeable = types.filter((t) => placeableType(state, mode, t));
    if (placeable.length !== 1) return setMode(mode);
    const next = { ...mode, type: placeable[0] };
    setMode({ ...next, rot: workingRots(state, next)[0] ?? 0 });
}

export function startManualPlace(seat: Seat) {
    setMode({ kind: "manual", seat, type: null, rot: 0 });
}

/** 选一种建筑：方向挑第一个哪里能放下的（12-17 18:07：不再写"这个方向放不下，转一下"） */
export function pickType(type: BuildingType, state?: GameState) {
    const m = usePlace.getState().mode;
    if (m?.kind !== "build" && m?.kind !== "manual" && m?.kind !== "ability") return;
    const next = m.kind === "build" ? { ...m, type, rot: 0 } : { ...m, type, rot: 0, spot: null };
    const rots = state ? workingRots(state, next) : [];
    setMode({ ...next, rot: rots[0] ?? 0 });
}

export function setX(x: number) {
    const m = usePlace.getState().mode;
    if (m?.kind === "build") setMode({ ...m, x: Math.max(0, x) });
}

/**
 * 虚影转一下（绕跟着鼠标的锚点顺时针 60°）。
 * 给了 state 就跳过哪里都放不下的方向（都放不下就照常转）
 */
export function rotate(step = 1, state?: GameState) {
    const m = usePlace.getState().mode;
    if (m === null || m.type === null) return;
    const n = shapesOf(m.type).length;
    const ok = state ? new Set(workingRots(state, m)) : null;
    let r = m.rot;
    for (let k = 0; k < n; k++) {
        r = (((r + step) % n) + n) % n;
        if (ok === null || ok.size === 0 || ok.has(r)) break;
    }
    setMode({ ...m, rot: r });
}

/** 这次造的整条建造指令 */
export const buildMove = (m: Extract<PlaceMode, { kind: "build" }>): Extract<Move, { t: "build" }> => ({ t: "build", x: m.x, builds: m.planned, ...(m.hypnosis ? { hypnosis: true } : {}) });

/** 确认建造（小窗的"建造"按钮、地图上的对勾都是这个）：发出去，成了就退出放建筑 */
export function confirmBuild(m: Extract<PlaceMode, { kind: "build" }>): boolean {
    if (m.planned.length === 0) return false;
    // 盖住好莱坞山的 H 格要翻牌库（M5-7）：先弹框问，点了才造（12-18 13:00）
    return sendChecked(useLocalGame.getState().state!, m.seat, buildMove(m), clearPlace);
}

export function unplan(i: number) {
    const m = usePlace.getState().mode;
    if (m?.kind === "build") setMode({ ...m, planned: m.planned.filter((_, j) => j !== i), anchors: m.anchors.filter((_, j) => j !== i) });
}

export function plan(spec: BuildSpec, buildII: boolean, at: HexId, rot: number, state?: GameState) {
    const m = usePlace.getState().mode;
    if (m?.kind !== "build") return;
    // I 面只能造一个：新选的替掉原来的；II 面接着加，加完回到"选建筑"。
    // 工程师（217，M5-3）：再放一个和放好的一样的，是多造的那 1 个，接着加
    const anchor = { at, rot };
    const add = buildII || (state !== undefined && (engineerCanAdd(state, m, spec.building) || variantCanAdd(state, m, spec.building)));
    setMode({
        ...m,
        planned: add ? [...m.planned, spec] : [spec],
        anchors: add ? [...m.anchors, anchor] : [anchor],
        type: buildII ? null : m.type,
    });
}

/**
 * 变体建造（M7-5-2）：建造 I 面放好一个以后，再加这一种也合规矩（粉亭建 / 黑亭建额外的休憩亭 / 贩售亭）。
 * 只看种类、不管放哪，放哪由 checkAt 问引擎
 */
export function variantCanAdd(state: GameState, m: Extract<PlaceMode, { kind: "build" }>, type: BuildingType): boolean {
    if (m.planned.length === 0) return false;
    const variant = state.players[m.seat].actionSlots.find((c) => c.type === "build")?.variant ?? 0;
    if (variant !== 1 && variant !== 2) return false;
    return buildPlanError(state, m.seat, m.x, [...m.planned.map((b) => b.building), type]) === null;
}

/** 工程师：这次造的里再加一个 type 是不是"多造的那 1 个"（放好的里有这种、还没多造过、不是特殊饲养区） */
export function engineerCanAdd(state: GameState, m: Extract<PlaceMode, { kind: "build" }>, type: BuildingType): boolean {
    if (!m.planned.some((b) => b.building === type)) return false;
    const extra = engineerExtra(state.players[m.seat], [...m.planned, { building: type, hexes: [] }]);
    return extra === type;
}

/**
 * 已经放上去、还没确定的第 i 个建筑转一下：绕着放上去时定下的锚点顺时针转 60°。
 * 放不下的方向也照样转过去（12-17 23:25），这时地图上不出确认按钮，转到放得下的方向再出来
 */
export function rotatePlanned(state: GameState, i: number, step: 1 | -1 = 1): boolean {
    const m = usePlace.getState().mode;
    if (m?.kind !== "build") return false;
    const next = nextPlannedRot(state, m, i, step);
    if (next === null) return false;
    setMode({ ...m, planned: next.planned, anchors: m.anchors.map((a, j) => (j === i ? { at: a.at, rot: next.rot } : a)) });
    return true;
}

/** 第 i 个"这次造的"转一下是什么样（放不放得下都转）；只有 1 个方向的是 null（地图上就不画转向图标） */
export function nextPlannedRot(_state: GameState, m: Extract<PlaceMode, { kind: "build" }>, i: number, step: 1 | -1 = 1): { rot: number; planned: BuildSpec[] } | null {
    if (!m.planned[i] || !m.anchors[i]) return null;
    const { at, rot } = m.anchors[i];
    const type = m.planned[i].building;
    const n = shapesOf(type).length;
    if (n < 2) return null;
    // step = -1：逆时针（12-18 13:02）
    const r = (((rot + step) % n) + n) % n;
    const hexes = hexesAt(type, r, at);
    return { rot: r, planned: m.planned.map((b, j) => (j === i ? { building: type, hexes } : b)) };
}

/** 第 i 个"这次造的"（连同它前面的）放得下吗：放不下的画红边 */
export const plannedOk = (state: GameState, m: Extract<PlaceMode, { kind: "build" }>, i: number) =>
    validateMove(state, m.seat, { ...buildMove(m), builds: m.planned.slice(0, i + 1) }) === null;

// ---------- 只放一个的：先摆上去，确认了才放（12-17 21:31） ----------

/** 这种建筑点下去要不要先摆着等确认：转了不一样（多格）的要 */
export const needsConfirm = (type: BuildingType) => shapesOf(type).length > 1;

/** 这几格都在地图上吗（放不下的地方也能摆，但不能摆到地图外面去） */
export function onMap(state: GameState, seat: Seat, hexes: readonly HexId[]): boolean {
    const ids = new Set(zooMap(state.players[seat].map).hexes.map((h) => `${h.q},${h.r}`));
    return hexes.every((h) => ids.has(h));
}

/** 摆着的那个占哪几格 */
export const spotHexes = (m: OnePlace): HexId[] | null => (m.spot && m.type ? hexesAt(m.type, m.spot.rot, m.spot.at) : null);

/**
 * 点了地图上一格：多格的摆上去（再点别处就换到别处），1 格的放得下就直接放。
 * 放不下的地方也摆上去（12-17 23:48），只是不出确认按钮；ok 是这里放不放得下
 */
export function placeOne(m: OnePlace, at: HexId, hexes: HexId[], ok = true): boolean {
    if ((m.type && needsConfirm(m.type)) || !ok) {
        setMode({ ...m, spot: { at, rot: m.rot } });
        return true;
    }
    return commitOne(m, hexes);
}

/** 确认（地图上的对勾）：发出去，成了就退出放建筑 */
export function commitOne(m: OnePlace, hexes: HexId[] | null = spotHexes(m)): boolean {
    if (hexes === null) return false;
    // 赞助商牌带的建筑（M5-2）：几样效果好几样的，先摆着等点先后，点完才连建筑一起打出去
    if (m.kind === "sponsor") {
        const state = useLocalGame.getState().state!;
        if (validateMove(state, m.seat, moveFor(m, hexes)) !== null) return send(m.seat, moveFor(m, hexes)); // 发不出去：照常报原因
        const items = sponsorPlayItems(state, m.seat, sponsorById(m.card)!);
        clearPlace();
        // 要翻开牌库的牌（斑鬣狗园的狩猎）先弹框问（12-18 00:41）
        return stageOrSend(m.seat, m.card, items, (first) =>
            sendChecked(state, m.seat, withFirst(moveFor(m, hexes), first), () => {
                clearStage();
                if (!m.decision) clearAct();
            }),
        );
    }
    // 免费放的建筑盖住 H 格也要翻牌库：先弹框问（12-18 13:00）
    return sendChecked(useLocalGame.getState().state!, m.seat, moveFor(m, hexes), clearPlace);
}

/** 取消摆着的（地图上的叉）：回到跟着鼠标的虚影 */
export function unspot() {
    const m = usePlace.getState().mode;
    if (m && m.kind !== "build") setMode({ ...m, spot: null });
}

/** 摆着的那个转一下：绕锚点顺时针 60°，放不下的方向也转过去（12-17 23:25：那时不出确认按钮） */
export function rotateSpot(state: GameState, step: 1 | -1 = 1): boolean {
    const m = usePlace.getState().mode;
    if (!m || m.kind === "build") return false;
    const r = nextSpotRot(state, m, step);
    if (r === null || !m.spot) return false;
    setMode({ ...m, spot: { at: m.spot.at, rot: r } });
    return true;
}

/** 摆着的那个转一下是第几个方向；只有 1 个方向的是 null（地图上就不画转向图标） */
export function nextSpotRot(_state: GameState, m: OnePlace, step: 1 | -1 = 1): number | null {
    if (!m.spot || !m.type) return null;
    const n = shapesOf(m.type).length;
    return n < 2 ? null : (((m.spot.rot + step) % n) + n) % n;
}

// ---------- 形状和位置 ----------

/**
 * 一种建筑的每个方向：相对"锚点"的偏移。转一次是顺时针 60°，一圈 6 个方向（12-17 21:17）。
 * 锚点是没转的时候最左上那格（最左边一列里最上面那格）；转的时候绕着锚点转，锚点那格不动，
 * 转过以后它不一定还是最左上那格。虚影的锚点跟着鼠标；放上去以后锚点就定了，再转也是绕着它转。
 * 只有 1 格的建筑转了都一样，只算 1 个方向（不出转向按钮）
 */
const ROTATIONS = 6;
const shapeCache = new Map<BuildingType, [number, number][][]>();
export function shapesOf(type: BuildingType): [number, number][][] {
    const hit = shapeCache.get(type);
    if (hit) return hit;
    const cells = BUILDINGS[type].shape.map(({ q, r }) => [q, r] as [number, number]);
    // 锚点：最左边一列里最上面那格
    let best = 0;
    cells.forEach(([q, r], i) => {
        const [bq, br] = cells[best];
        if (q < bq || (q === bq && r < br)) best = i;
    });
    const [aq, ar] = cells[best];
    let cur = cells.map(([q, r]) => [q - aq, r - ar] as [number, number]);
    const out: [number, number][][] = [];
    const seen = new Set<string>();
    for (let k = 0; k < ROTATIONS; k++) {
        const key = cur.map(([q, r]) => `${q},${r}`).sort().join(" ");
        if (!seen.has(key)) {
            seen.add(key);
            out.push(cur);
        }
        cur = cur.map(([q, r]) => [-r, q + r] as [number, number]); // 绕锚点顺时针转 60°（和引擎的 rotate 一样）
    }
    shapeCache.set(type, out);
    return out;
}

/** 锚点放在 at 上，转了 rot 次，占哪几格（按 q、r 排好，和引擎列的候选一个顺序） */
export function hexesAt(type: BuildingType, rot: number, at: HexId): HexId[] {
    const { q, r } = parseHex(at);
    const shape = shapesOf(type)[rot % shapesOf(type).length];
    return shape
        .map(([dq, dr]) => [q + dq, r + dr] as const)
        .sort((a, b) => a[0] - b[0] || a[1] - b[1])
        .map(([hq, hr]) => `${hq},${hr}`);
}

/** 赞助商牌那条指令加上先后（M5-2） */
/** 先结算哪一样（12-18 13:10：点一样马上结算一样） */
function withFirst(move: Move, first: string | undefined): Move {
    if (first === undefined) return move;
    if (move.t === "sponsors" && move.play) return { ...move, play: { ...move.play, first } };
    if (move.t === "decide" && (move.choice.kind === "playSponsor" || move.choice.kind === "sponsorForMoney") && move.choice.play)
        return { ...move, choice: { ...move.choice, play: { ...move.choice.play, first } } } as Move;
    return move;
}

/** 这一个放在这里，整条指令（建造：这次造的 + 它；免费饲养区：这一个决定）是什么 */
export function moveFor(mode: PlaceMode, hexes: HexId[]): Move {
    if (mode.kind === "free") return { t: "decide", id: mode.decision, choice: { kind: "freeEnclosure", hexes } };
    if (mode.kind === "sponsor") {
        const play = { card: mode.card, from: mode.from, building: hexes };
        if (mode.decision?.kind === "playSponsor") return { t: "decide", id: mode.decision.id, choice: { kind: "playSponsor", play } };
        if (mode.decision?.kind === "sponsorForMoney") return { t: "decide", id: mode.decision.id, choice: { kind: "sponsorForMoney", play } };
        return { t: "sponsors", x: mode.x, play, ...(mode.extra ? { extra: mode.extra } : {}), ...(mode.hypnosis ? { hypnosis: true } : {}) };
    }
    if (mode.kind === "manual") return { t: "manual", op: { op: "build", building: mode.type!, hexes } };
    if (mode.kind === "ability") return { t: "decide", id: mode.decision, choice: { kind: "placeBuilding", building: mode.type!, hexes } };
    return { t: "build", x: mode.x, builds: [...mode.planned, { building: mode.type!, hexes }], ...(mode.hypnosis ? { hypnosis: true } : {}) };
}

export function checkAt(state: GameState, mode: PlaceMode, hexes: HexId[]): RuleError | null {
    // 建造 I 面只造一个：再点一个位置是换掉放好的那个，所以不连着放好的一起查
    const replace = mode.kind === "build" && mode.planned.length > 0 && !buildUpgraded(state, mode.seat) && !(mode.type && (engineerCanAdd(state, mode, mode.type) || variantCanAdd(state, mode, mode.type)));
    const m = replace ? { ...mode, planned: [] } : mode;
    return validateMove(state, mode.seat, moveFor(m, hexes));
}

const buildUpgraded = (state: GameState, seat: Seat) => state.players[seat].actionSlots.find((c) => c.type === "build")!.upgraded;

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

/** 当前这种建筑哪些方向地图上能放下（至少一个位置） */
export function workingRots(state: GameState, mode: PlaceMode): number[] {
    if (mode.type === null) return [];
    const out: number[] = [];
    for (let r = 0; r < shapesOf(mode.type).length; r++) if (canPlace(state, { ...mode, rot: r })) out.push(r);
    return out;
}

/** 这种建筑（任何方向）地图上有没有地方放：放建筑的小窗只列能放的（12-17 18:07） */
export function placeableType(state: GameState, mode: PlaceMode, type: BuildingType): boolean {
    const m = { ...mode, type } as PlaceMode;
    for (let r = 0; r < shapesOf(type).length; r++) if (canPlace(state, { ...m, rot: r })) return true;
    return false;
}

function canPlace(state: GameState, mode: PlaceMode): boolean {
    const map = zooMap(state.players[mode.seat].map);
    for (const h of map.hexes) if (checkAt(state, mode, hexesAt(mode.type!, mode.rot, `${h.q},${h.r}`)) === null) return true;
    return false;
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

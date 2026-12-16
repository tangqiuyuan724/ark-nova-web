// 自己的动物园（能点的版本）：地图 + 放建筑。
//  - 轮到你、还没做主行动：建造卡描边，点它进"建造"：右边那栏换成建造面板（选建筑、定 X 标记），地图上虚影跟着鼠标走
//    （面板不放在地图上面：放上面会把地图往下挤，正要放的时候地图跑了）
//  - R 键或滚轮转向，Esc 不造了；能放的位置描叶绿边，虚影能放是绿边、放不了是珊瑚边（提示条写原因）
//  - 有"免费饲养区"的决定时自动进放置，点下去就放；哪里都放不下时有"跳过"
import {
    BUILDABLE_TYPES,
    BUILDINGS,
    BUILD_COST_PER_HEX,
    strengthOf,
    validateMainAction,
    validateMove,
    zooMap,
    type BuildingType,
    type GameState,
    type HexId,
    type Move,
    type PlayerState,
    type Seat,
} from "@ark/engine";
import { useEffect, useMemo, useRef } from "react";

import { buildingLabel, RULE_ERROR_TEXT } from "../labels";
import { send } from "../localGame";
import { hexPoints, MAP_H, MAP_W } from "./geometry";
import {
    checkAt,
    clearPlace,
    hexAtPixel,
    hexesAt,
    legalSpots,
    pickType,
    plan,
    rotate,
    setX,
    shapesOf,
    startBuild,
    startFree,
    unplan,
    usePlace,
    type PlaceMode,
} from "./placeMode";
import { Building, ZooBoard } from "./ZooBoard";

export function ZooTable({ state, view, seat, actor, color }: { state: GameState; view: GameState; seat: Seat; actor: Seat | null; color: string }) {
    const mode = usePlace((s) => s.mode);
    const hover = usePlace((s) => s.hover);
    const svg = useRef<SVGSVGElement>(null);
    const mine = actor === seat;
    const active = mode !== null && mode.seat === seat && mine ? mode : null;

    // 有"免费饲养区"的决定：自动进放置
    const free = mine ? state.pending.find((d) => d.seat === seat && d.kind === "freeEnclosure") : undefined;
    useEffect(() => {
        const m = usePlace.getState().mode;
        if (free?.kind === "freeEnclosure" && (m === null || m.kind !== "free" || m.decision !== free.id)) startFree(seat, free.id, free.size);
        if (!free && m?.kind === "free") clearPlace();
    }, [free, seat]);
    // 换人、撤销以后，放置状态对不上了就清掉
    useEffect(() => {
        const m = usePlace.getState().mode;
        if (m !== null && m.seat !== actor) clearPlace();
    }, [actor]);

    const canBuild = mine && validateMainAction(state, seat, 0) === null;
    const legal = useMemo(() => (active && active.type ? legalSpots(state, active) : []), [state, active]);
    const legalSet = useMemo(() => new Set(legal.flat()), [legal]);

    // R 键转向，Esc 不造了；滚轮转向（要原生的监听，React 的 onWheel 拦不住页面滚动）
    useEffect(() => {
        if (!active) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.target instanceof HTMLInputElement) return;
            if (e.key === "r" || e.key === "R") rotate(e.shiftKey ? -1 : 1);
            if (e.key === "Escape" && active.kind === "build") clearPlace();
        };
        window.addEventListener("keydown", onKey);
        const el = svg.current;
        const onWheel = (e: WheelEvent) => {
            if (!usePlace.getState().mode?.type) return;
            e.preventDefault();
            rotate(e.deltaY > 0 ? 1 : -1);
        };
        el?.addEventListener("wheel", onWheel, { passive: false });
        return () => {
            window.removeEventListener("keydown", onKey);
            el?.removeEventListener("wheel", onWheel);
        };
    }, [active]);

    const toHex = (e: React.PointerEvent | React.MouseEvent): HexId | null => {
        const el = svg.current;
        const ctm = el?.getScreenCTM();
        if (!el || !ctm) return null;
        const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
        if (pt.y > MAP_H) return null;
        return hexAtPixel(state, seat, pt.x, pt.y);
    };

    const ghost = active && active.type && hover ? hexesAt(active.type, active.rot, hover) : null;
    const ghostErr = ghost && active ? checkAt(state, active, ghost) : null;
    const map = zooMap(state.players[seat].map);

    const onClick = (e: React.MouseEvent) => {
        if (!active || !active.type) return;
        const at = toHex(e);
        if (at === null) return;
        const hexes = hexesAt(active.type, active.rot, at);
        if (checkAt(state, active, hexes) !== null) return;
        if (active.kind === "free") {
            if (send(seat, { t: "decide", id: active.decision, choice: { kind: "freeEnclosure", hexes } })) clearPlace();
            return;
        }
        plan({ building: active.type, hexes }, isUpgraded(state.players[seat]));
    };

    const overlay = active ? (
        <g className="zt-overlay">
            {active.kind === "build" &&
                active.planned.map((b, i) => (
                    <g key={i} className="zt-planned">
                        <Building id={`zt-plan-${i}`} b={{ type: b.building, hexes: b.hexes, occupied: false }} map={map} />
                    </g>
                ))}
            {[...legalSet].map((h) => (
                <polygon key={h} className="zt-legal" points={hexPoints(map, h, 0.92)} />
            ))}
            {ghost && active.type && (
                <g className={`zt-ghost ${ghostErr ? "bad" : "ok"}`}>
                    {ghostErr === null && <Building id="zt-ghost" b={{ type: active.type, hexes: ghost, occupied: false }} map={map} />}
                    {ghost.map((h) => (
                        <polygon key={h} className="zt-ghost-edge" points={hexPoints(map, h, 0.97)} />
                    ))}
                </g>
            )}
            {/* 接鼠标的透明层 */}
            <rect
                x={0}
                y={0}
                width={MAP_W}
                height={MAP_H}
                fill="transparent"
                style={{ cursor: active.type ? (ghostErr === null && ghost ? "pointer" : "not-allowed") : "default" }}
                onPointerMove={(e) => {
                    const h = toHex(e);
                    if (h !== usePlace.getState().hover) usePlace.setState({ hover: h });
                }}
                onPointerLeave={() => usePlace.setState({ hover: null })}
                onClick={onClick}
            />
        </g>
    ) : null;

    return (
        <div className="zt">
            <ZooBoard
                ref={svg}
                p={view.players[seat]}
                color={color}
                overlay={overlay}
                cardReady={(t) => t === "build" && canBuild && active === null}
                cardOn={active?.kind === "build" ? "build" : null}
                onCard={(t) => t === "build" && startBuild(seat)}
            />
        </div>
    );
}

const isUpgraded = (p: PlayerState) => p.actionSlots.find((c) => c.type === "build")!.upgraded;

/** 现在是不是在给 seat 放建筑（桌面用它决定右边那栏显示建造面板还是手牌） */
export function usePlacingFor(seat: Seat, actor: Seat | null): boolean {
    const mode = usePlace((s) => s.mode);
    return mode !== null && mode.seat === seat && actor === seat;
}

/** 建造面板（放在地图右边那栏）：鼠标停在地图哪里、那里能不能放，跟着地图上的虚影一起变 */
export function PlacePanel({ state, seat }: { state: GameState; seat: Seat }) {
    const mode = usePlace((s) => s.mode);
    const hover = usePlace((s) => s.hover);
    const legal = useMemo(() => (mode && mode.type ? legalSpots(state, mode) : []), [state, mode]);
    if (mode === null) return null;
    const ghost = mode.type && hover ? hexesAt(mode.type, mode.rot, hover) : null;
    const ghostErr = ghost ? checkAt(state, mode, ghost) : null;
    return <PlaceBar state={state} p={state.players[seat]} mode={mode} ghostErr={ghostErr} legalCount={legal.length} />;
}

/** 建造时选建筑、X 标记、这次造的、确定；放免费饲养区时只有提示和转向 */
function PlaceBar({ state, p, mode, ghostErr, legalCount }: { state: GameState; p: PlayerState; mode: PlaceMode; ghostErr: ReturnType<typeof checkAt> | null; legalCount: number }) {
    const turnHint = mode.type && shapesOf(mode.type).length > 1 ? "R 键或滚轮转向" : null;
    const where =
        mode.type === null
            ? "先选一种建筑"
            : ghostErr
              ? `这里放不了：${RULE_ERROR_TEXT[ghostErr]}`
              : legalCount === 0
                ? shapesOf(mode.type).length > 1
                    ? "这个方向哪里都放不下，转一下试试"
                    : "哪里都放不下"
                : "点地图上描绿边的地方放下";

    if (mode.kind === "free") {
        const skip: Move = { t: "decide", id: mode.decision, choice: { kind: "freeEnclosure", hexes: null } };
        const canSkip = validateMove(state, mode.seat, skip) === null;
        return (
            <div className="zt-bar">
                <p className="zt-title">
                    放一个免费的{buildingLabel(mode.type)}
                    <small>
                        {where}
                        {turnHint && `，${turnHint}`}
                    </small>
                </p>
                <div className="zt-row">
                    <button className="lp-btn" onClick={() => rotate(1)} disabled={!turnHint}>
                        转一下
                    </button>
                    {canSkip && (
                        <button className="lp-btn" onClick={() => send(mode.seat, skip)}>
                            哪里都放不下，跳过
                        </button>
                    )}
                </div>
            </div>
        );
    }

    const upgraded = isUpgraded(p);
    const strength = strengthOf(state, mode.seat, "build", mode.x);
    const used = mode.planned.reduce((s, b) => s + BUILDINGS[b.building].size, 0);
    const left = upgraded ? strength - used : strength;
    const cost = used * BUILD_COST_PER_HEX;
    const move: Move = { t: "build", x: mode.x, builds: mode.planned };
    const err = mode.planned.length > 0 ? validateMove(state, mode.seat, move) : null;
    const has = (t: BuildingType) => p.buildings.some((b) => b.type === t);

    const reason = (t: BuildingType): string | null => {
        const info = BUILDINGS[t];
        if (info.needsBuildII && !upgraded) return "要建造 II";
        if (info.unique && has(t)) return "已经有了";
        if (upgraded && mode.planned.some((b) => b.building === t)) return "这次造过了";
        if (info.size > left) return "格数不够";
        return null;
    };

    return (
        <div className="zt-bar">
            <p className="zt-title">
                建造 {upgraded ? "II" : "I"}，强度 {strength}
                <small>
                    {upgraded ? `能造好几个不同的，格数加起来 ≤ ${strength}，还剩 ${left} 格` : `造 1 个，最多 ${strength} 格`}；每格 {BUILD_COST_PER_HEX} 元
                </small>
            </p>
            <div className="zt-row">
                <span className="zt-x">
                    花 X 标记
                    <button className="lp-btn" onClick={() => setX(mode.x - 1)} disabled={mode.x === 0} aria-label="少花一个">
                        −
                    </button>
                    <b className="lp-num">{mode.x}</b>
                    <button className="lp-btn" onClick={() => setX(mode.x + 1)} disabled={mode.x >= p.xTokens} aria-label="多花一个">
                        +
                    </button>
                    <small>手上 {p.xTokens} 个</small>
                </span>
            </div>
            <div className="zt-palette" role="radiogroup" aria-label="造哪种建筑">
                {BUILDABLE_TYPES.map((t) => {
                    const why = reason(t);
                    const on = mode.type === t;
                    const size = BUILDINGS[t].size;
                    return (
                        <button key={t} role="radio" aria-checked={on} className={`zt-pick${on ? " on" : ""}`} disabled={why !== null} title={why ?? undefined} onClick={() => pickType(t)}>
                            <b>{buildingLabel(t)}</b>
                            <small>{why ?? `${size} 格，${size * BUILD_COST_PER_HEX} 元`}</small>
                        </button>
                    );
                })}
            </div>
            <p className="zt-where">
                {where}
                {turnHint && mode.type && `，${turnHint}`}
            </p>
            {mode.planned.length > 0 && (
                <div className="zt-row">
                    <span className="zt-planned-list">
                        这次造：
                        {mode.planned.map((b, i) => (
                            <span key={i} className="lp-chip">
                                {buildingLabel(b.building)}
                                <button onClick={() => unplan(i)} aria-label={`不造${buildingLabel(b.building)}了`}>
                                    ×
                                </button>
                            </span>
                        ))}
                    </span>
                </div>
            )}
            <div className="zt-row">
                <button
                    className="lp-btn lp-btn-main"
                    disabled={mode.planned.length === 0 || err !== null}
                    title={err ? RULE_ERROR_TEXT[err] : undefined}
                    onClick={() => send(mode.seat, move) && clearPlace()}
                >
                    {mode.planned.length === 0 ? "建造" : `建造（${cost} 元）`}
                </button>
                {err && <small className="zt-err">{RULE_ERROR_TEXT[err]}</small>}
                <button className="lp-btn lp-btn-ghost" onClick={clearPlace}>
                    不造了
                </button>
            </div>
        </div>
    );
}

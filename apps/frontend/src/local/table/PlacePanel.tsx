// 放建筑时地图右边那栏的面板：建造（选建筑、X 标记、这次造的、确定）、免费饲养区、赞助商的独特建筑。
// 鼠标停在地图哪里、那里能不能放，跟着地图上的虚影一起变。
import {
    BUILDABLE_TYPES,
    BUILDINGS,
    BUILD_COST_PER_HEX,
    strengthOf,
    validateMove,
    type BuildingType,
    type GameState,
    type Move,
    type PlayerState,
    type Seat,
} from "@ark/engine";
import { useMemo } from "react";

import { buildingLabel, cardName, RULE_ERROR_TEXT } from "../labels";
import { send } from "../localGame";
import { checkAt, clearPlace, hexesAt, legalSpots, pickType, rotate, setX, shapesOf, unplan, usePlace, type PlaceMode } from "./placeMode";

/** 现在是不是在给 seat 放建筑（桌面用它决定右边那栏显示放置面板还是手牌） */
export function usePlacingFor(seat: Seat, actor: Seat | null): boolean {
    const mode = usePlace((s) => s.mode);
    return mode !== null && mode.seat === seat && actor === seat;
}

export function PlacePanel({ state, seat }: { state: GameState; seat: Seat }) {
    const mode = usePlace((s) => s.mode);
    const hover = usePlace((s) => s.hover);
    const legal = useMemo(() => (mode && mode.type ? legalSpots(state, mode) : []), [state, mode]);
    if (mode === null) return null;
    const ghost = mode.type && hover ? hexesAt(mode.type, mode.rot, hover) : null;
    const ghostErr = ghost ? checkAt(state, mode, ghost) : null;
    return <PlaceBar state={state} p={state.players[seat]} mode={mode} ghostErr={ghostErr} legalCount={legal.length} />;
}

const isBuildUpgraded = (p: PlayerState) => p.actionSlots.find((c) => c.type === "build")!.upgraded;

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

    if (mode.kind === "free" || mode.kind === "sponsor") {
        const skip: Move | null = mode.kind === "free" ? { t: "decide", id: mode.decision, choice: { kind: "freeEnclosure", hexes: null } } : null;
        const canSkip = skip !== null && validateMove(state, mode.seat, skip) === null;
        return (
            <div className="zt-bar">
                <p className="zt-title">
                    {mode.kind === "free" ? `放一个免费的${buildingLabel(mode.type)}` : `打出「${cardName(mode.card)}」：放它的建筑`}
                    <small>
                        {where}
                        {turnHint && `，${turnHint}`}
                    </small>
                </p>
                <div className="zt-row">
                    <button className="lp-btn" onClick={() => rotate(1)} disabled={!turnHint}>
                        转一下
                    </button>
                    {canSkip && skip && (
                        <button className="lp-btn" onClick={() => send(mode.seat, skip)}>
                            哪里都放不下，跳过
                        </button>
                    )}
                    {mode.kind === "sponsor" && (
                        <button className="lp-btn lp-btn-ghost" onClick={clearPlace}>
                            不打这张了
                        </button>
                    )}
                </div>
            </div>
        );
    }

    if (mode.kind === "manual") {
        return (
            <div className="zt-bar">
                <p className="zt-title">
                    工具箱：放 1 个建筑
                    <small>照常的放置规则，不要钱；牌上写着送什么建筑就放什么</small>
                </p>
                <div className="zt-palette" role="radiogroup" aria-label="放哪种建筑">
                    {BUILDABLE_TYPES.map((t) => (
                        <button key={t} role="radio" aria-checked={mode.type === t} className={`zt-pick${mode.type === t ? " on" : ""}`} onClick={() => pickType(t)}>
                            <b>{buildingLabel(t)}</b>
                            <small>{BUILDINGS[t].size} 格</small>
                        </button>
                    ))}
                </div>
                <p className="zt-where">
                    {where}
                    {turnHint && mode.type && `，${turnHint}`}
                </p>
                <div className="zt-row">
                    <button className="lp-btn" onClick={() => rotate(1)} disabled={!turnHint}>
                        转一下
                    </button>
                    <button className="lp-btn lp-btn-ghost" onClick={clearPlace}>
                        不放了
                    </button>
                </div>
            </div>
        );
    }

    const upgraded = isBuildUpgraded(p);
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
            <XStepper x={mode.x} max={p.xTokens} onChange={setX} />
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

/** 花 X 标记：− n +，旁边写手上有几个 */
export function XStepper({ x, max, onChange }: { x: number; max: number; onChange: (x: number) => void }) {
    return (
        <div className="zt-row">
            <span className="zt-x">
                花 X 标记
                <button className="lp-btn" onClick={() => onChange(x - 1)} disabled={x === 0} aria-label="少花一个">
                    −
                </button>
                <b className="lp-num">{x}</b>
                <button className="lp-btn" onClick={() => onChange(x + 1)} disabled={x >= max} aria-label="多花一个">
                    +
                </button>
                <small>手上 {max} 个</small>
            </span>
        </div>
    );
}

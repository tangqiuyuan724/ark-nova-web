// 放建筑的小窗（12-17 18:07：从底部行动栏挪到能拖的小窗）：建造（选建筑、确定）、免费饲养区、赞助商的独特建筑、工具箱放建筑、
// 动物能力免费放建筑（姿态、炫耀，M4-3）。
//  - 只列现在能造、地图上放得下的建筑；不写小字提示（为什么不能造、这个方向放不下……）
//  - 放上去的建筑在地图上自己旁边有转向、取消两个小图标（ZooTable），这里不再列"这次造的"
//  - 方向：选建筑时自动挑一个放得下的方向；"转向 R"只在别的方向也放得下时出现
//  - 建筑画实际的样子，不写名字（12-17 22:36）
//  - 动物能力免费放建筑：上面写还剩几个（12-17 21:31）
import {
    abilityLabel,
    buildableTypes,
    BUILDINGS,
    BUILD_COST_PER_HEX,
    buildCost,
    buildLimit,
    buildPlanError,
    cardState,
    engineerExtra,
    isUpgraded,
    strengthOf,
    validateMove,
    type BuildingType,
    type GameState,
    type Move,
    type Seat,
} from "@ark/engine";
import { useMemo } from "react";

import { buildingLabel, cardName, RULE_ERROR_TEXT } from "../labels";
import { send } from "../localGame";
import { FloatWindow } from "./FloatWindow";
import { ACTION_ICON, Ico } from "./Icon";
import { BuildingIcon } from "./BuildingIcon";
import { inHypnosis } from "./actMode";
import { buildMove, clearPlace, confirmBuild, engineerCanAdd, pickType, variantCanAdd, placeableType, rotate, usePlace, workingRots, type PlaceMode } from "./placeMode";

/** 现在是不是在给 seat 放建筑 */
export function usePlacingFor(seat: Seat, actor: Seat | null): boolean {
    const mode = usePlace((s) => s.mode);
    return mode !== null && mode.seat === seat && actor === seat;
}

/** 没拖过时：放在自己的动物园地图右边（地图旁边那块空地），放不下就靠屏幕右边 */
const fallback = () => {
    const map = document.querySelector(".da-zoo .zt")?.getBoundingClientRect();
    const w = 410;
    if (!map) return { x: Math.max(16, window.innerWidth - w - 16), y: 96 };
    return { x: Math.max(16, Math.min(map.right + 12, window.innerWidth - w - 16)), y: Math.max(16, map.top) };
};

export function PlaceWindow({ state, actor }: { state: GameState; actor: Seat | null }) {
    const mode = usePlace((s) => s.mode);
    if (mode === null || actor === null || mode.seat !== actor) return null;
    const d = mode.kind === "ability" ? state.pending.find((x) => x.id === mode.decision) : undefined;
    const title =
        mode.kind === "build"
            ? "建造"
            : mode.kind === "free"
              ? `免费放${buildingLabel(mode.type)}`
              : mode.kind === "sponsor"
                ? `放「${cardName(mode.card)}」的建筑`
                : mode.kind === "ability"
                  ? d && "keyword" in d
                      ? `「${cardName(d.card)}」：${abilityLabel(d.keyword, d.value)}`
                      : "免费放建筑"
                  : "工具箱：放 1 个建筑";
    // 免费饲养区、动物能力免费放建筑是要答的决定，不能关（要不放就点"跳过""不放了"）
    const close = mode.kind === "free" || mode.kind === "ability" ? undefined : clearPlace;
    return (
        <FloatWindow storeKey="ark-place-pos" fallback={fallback} title={title} label={title} onClose={close} closeLabel="不放了" className="tw-place">
            <PlaceBody state={state} mode={mode} />
        </FloatWindow>
    );
}

function PlaceBody({ state, mode }: { state: GameState; mode: PlaceMode }) {
    const rots = useMemo(() => (mode.type ? workingRots(state, mode) : []), [state, mode]);
    // 顺时针、逆时针两个按钮（12-18 13:02），图标的箭头和转的方向一致
    const turn = mode.type !== null && rots.length > 1 && (
        <>
            <button className="lp-btn" onClick={() => rotate(1, state)} title="顺时针转（R 键）" aria-label="顺时针转">
                <RotateGlyph dir={1} /> R
            </button>
            <button className="lp-btn" onClick={() => rotate(-1, state)} title="逆时针转（Shift+R）" aria-label="逆时针转">
                <RotateGlyph dir={-1} /> ⇧R
            </button>
        </>
    );

    if (mode.kind === "free" || mode.kind === "sponsor") {
        const skip: Move | null = mode.kind === "free" ? { t: "decide", id: mode.decision, choice: { kind: "freeEnclosure", hexes: null } } : null;
        const canSkip = skip !== null && validateMove(state, mode.seat, skip) === null;
        if (!turn && !canSkip) return null;
        return (
            <div className="zt-row">
                {turn}
                {canSkip && skip && (
                    <button className="lp-btn" onClick={() => send(mode.seat, skip)}>
                        跳过
                    </button>
                )}
            </div>
        );
    }

    if (mode.kind === "ability") {
        const skip: Move = { t: "decide", id: mode.decision, choice: { kind: "placeBuilding" } };
        const types = mode.types.filter((t) => placeableType(state, mode, t));
        const d = state.pending.find((x) => x.id === mode.decision);
        return (
            <>
                {d?.kind === "placeBuilding" && (
                    // 还能放几个（姿态一个一个放，12-17 21:31）
                    <p className="zt-title">
                        还剩 <b className="lp-num">{d.remaining}</b> 个
                    </p>
                )}
                {/* 每个都挑放哪种（12-17 22:36）：能放的几种都列出来，放不下的灰着 */}
                <Palette state={state} mode={mode} types={mode.types} off={mode.types.filter((t) => !types.includes(t))} bare />
                <div className="zt-row">
                    {turn}
                    {validateMove(state, mode.seat, skip) === null && (
                        <button className="lp-btn" onClick={() => send(mode.seat, skip)}>
                            {d?.kind === "placeBuilding" && d.moveFrom !== undefined ? "不挪这个" : d?.kind === "placeBuilding" && d.grow ? "不扩大" : "不放了"}
                        </button>
                    )}
                </div>
            </>
        );
    }

    if (mode.kind === "manual") {
        return (
            <>
                <Palette state={state} mode={mode} types={buildableTypes(state.options.marine).filter((t) => placeableType(state, mode, t))} />
                {turn && <div className="zt-row">{turn}</div>}
            </>
        );
    }

    return <BuildBody state={state} mode={mode} turn={turn} />;
}

function BuildBody({ state, mode, turn }: { state: GameState; mode: Extract<PlaceMode, { kind: "build" }>; turn: React.ReactNode }) {
    const p = state.players[mode.seat];
    const [upgraded, strength, variant] = inHypnosis(
        state,
        mode,
        "build",
        () => [isUpgraded(state, mode.seat, "build"), strengthOf(state, mode.seat, "build", mode.x), cardState(state, mode.seat, "build").variant ?? 0] as const,
    );
    // 工程师多造的那 1 个不占强度（M5-3）；+1 建（变体 3）强度多 1（M7-5-2）
    const limit = buildLimit(strength, variant);
    const extra = engineerExtra(p, mode.planned);
    const used = mode.planned.reduce((s, b) => s + BUILDINGS[b.building].size, 0) - (extra && extra !== "bad" ? BUILDINGS[extra].size : 0);
    const left = upgraded ? limit - used : limit;
    const move: Move = buildMove(mode);
    const err = mode.planned.length > 0 ? validateMove(state, mode.seat, move) : null;
    // 要付多少问引擎（变体额外的休憩亭 / 贩售亭、山水建的 ±2 都算上，M7-5-2）
    const cost = mode.planned.length > 0 ? (buildCost(state, mode.seat, mode.x, mode.planned) ?? used * BUILD_COST_PER_HEX) : 0;

    // 能造的：行动卡、格数、独特建筑、这次造过没有都对得上，而且地图上（算上这次已经放上去的）有地方放
    const types = useMemo(() => {
        const has = (t: BuildingType) => p.buildings.some((b) => b.type === t);
        return buildableTypes(state.options.marine).filter((t) => {
            const info = BUILDINGS[t];
            if (info.needsBuildII && !upgraded) return false;
            if (info.unique && has(t)) return false;
            // 工程师：多造一个一样的，不占强度；变体：额外的休憩亭 / 贩售亭、+1 建 II 的重复标准饲养区（问引擎，M7-5-2）
            const again = engineerCanAdd(state, mode, t) || variantCanAdd(state, mode, t) || (upgraded && buildPlanError(state, mode.seat, mode.x, [...mode.planned.map((b) => b.building), t]) === null);
            if (upgraded && mode.planned.some((b) => b.building === t) && !again) return false;
            if (info.size > left && !again) return false;
            return placeableType(state, mode, t);
        });
    }, [state, mode, p, upgraded, left]);

    // I 面放好一个以后还能换：列表照常显示（点别的就换成别的）
    return (
        <>
            <p className="zt-title">
                <span className="lp-act-ico" title={`强度 ${strength}`}>
                    <Ico name={ACTION_ICON.build} size={24} />
                    <b className="lp-num">{strength}</b>
                </span>
                <span className="zt-have">
                    <Ico name="money" size={20} n={p.money} title="手上的钱" />
                    <span>{upgraded ? `剩 ${left} 格` : `≤ ${limit} 格`}</span>
                </span>
            </p>
            {types.length > 0 && <Palette state={state} mode={mode} types={types} cost />}
            {turn && <div className="zt-row">{turn}</div>}
            <div className="zt-row">
                <button
                    className="lp-btn lp-btn-main"
                    disabled={mode.planned.length === 0 || err !== null}
                    title={err ? RULE_ERROR_TEXT[err] : undefined}
                    onClick={() => confirmBuild(mode)}
                >
                    {mode.planned.length === 0 ? "建造" : `建造（${cost} 元）`}
                </button>
                <button className="lp-btn lp-btn-ghost zt-cancel" onClick={clearPlace}>
                    取消
                </button>
            </div>
        </>
    );
}

/**
 * 能造的建筑：画实际的样子（12-17 22:36，不写名字，鼠标停上去看名字）；建造时下面写多少钱。
 * bare：不写钱（动物能力免费放的）
 */
function Palette({
    state,
    mode,
    types,
    cost,
    bare,
    off,
}: {
    state: GameState;
    mode: PlaceMode;
    types: readonly BuildingType[];
    cost?: boolean;
    bare?: boolean;
    /** 这几种列出来但放不下（灰的） */
    off?: readonly BuildingType[];
}) {
    return (
        <div className="zt-palette" role="radiogroup" aria-label="造哪种建筑">
            {types.map((t) => {
                const on = mode.type === t;
                const size = BUILDINGS[t].size;
                return (
                    <button
                        key={t}
                        role="radio"
                        aria-checked={on}
                        className={`zt-pick zt-pick-art${on ? " on" : ""}`}
                        disabled={off?.includes(t)}
                        onClick={() => pickType(t, state)}
                        title={buildingLabel(t)}
                    >
                        <BuildingIcon type={t} />
                        {!bare && cost && (
                            <small className="zt-pick-sub">
                                <Ico name="money" size={18} n={size * BUILD_COST_PER_HEX} />
                            </small>
                        )}
                    </button>
                );
            })}
        </div>
    );
}

/** 按钮上的转向图标：3/4 圆弧，箭头在末端顺着转的方向；dir = -1 左右镜像成逆时针 */
function RotateGlyph({ dir }: { dir: 1 | -1 }) {
    const R = 6.5;
    const deg = Math.PI / 180;
    const a0 = 150 * deg;
    const a1 = a0 + 270 * deg;
    // 逆时针：x 取反（左右镜像），圆弧绕向也反过来
    const [sx, sy] = [dir * R * Math.cos(a0), R * Math.sin(a0)];
    const [ex, ey] = [dir * R * Math.cos(a1), R * Math.sin(a1)];
    const [tx, ty] = [dir * -Math.sin(a1), Math.cos(a1)];
    const [nx, ny] = [dir * Math.cos(a1), Math.sin(a1)];
    const tip = [ex + tx * 4.5, ey + ty * 4.5];
    const b1 = [ex + nx * 3.4, ey + ny * 3.4];
    const b2 = [ex - nx * 3.4, ey - ny * 3.4];
    return (
        <svg width="20" height="20" viewBox="-10 -10 20 20" aria-hidden="true" style={{ verticalAlign: "-4px" }}>
            <path d={`M ${sx} ${sy} A ${R} ${R} 0 1 ${dir === 1 ? 1 : 0} ${ex} ${ey}`} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            <path d={`M ${tip[0]} ${tip[1]} L ${b1[0]} ${b1[1]} L ${b2[0]} ${b2[1]} Z`} fill="currentColor" />
        </svg>
    );
}

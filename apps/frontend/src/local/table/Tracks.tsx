// 公共的几条轨道（M2-4）：
//  - 声望轨：画在展示区上面，每一段正好对着一格展示区（声望 0~1 → 第 1 格，2~3 → 第 2 格……13~15 → 第 6 格），
//    看一眼就知道谁够得到哪几格。方块是每个人的声望
//  - 保护点轨：实物图（0~10 格）、每个人的圆柱、5 和 8 格旁边还剩的奖励板块。超过 10 的圆柱停在 10，上面写真实的数
//  - 休息轨：一格一格，标记走到哪了、还差几格
// 计分轨不画（分数用一个数字，你 12-17 定的）。
import { BREAK_TRACK_LENGTH, REPUTATION_BONUSES, type BonusTile, type GameState, type Seat } from "@ark/engine";
import { useEffect, useRef, useState } from "react";

import type { Names } from "../describe";
import { BONUS_TILE_IMG, BONUS_TILE_LABEL, MAP_BONUS_LABEL } from "../labels";
import type { Hot } from "./AssocBoard";
import { useNewKeys } from "./anim";
import { Ico, type IconName } from "./Icon";
import { CUBE_SPRITE, CYLINDER_SPRITE, Sprite, SpriteImg } from "./sprites";

// ---------- 声望轨 ----------

/** 每格展示区对着哪几格声望 */
export const REPUTATION_SEGMENTS: readonly (readonly number[])[] = [[0, 1], [2, 3], [4, 5, 6], [7, 8, 9], [10, 11, 12], [13, 14, 15]];

/** 声望奖励的图标（鼠标停上去看全名） */
const REP_BONUS_ICON: Record<string, IconName> = {
    upgrade: "upgrade-card",
    worker: "add-worker",
    conservation1: "conservation",
    xToken: "xtoken",
    cardInRange: "take-in-range",
};

/** 展示区第 slot 格上面那一段 */
export function RepSegment({ view, slot, names }: { view: GameState; slot: number; names: Names }) {
    const cubeKeys = REPUTATION_SEGMENTS[slot].flatMap((r) =>
        view.turnOrder.filter((s) => view.players[s].reputation === r).map((s) => `${r}:${s}`),
    );
    const freshCubes = useNewKeys(cubeKeys);
    return (
        <div className="rt-seg">
            {REPUTATION_SEGMENTS[slot].map((r) => {
                const who = view.turnOrder.filter((s) => view.players[s].reputation === r);
                const bonus = REPUTATION_BONUSES[r];
                const flashed = who.some((s) => freshCubes.has(`${r}:${s}`));
                return (
                    <div key={r} className={`rt-cell${r >= 10 ? " hi" : ""}${flashed ? " anim-cell-flash" : ""}`} title={bonus ? `声望 ${r}：${MAP_BONUS_LABEL[bonus]}` : `声望 ${r}`}>
                        {/* 左边一列：数字，下面是奖励；右边：在这一格的人的方块（M2-6） */}
                        <span className="rt-left">
                            <span className="rt-n lp-num">{r}</span>
                            {bonus && REP_BONUS_ICON[bonus] && <Ico name={REP_BONUS_ICON[bonus]} size={13} />}
                            {/* 海洋世界：15 格上的奖励板块（M7-4） */}
                            {r === 15 && view.board.reputationTile && (
                                <img className="rt-tile" src={`/img/project-bonuses/${BONUS_TILE_IMG[view.board.reputationTile]}.webp`} alt="" title={`声望 15 格的奖励板块：${BONUS_TILE_LABEL[view.board.reputationTile]}`} />
                            )}
                        </span>
                        <span className="rt-cubes">
                            {who.map((s) => (
                                <span key={s} className={freshCubes.has(`${r}:${s}`) ? "anim-pop" : undefined} style={{ display: "inline-flex" }}>
                                    <SpriteImg sheet={CUBE_SPRITE} index={s} size={13} title={`${names[s]}：声望 ${r}`} />
                                </span>
                            ))}
                        </span>
                    </div>
                );
            })}
        </div>
    );
}

// ---------- 保护点轨 ----------

const CW = 3188;
const CH = 330;
const CELL = 291.5;
const cellX = (i: number) => 136.6 + CELL * i;

export interface ConservationHot {
    /** 5、8 格旁边第几块板块能点 */
    tile?: (space: 5 | 8, i: number) => Hot | null;
    /** 5、8 格下面印的 5 元能点 */
    money?: (space: 5 | 8) => Hot | null;
}

export function ConservationTrack({ view, names, hot }: { view: GameState; names: Names; hot?: ConservationHot }) {
    const [showBoard, setShowBoard] = useState(false);
    const dialogRef = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const d = dialogRef.current;
        if (!d) return;
        if (showBoard && !d.open) d.showModal();
        if (!showBoard && d.open) d.close();
    }, [showBoard]);
    // 同一格的几个人左右错开；每个玩家用固定 key 渲染，保护点变化时圆柱平滑滑动
    const byCell = new Map<number, Seat[]>();
    for (const s of view.turnOrder) {
        const c = Math.min(view.players[s].conservation, 10);
        byCell.set(c, [...(byCell.get(c) ?? []), s]);
    }
    const size = 92;
    return (
        <>
            <svg
                className="ct ct-clickable"
                viewBox={`0 0 ${CW} ${CH}`}
                role="button"
                tabIndex={0}
                aria-label="保护点轨（点击查看完整计分板）"
                onClick={() => setShowBoard(true)}
                onKeyDown={(e) => {
                    if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                        e.preventDefault();
                        setShowBoard(true);
                    }
                }}
            >
                <title>点击查看完整计分板</title>
                <image href="/img/score-board-conservation.jpg" width={CW} height={CH} />
                {([5, 8] as const).map((space) => (
                    <g key={space}>
                        {view.board.bonusTiles[space].map((t, i) => (
                            <Tile key={i} tile={t} x={cellX(space) + (i === 0 ? -1 : 1) * 160} y={CH * 0.78} hot={hot?.tile?.(space, i)} />
                        ))}
                        {hot?.money?.(space) && <HotRing x={cellX(space)} y={CH * 0.79} r={62} hot={hot.money(space)!} label="拿 5 元" />}
                    </g>
                ))}
                {view.turnOrder.map((s) => {
                    const cp = view.players[s].conservation;
                    const c = Math.min(cp, 10);
                    const seats = byCell.get(c) ?? [s];
                    const k = seats.indexOf(s);
                    const x = cellX(c) + (k - (seats.length - 1) / 2) * size * 0.75 - size / 2;
                    const y = CH * 0.2 - size / 2;
                    return (
                        <g key={s} className="ct-piece" style={{ transform: `translate(${x}px, ${y}px)` }}>
                            <Sprite sheet={CYLINDER_SPRITE} index={s} x={0} y={0} size={size} title={`${names[s]}：保护点 ${cp}`} />
                            {cp > 10 && (
                                <text className="ct-over" x={size / 2} y={size / 2 + 12}>
                                    {cp}
                                </text>
                            )}
                        </g>
                    );
                })}
            </svg>
            <dialog
                ref={dialogRef}
                className="sb-modal"
                aria-label="完整计分板"
                onCancel={(e) => {
                    e.preventDefault();
                    setShowBoard(false);
                }}
                onClick={(e) => {
                    if (e.target === e.currentTarget) setShowBoard(false);
                }}
            >
                {showBoard && (
                    <div className="sb-box">
                        <div className="sb-head">
                            <span>完整计分板</span>
                            <button type="button" className="lp-btn lp-btn-ghost sb-close" onClick={() => setShowBoard(false)} autoFocus>
                                关闭
                            </button>
                        </div>
                        <img className="sb-img" src="/img/score-board.jpg" alt="完整计分板" />
                    </div>
                )}
            </dialog>
        </>
    );
}

function Tile({ tile, x, y, hot }: { tile: BonusTile; x: number; y: number; hot?: Hot | null }) {
    const s = 118;
    return (
        <g>
            <image href={`/img/project-bonuses/${BONUS_TILE_IMG[tile]}.webp`} x={x - s / 2} y={y - s / 2} width={s} height={s}>
                <title>{BONUS_TILE_LABEL[tile]}</title>
            </image>
            {hot && <HotRing x={x} y={y} r={s * 0.55} hot={hot} label={BONUS_TILE_LABEL[tile]} />}
        </g>
    );
}

function HotRing({ x, y, r, hot, label }: { x: number; y: number; r: number; hot: Hot; label: string }) {
    return (
        <circle
            className={`ab-hot${hot.on ? " on" : ""}`}
            cx={x}
            cy={y}
            r={r}
            role="button"
            tabIndex={0}
            aria-label={hot.title ?? label}
            onClick={(e) => {
                e.stopPropagation();
                hot.onClick();
            }}
            onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    e.stopPropagation();
                    hot.onClick();
                }
            }}
        >
            <title>{hot.title ?? label}</title>
        </circle>
    );
}

// ---------- 休息轨 ----------

export function BreakTrack({ view, names }: { view: GameState; names: Names }) {
    const total = BREAK_TRACK_LENGTH[view.options.playerCount];
    const at = total - view.board.breakRemaining;
    const called = view.board.breakCalledBy;
    return (
        <div className="bt" aria-label="休息轨">
            <Ico name="break" size={22} title="休息轨" />
            <ol className="bt-cells">
                {Array.from({ length: total + 1 }, (_, i) => (
                    <li key={i} className={`${i < at ? "past" : ""}${i === at ? " now" : ""}${i === total ? " end" : ""}`} title={i === total ? "终点：休息" : `第 ${i} 格`}>
                        {i === total ? "休" : ""}
                    </li>
                ))}
            </ol>
            <b className="bt-text lp-num" title={called !== null ? `${names[called]}叫的休息` : `还差 ${view.board.breakRemaining} 格`}>
                {called !== null ? names[called] : view.board.breakRemaining}
            </b>
        </div>
    );
}

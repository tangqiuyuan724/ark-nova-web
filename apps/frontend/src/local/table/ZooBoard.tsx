// 一个人的动物园地图：地图图片上叠着建筑、地图左边还没拿走的玩家标记、右上角笔记本里写着手边的资源，
// 下面五个格子插着行动卡（照实物：用过的卡挪到 1 号位）。
// 建筑贴的是实物图（从 enclosures.jpg 裁，见 buildingArt.ts）；图集里找不到的退回色块加名字。
import { BUILDINGS, zooMap, type ActionType, type PlacedBuilding, type PlayerState, type ZooMapData } from "@ark/engine";
import { forwardRef, type ReactNode, type SVGProps } from "react";

import { ACTION_LABEL, buildingLabel } from "../labels";
import type { Hot } from "./AssocBoard";
import { ATLAS, artFor, atlasCenter } from "./buildingArt";
import { ACTION_SLOT_TOP, ACTION_SLOT_W, ACTION_SLOT_X, hexCenter, hexPoints, LEFT_SPACES, MAP_H, MAP_W } from "./geometry";

const CARD_W = 700;
const CARD_H = (CARD_W * 410) / 295;
/** 行动卡露出来的高度：整张都露（你 12-17 说的，下半截写着这张卡怎么用） */
const CARD_SHOW = CARD_H;

function kindOf(b: PlacedBuilding): string {
    const info = BUILDINGS[b.type];
    if (info.unique) return "unique";
    if (info.special) return "special";
    if (b.type === "kiosk") return "kiosk";
    if (b.type === "pavilion") return "pavilion";
    return b.occupied ? "full" : "empty";
}

export interface ZooBoardProps {
    p: PlayerState;
    color: string;
    /** 下面插不插行动卡 */
    cards?: boolean;
    title?: string;
    /** 叠在建筑上面的东西（放建筑时的虚影、能放的位置） */
    overlay?: ReactNode;
    /** 行动卡能不能点、点了做什么（M2-2 只有建造卡能点） */
    cardReady?: (type: ActionType) => boolean;
    onCard?: (type: ActionType) => void;
    /** 正在用哪张行动卡（描边） */
    cardOn?: ActionType | null;
    /** 正在做 X 标记行动：能点的卡换一种颜色描边 */
    xMode?: boolean;
    /** 支持保护项目时，地图左边哪个标记能点（拿哪个） */
    tokenHot?: (i: number) => Hot | null;
    svgProps?: SVGProps<SVGSVGElement>;
}

export const ZooBoard = forwardRef<SVGSVGElement, ZooBoardProps>(function ZooBoard({ p, color, cards = true, title, overlay, cardReady, onCard, cardOn, xMode, tokenHot, svgProps }, ref) {
    const map = zooMap(p.map);
    const height = cards ? ACTION_SLOT_TOP + CARD_SHOW : MAP_H;
    return (
        <svg
            ref={ref}
            className="zb"
            viewBox={`0 0 ${MAP_W} ${height}`}
            role="img"
            aria-label={title ?? "动物园地图"}
            style={{ "--who": color } as React.CSSProperties}
            {...svgProps}
        >
            <image href={`/img/maps/${map.image}.jpg`} width={MAP_W} height={MAP_H} />

            {p.buildings.map((b, i) => (
                <Building key={i} id={`zb-${p.seat}-${i}`} b={b} map={map} />
            ))}

            {overlay}

            {/* 左边还没拿走的玩家标记（拿走一个 = 支持过一次保护项目） */}
            {LEFT_SPACES.map((s, i) => {
                if (p.leftTaken.includes(i)) return null;
                const h = tokenHot?.(i);
                return (
                    <g key={i}>
                        <circle className="zb-token" cx={s.x + 40} cy={s.y} r={58} />
                        {h && (
                            <circle
                                className={`ab-hot${h.on ? " on" : ""}`}
                                cx={s.x + 40}
                                cy={s.y}
                                r={86}
                                role="button"
                                tabIndex={0}
                                aria-pressed={h.on}
                                aria-label={h.title}
                                onClick={h.onClick}
                                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), h.onClick())}
                            >
                                <title>{h.title}</title>
                            </circle>
                        )}
                    </g>
                );
            })}

            {/* 右上角笔记本：手边的东西 */}
            <g className="zb-note">
                <text x={3290} y={440}>
                    钱 {p.money}
                </text>
                <text x={3290} y={590}>
                    X 标记 {p.xTokens}
                </text>
                <text x={3290} y={740}>
                    工人 {p.workers.active}
                    <tspan className="zb-note-dim"> / {p.workers.active + p.workers.lying}</tspan>
                </text>
            </g>

            {cards &&
                p.actionSlots.map((c, i) => {
                    const x = ACTION_SLOT_X[i] - CARD_W / 2;
                    const ready = cardReady?.(c.type) ?? false;
                    return (
                        <g
                            key={c.type}
                            className={`zb-card${ready ? " ready" : ""}${ready && xMode ? " x" : ""}${cardOn === c.type ? " on" : ""}`}
                            onClick={ready ? () => onCard?.(c.type) : undefined}
                            role={ready ? "button" : undefined}
                            tabIndex={ready ? 0 : undefined}
                            aria-label={ready ? (xMode ? `把${ACTION_LABEL[c.type]}卡挪到 1 号位，拿 1 个 X 标记` : `用${ACTION_LABEL[c.type]}卡，强度 ${i + 1}`) : undefined}
                            onKeyDown={ready ? (e) => (e.key === "Enter" || e.key === " ") && onCard?.(c.type) : undefined}
                        >
                            <clipPath id={`zb-clip-${p.seat}-${i}`}>
                                <rect x={x} y={ACTION_SLOT_TOP} width={CARD_W} height={CARD_SHOW} rx={40} />
                            </clipPath>
                            <image
                                href={`/img/actions/base/zh/${c.type}_0_${c.upgraded ? 2 : 1}.webp`}
                                x={x}
                                y={ACTION_SLOT_TOP}
                                width={CARD_W}
                                height={CARD_H}
                                clipPath={`url(#zb-clip-${p.seat}-${i})`}
                            >
                                <title>{`${ACTION_LABEL[c.type]}，强度 ${i + 1}${c.upgraded ? "，II 面" : ""}`}</title>
                            </image>
                            <rect x={x} y={ACTION_SLOT_TOP} width={CARD_W} height={CARD_SHOW} rx={40} className="zb-card-ring" />
                            <circle cx={x + CARD_W - 90} cy={ACTION_SLOT_TOP + 90} r={70} className="zb-str" />
                            <text x={x + CARD_W - 90} y={ACTION_SLOT_TOP + 92} className="zb-str-n">
                                {i + 1}
                            </text>
                            {c.multipliers ? (
                                <text x={x + CARD_W - 90} y={ACTION_SLOT_TOP + 250} className="zb-mult">
                                    ×{c.multipliers + 1}
                                </text>
                            ) : null}
                        </g>
                    );
                })}
        </svg>
    );
});

/** 一个建筑：贴实物图（剪成它占的那几格），外面描一圈白边；鼠标停上去显示名字 */
export function Building({ id, b, map }: { id: string; b: PlacedBuilding; map: ZooMapData }) {
    const name = b.occupied ? `${buildingLabel(b.type)}（有动物）` : buildingLabel(b.type);
    const art = artFor(b.type, b.hexes, b.occupied === true);
    if (art === null) {
        const kind = kindOf(b);
        const cs = b.hexes.map((h) => hexCenter(map, h));
        return (
            <g className={`zb-b zb-${kind}`}>
                <title>{name}</title>
                {b.hexes.map((h) => (
                    <polygon key={h} points={hexPoints(map, h, 0.97)} />
                ))}
                <text x={cs.reduce((s, c) => s + c.x, 0) / cs.length} y={cs.reduce((s, c) => s + c.y, 0) / cs.length} className="zb-label">
                    {buildingLabel(b.type)}
                </text>
            </g>
        );
    }
    return (
        <g className="zb-art">
            <title>{name}</title>
            {art.map((piece, k) => {
                const a = atlasCenter(piece.from);
                const t = hexCenter(map, piece.to);
                return (
                    <g key={k}>
                        <clipPath id={`${id}-${k}`}>
                            {piece.clip.map((h) => (
                                <polygon key={h} points={hexPoints(map, h, 1.005)} />
                            ))}
                        </clipPath>
                        <g clipPath={`url(#${id}-${k})`}>
                            <image
                                href={ATLAS.src}
                                width={ATLAS.w}
                                height={ATLAS.h}
                                transform={`translate(${t.x} ${t.y}) rotate(${60 * piece.turns}) translate(${-a.x} ${-a.y})`}
                            />
                        </g>
                    </g>
                );
            })}
            {b.hexes.map((h) => (
                <polygon key={h} className="zb-edge" points={hexPoints(map, h, 1)} />
            ))}
        </g>
    );
}

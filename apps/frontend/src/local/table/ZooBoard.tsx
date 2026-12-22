// 一个人的动物园地图：地图图片上叠着建筑、地图左边还没拿走的玩家标记、右上角笔记本里写着手边的资源，
// 下面五个格子插着行动卡（照实物：用过的卡挪到 1 号位）。
// 建筑贴的是实物图（从 enclosures.jpg 裁，见 buildingArt.ts）；图集里找不到的退回色块加名字。
import { actionCardImg, variantName } from "../actionArt";
import { BUILDINGS, zooMap, type ActionType, type GameState, type PlacedBuilding, type PlayerState, type ZooMapData } from "@ark/engine";
import { forwardRef, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type SVGProps } from "react";

import { ACTION_LABEL, buildingLabel } from "../labels";
import { AnimRes, prefersReducedMotion, useBump, useDeferredSlots, useNewKeys } from "./anim";
import { UniTile, ZooTile, type Hot } from "./AssocBoard";
import { CardTokens, Ico } from "./Icon";
import { CUBE_SPRITE, Sprite, SpriteImg, WORKER_SPRITE } from "./sprites";
import { ATLAS, artFor, atlasCenter } from "./buildingArt";
import { ACTION_SLOT_TOP, ACTION_SLOT_W, ACTION_SLOT_X, hexCenter, hexPoints, leftSpaces, MAP_H, MAP_W } from "./geometry";

/** 右边橙色那一栏三个工人格的中心（地图 A 的原图像素；下标 0 是最下面那格，先拿走的） */
const WORKER_SPACE_X = 3786;
const WORKER_SPACES = [1740, 1450, 1150];
/** 伙伴动物园那一栏 4 格、大学那一栏 3 格的中心（地图 A；下标 0 是最下面那格） */
const PARTNER_ZOO_X = 2945;
const PARTNER_ZOO_Y = [1530, 1220, 790, 475];
// 大学空位（房子形阴影框）的中心，从地图图片上量的：宽 ~375、高 ~262、屋顶占 ~0.27
const UNIVERSITY_X = 3427;
// 第 4 所（海洋世界的新大学，M7-4）地图上没有格子，接着往上放
const UNIVERSITY_Y = [1755, 1466, 1176, 886];

const CARD_W = 700;
const CARD_H = (CARD_W * 410) / 295;
/** 行动卡露出来的高度：整张都露（你 12-17 说的，下半截写着这张卡怎么用） */
const CARD_SHOW = CARD_H;
/** 行动卡下面写强度的那一条有多高 */
const STR_ROW = 150;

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
    /** 当前局面（用来判断行动卡行动是否已完成，未完成前暂不移动行动卡位置） */
    state?: GameState;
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
    /** 行动卡下面写的强度（算上 X 标记）；不给就写卡的位置（1~5） */
    cardStrength?: (type: ActionType) => number;
    /** 强度里算上了 X 标记：数字换太阳黄 */
    cardBoosted?: (type: ActionType) => boolean;
    /** 正在做 X 标记行动：能点的卡换一种颜色描边 */
    xMode?: boolean;
    /** 支持保护项目时，地图左边哪个标记能点（拿哪个） */
    tokenHot?: (i: number) => Hot | null;
    svgProps?: SVGProps<SVGSVGElement>;
}

function SvgStrength({ x, y, n, boost }: { x: number; y: number; n: number; boost: boolean }) {
    const tick = useBump(n);
    return (
        <text
            key={tick}
            x={x}
            y={y}
            className={`zb-str-n${boost ? " boost" : ""}${tick > 0 ? " anim-bump" : ""}`}
            style={{ transformBox: "fill-box", transformOrigin: "center" }}
        >
            {n}
        </text>
    );
}

export const ZooBoard = forwardRef<SVGSVGElement, ZooBoardProps>(function ZooBoard({ p, state, color, cards = true, title, overlay, cardReady, onCard, cardOn, xMode, tokenHot, cardStrength, cardBoosted, svgProps }, ref) {
    const map = zooMap(p.map);
    // 行动卡下面再留一条写强度（M2-6）
    const height = cards ? ACTION_SLOT_TOP + CARD_SHOW + STR_ROW : MAP_H;

    // 地图上新出现的建筑、特殊饲养区里的动物方块、伙伴园、大学
    const buildingKeys = p.buildings.map((b) => `${b.type}:${b.hexes.join(",")}`);
    const freshBuildings = useNewKeys(buildingKeys);
    const specialCubeKeys = p.buildings
        .filter((b) => BUILDINGS[b.type].special)
        .flatMap((b) => {
            const n = p.animals.reduce((sum, a) => sum + (a.housing === b.type ? a.tokens : 0) + (a.split?.housing === b.type ? a.split.tokens : 0), 0);
            return b.hexes.slice(0, n).map((h) => `${b.type}-${h}`);
        });
    const freshCubes = useNewKeys(specialCubeKeys);
    const freshZoos = useNewKeys(p.partnerZoos);
    const freshUnis = useNewKeys(p.universities);

    // 行动卡归位（行动全部结算完再移到 1 号位；SVG 用户坐标系水平滑动 + 1 号位金框闪烁）
    const { slots, held } = useDeferredSlots(state ?? null, p.seat, p.actionSlots);
    const slotRefs = useRef(new Map<ActionType, SVGGElement>());
    const prevOrder = useRef<ActionType[] | null>(null);
    const [usedCard, setUsedCard] = useState<ActionType | null>(null);
    const orderKey = slots.map((c) => c.type).join(",");
    useLayoutEffect(() => {
        const cur = slots.map((c) => c.type);
        if (prevOrder.current !== null && prevOrder.current.join(",") !== orderKey && !prefersReducedMotion()) {
            const old = prevOrder.current;
            cur.forEach((type, newIdx) => {
                const oldIdx = old.indexOf(type);
                if (oldIdx < 0 || oldIdx === newIdx) return;
                const el = slotRefs.current.get(type);
                const dx = ACTION_SLOT_X[oldIdx] - ACTION_SLOT_X[newIdx];
                el?.animate?.(
                    [{ transform: `translateX(${dx}px)` }, { transform: "translateX(0px)" }],
                    { duration: 500, easing: "cubic-bezier(0.22, 0.8, 0.22, 1)" },
                );
            });
            if (cur[0] && cur[0] !== old[0]) setUsedCard(cur[0]);
        }
        prevOrder.current = cur;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [orderKey]);
    useEffect(() => {
        if (!usedCard) return;
        const t = window.setTimeout(() => setUsedCard(null), 680);
        return () => window.clearTimeout(t);
    }, [usedCard]);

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
                <g key={buildingKeys[i]} className={freshBuildings.has(buildingKeys[i]) ? "anim-build-in" : undefined}>
                    <Building id={`zb-${p.seat}-${i}`} b={b} map={map} />
                </g>
            ))}

            {/* 特殊饲养区里住的动物：照实物，每占一格放一个自己颜色的方块（动物多大就放几个，M2-6） */}
            {p.buildings
                .filter((b) => BUILDINGS[b.type].special)
                .flatMap((b) => {
                    // 海洋动物拆到另一个水族馆的标记也画上（M7-1）
                    const n = p.animals.reduce((sum, a) => sum + (a.housing === b.type ? a.tokens : 0) + (a.split?.housing === b.type ? a.split.tokens : 0), 0);
                    return b.hexes.slice(0, n).map((h) => {
                        const c = hexCenter(map, h);
                        const ck = `${b.type}-${h}`;
                        return (
                            <g key={ck} className={freshCubes.has(ck) ? "anim-pop" : undefined}>
                                <Sprite sheet={CUBE_SPRITE} index={p.seat} x={c.x - 55} y={c.y - 55} size={110} title={`${buildingLabel(b.type)}里的动物`} />
                            </g>
                        );
                    });
                })}

            {overlay}

            {/* 左边还没拿走的玩家标记（拿走一个 = 支持过一次保护项目） */}
            {leftSpaces(map).map((s, i) => {
                if (p.leftTaken.includes(i)) return null;
                const h = tokenHot?.(i);
                return (
                    <g key={i}>
                        <Sprite sheet={CUBE_SPRITE} index={p.seat} x={s.x - 8 - 62} y={s.y - 62} size={124} title="玩家标记（支持保护项目时拿走一个）" />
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

            {/* 右边橙色那一栏：还躺着（不能用）的工人。从最下面那格开始拿走，所以躺着的占上面几格 */}
            {WORKER_SPACES.map((y, i) =>
                i + 1 > WORKER_SPACES.length - p.workers.lying ? (
                    <Sprite key={i} sheet={WORKER_SPRITE} index={p.seat} x={WORKER_SPACE_X - 95} y={y - 105} size={190} title="还没唤醒的工人" />
                ) : null,
            )}

            {/* 拿到的伙伴动物园、大学：放在地图右边那两栏，从最下面那格往上放（M2-6） */}
            {p.partnerZoos.map((c, i) => (
                <g key={`${c}-${i}`} className={freshZoos.has(c) ? "anim-pop" : undefined}>
                    <ZooTile c={c} x={PARTNER_ZOO_X} y={PARTNER_ZOO_Y[i]} w={370} />
                </g>
            ))}
            {p.universities.map((u, i) => (
                <g key={`${u}-${i}`} className={freshUnis.has(u) ? "anim-pop" : undefined}>
                    <UniTile u={u} x={UNIVERSITY_X} y={UNIVERSITY_Y[i]} w={372} h={262} roofK={0.27} />
                </g>
            ))}

            {/* 右上角笔记本：手边的东西 */}
            {/* 右上角笔记本：钱、X 标记、工人，数字压在图标上（M2-6） */}
            <foreignObject x={3270} y={270} width={600} height={570} className="zb-note">
                <div className="zb-note-box">
                    <AnimRes value={p.money} large>{(n) => <Ico name="money" size={185} n={n} title="钱" />}</AnimRes>
                    <AnimRes value={p.xTokens} large>{(n) => <Ico name="xtoken" size={175} n={n} title="X 标记（最多 5 个）" />}</AnimRes>
                    <AnimRes value={p.workers.active} large>
                        {() => {
                            const count = p.workers.active;
                            const size = count <= 2 ? 165 : count === 3 ? 145 : 132;
                            return (
                                <span className="zb-note-workers" aria-label={`能用的工人 ${count}`} title={`能用的工人 ${count}`}>
                                    {Array.from({ length: count }, (_, i) => (
                                        <span key={i} className="anim-pop" style={{ display: "inline-flex" }}>
                                            <SpriteImg sheet={WORKER_SPRITE} index={p.seat} size={size} />
                                        </span>
                                    ))}
                                </span>
                            );
                        }}
                    </AnimRes>
                </div>
            </foreignObject>

            {cards &&
                slots.map((c, i) => {
                    const x = ACTION_SLOT_X[i] - CARD_W / 2;
                    const ready = cardReady?.(c.type) ?? false;
                    const n = held ? i + 1 : (cardStrength?.(c.type) ?? i + 1);
                    const boost = !held && (cardBoosted?.(c.type) ?? false);
                    return (
                        <g
                            key={c.type}
                            ref={(el) => {
                                if (el) slotRefs.current.set(c.type, el);
                                else slotRefs.current.delete(c.type);
                            }}
                            className={`zb-card${ready ? " ready" : ""}${ready && xMode ? " x" : ""}${cardOn === c.type ? " on" : ""}${usedCard === c.type ? " anim-svg-used" : ""}`}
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
                                href={actionCardImg(c.type, c.variant, c.upgraded)}
                                x={x}
                                y={ACTION_SLOT_TOP}
                                width={CARD_W}
                                height={CARD_H}
                                clipPath={`url(#zb-clip-${p.seat}-${i})`}
                            >
                                <title>{`${variantName(c.type, c.variant) ?? ACTION_LABEL[c.type]}，强度 ${i + 1}${c.upgraded ? "，II 面" : ""}`}</title>
                            </image>
                            <rect x={x} y={ACTION_SLOT_TOP} width={CARD_W} height={CARD_SHOW} rx={40} className="zb-card-ring" />
                            {/* 强度写在卡的正下方，加减 X 标记跟着变（M2-6） */}
                            <circle cx={x + CARD_W / 2} cy={ACTION_SLOT_TOP + CARD_SHOW + STR_ROW / 2} r={STR_ROW * 0.42} className={`zb-str${boost ? " boost" : ""}`} />
                            <SvgStrength x={x + CARD_W / 2} y={ACTION_SLOT_TOP + CARD_SHOW + STR_ROW / 2 + 4} n={n} boost={boost} />
                            {/* 毒液、缠绕标记（M4-5）、乘数标记（12-18 10:51 换成蓝色 x2 圆片）：画在卡的右上角 */}
                            {(c.venom || c.constriction || c.multipliers) && (
                                <foreignObject x={x + CARD_W - 330} y={ACTION_SLOT_TOP + 30} width={300} height={150} className="zb-tokens">
                                    <CardTokens c={c} size={130} />
                                </foreignObject>
                            )}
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
                const atlas = piece.atlas ?? ATLAS;
                const a = atlasCenter(piece.from, atlas);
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
                                href={atlas.src}
                                width={atlas.w}
                                height={atlas.h}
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

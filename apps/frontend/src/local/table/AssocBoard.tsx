// 协会板（M2-4）：实物图上叠东西。
//  - 板上还有的伙伴动物园、大学：亮出来，写着名字；拿完了的保持图上的淡色
//  - 工人：每项任务下面的格子里，谁放了几个就画几个（他的颜色）
//  - 捐赠：捐过的格子盖上"已捐"，下一次的格子描黄边
//  - 能点的（做协会行动、奖励板块拿大学 / 伙伴动物园时）：叶绿描边；选中的：向日葵黄
// 坐标是原图（3335×986）上的像素，量的时候先缩到 1400 宽再乘回来（S）。
import { CONTINENT_TAGS, DONATION_COSTS, isMarineUniversity, MARINE_UNIVERSITY_TAG, type AssociationTaskType, type ContinentTag, type GameState, type Seat, type UniversityId } from "@ark/engine";

import type { Names } from "../describe";
import { CONTINENT_LABEL, UNIVERSITY_LABEL } from "../labels";
import { useNewKeys } from "./anim";
import { Ico, TAG_BADGE } from "./Icon";
import { CUBE_SPRITE, Sprite, WORKER_SPRITE } from "./sprites";

const W = 3335;
const H = 986;
const S = W / 1400;

/** 每项任务那一栏（点"声望""保护项目"用整栏） */
const SECTION: Record<AssociationTaskType, { x: number; w: number }> = {
    reputation: { x: 228 * S, w: 144 * S },
    partnerZoo: { x: 376 * S, w: 498 * S },
    university: { x: 880 * S, w: 376 * S },
    project: { x: 1260 * S, w: 138 * S },
};
/** 放工人的格子 */
const WORKER_BOX: Record<AssociationTaskType, { x: number; y: number; w: number; h: number }> = {
    reputation: { x: 238 * S, y: 236 * S, w: 122 * S, h: 156 * S },
    partnerZoo: { x: 384 * S, y: 325 * S, w: 480 * S, h: 67 * S },
    university: { x: 888 * S, y: 325 * S, w: 356 * S, h: 67 * S },
    project: { x: 1268 * S, y: 236 * S, w: 122 * S, h: 156 * S },
};
const ZOO_AT: Record<ContinentTag, [number, number]> = {
    americas: [463 * S, 160 * S],
    europe: [613 * S, 80 * S],
    asia: [781 * S, 80 * S],
    africa: [613 * S, 240 * S],
    australia: [781 * S, 240 * S],
};
const ZOO_R = 64 * S;
const UNI_AT: Partial<Record<UniversityId, [number, number]>> = {
    handLimit: [1090 * S, 88 * S],
    science2: [973 * S, 238 * S],
    science1reputation2: [1163 * S, 238 * S],
};
const UNI_R = 62 * S;
/**
 * 海洋世界的协会板（12-18 16:47 你发的图）：大学那一栏改成 2×2——左上手牌上限、右上泛用大学（新大学）、
 * 左下 2 个科研、右下 1 个科研 + 2 声望；板子右边一条竖着放 6 所新大学（鸟、食肉、灵长、食草、爬行、海洋）
 */
const MARINE_UNI_AT: Record<"handLimit" | "generic" | "science2" | "science1reputation2", [number, number]> = {
    handLimit: [983 * S, 119 * S],
    generic: [1165 * S, 119 * S],
    science2: [983 * S, 250 * S],
    science1reputation2: [1165 * S, 250 * S],
};
/** 大学那一栏印着旧位置的部分盖掉重画（"4"字不盖） */
const MARINE_UNI_COVER = { x: 930 * S, y: 18 * S, w: 324 * S, h: 300 * S };
const BOARD_BLUE = "rgb(128,214,247)";
/** 右边那一条 */
const MARINE_COL_W = 170 * S;
const MARINE_UNI_W = 132 * S;
const MARINE_UNI_H = 62 * S;
/** 竖条里 6 所的先后（照图） */
const MARINE_COL_ORDER = ["marineBird", "marinePredator", "marinePrimate", "marineHerbivore", "marineReptile", "marineSeaAnimal"] as const;
/** 捐赠格：左边一列（2 人局挡住）、右边一列，从上往下；最后一个是 ∞（之后每次 12 元） */
const DONATE_LEFT = [168, 238, 308].map((y) => [40 * S, y * S] as const);
const DONATE_RIGHT = [98, 168, 238, 308].map((y) => [145 * S, y * S] as const);
const DONATE_MORE = [120 * S, 378 * S] as const;

/** 第 i 次捐赠在哪一格（i 从 0 起）。3、4 人局：2，然后每一行左、右 */
function donationCell(players: number, i: number): readonly [number, number] {
    const n = DONATION_COSTS[players as 2 | 3 | 4].length;
    if (i >= n) return DONATE_MORE;
    if (players === 2) return DONATE_RIGHT[i];
    if (i === 0) return DONATE_RIGHT[0];
    const row = Math.floor((i - 1) / 2);
    return (i - 1) % 2 === 0 ? DONATE_LEFT[row] : DONATE_RIGHT[row + 1];
}

export interface Hot {
    on?: boolean;
    title?: string;
    onClick: () => void;
}

export interface AssocHot {
    /** 声望、保护项目两栏整栏能点 */
    section?: (t: "reputation" | "project") => Hot | null;
    zoo?: (c: ContinentTag) => Hot | null;
    uni?: (u: UniversityId) => Hot | null;
    donate?: Hot | null;
}

export function AssocBoard({ view, names, hot, donors }: { view: GameState; names: Names; hot?: AssocHot; donors?: readonly Seat[] }) {
    const b = view.board;
    const n = view.options.playerCount;
    const next = donationCell(n, b.donations);
    const marine = view.options.marine === true;
    // 泛用大学还在板上（6 种新大学还能挑哪几种）
    const generic = b.universities.some(isMarineUniversity);
    const donateCount = Math.min(b.donations, DONATION_COSTS[n as 2 | 3 | 4].length);
    const freshDonations = useNewKeys(Array.from({ length: donateCount }, (_, i) => `d:${i}`));
    const freshZoos = useNewKeys(b.partnerZoos);
    const freshUnis = useNewKeys(b.universities);

    return (
        <svg className="ab" viewBox={`0 0 ${W + (marine ? MARINE_COL_W : 0)} ${H}`} role="img" aria-label="协会板">
            <image href="/img/association-board.jpg" width={W} height={H} />

            {/* 捐赠：捐过的盖上，下一次的描黄边 */}
            {Array.from({ length: donateCount }, (_, i) => {
                const [x, y] = donationCell(n, i);
                const who = donors?.[i];
                const pop = freshDonations.has(`d:${i}`) ? "anim-pop" : undefined;
                return who !== undefined ? (
                    <g key={i} className={pop}>
                        <Sprite sheet={CUBE_SPRITE} index={who} x={x - 34 * S} y={y - 34 * S} size={68 * S} title={`${names[who]}捐的`} />
                    </g>
                ) : (
                    <circle key={i} className={`ab-donated${pop ? ` ${pop}` : ""}`} cx={x} cy={y} r={30 * S} />
                );
            })}
            {b.donations >= DONATION_COSTS[n as 2 | 3 | 4].length && (
                <text className="ab-more" x={DONATE_MORE[0] + 50 * S} y={DONATE_MORE[1] - 34 * S}>
                    捐过 {b.donations} 次
                </text>
            )}
            <HotCircle className="ab-next" cx={next[0]} cy={next[1]} r={36 * S} hot={hot?.donate} label="下一次捐赠" />

            {/* 伙伴动物园 */}
            {(CONTINENT_TAGS as readonly ContinentTag[]).map((c) => {
                const [x, y] = ZOO_AT[c];
                const here = b.partnerZoos.includes(c);
                return (
                    <g key={c}>
                        {here && (
                            <g className={freshZoos.has(c) ? "anim-pop" : undefined}>
                                <ZooTile c={c} x={x} y={y} />
                            </g>
                        )}
                        <HotShape shape="zoo" x={x} y={y} hot={hot?.zoo?.(c)} label={`伙伴动物园：${CONTINENT_LABEL[c]}`} />
                    </g>
                );
            })}

            {/* 海洋世界：大学那一栏换成 2×2，先把印着的旧位置盖掉，画 4 个淡的空位 */}
            {marine && (
                <g>
                    <rect x={MARINE_UNI_COVER.x} y={MARINE_UNI_COVER.y} width={MARINE_UNI_COVER.w} height={MARINE_UNI_COVER.h} fill={BOARD_BLUE} />
                    {Object.values(MARINE_UNI_AT).map(([x, y], i) => (
                        <polygon key={i} className="ab-uni-slot" points={housePoints(UNI_TILE_W, UNI_TILE_H, 0)} transform={`translate(${x - UNI_TILE_W / 2} ${y - UNI_TILE_H / 2})`} />
                    ))}
                    {generic && <GenericUniTile x={MARINE_UNI_AT.generic[0]} y={MARINE_UNI_AT.generic[1]} />}
                </g>
            )}

            {/* 大学 */}
            {(Object.keys(UNI_AT) as UniversityId[]).map((u) => {
                const [x, y] = marine ? MARINE_UNI_AT[u as keyof typeof MARINE_UNI_AT] : UNI_AT[u]!;
                const here = b.universities.includes(u);
                return (
                    <g key={u}>
                        {here && (
                            <g className={freshUnis.has(u) ? "anim-pop" : undefined}>
                                <UniTile u={u} x={x} y={y} />
                            </g>
                        )}
                        <HotShape shape="uni" x={x} y={y} hot={hot?.uni?.(u)} label={UNIVERSITY_LABEL[u]} />
                    </g>
                );
            })}

            {/* 海洋世界的新大学（M7-4）：板子右边那一条。泛用大学还在板上时，没人拿走的亮着，点一所就拿 */}
            {marine && (
                <g>
                    <rect className="ab-marine-col" x={W + 10 * S} y={8 * S} width={MARINE_COL_W - 18 * S} height={H - 16 * S} rx={14 * S} />
                    {MARINE_COL_ORDER.map((u, i) => {
                        const x = W + MARINE_COL_W / 2;
                        const y = 8 * S + (H - 16 * S) * ((i + 0.5) / MARINE_COL_ORDER.length);
                        const here = b.universities.includes(u);
                        const taken = view.players.some((p) => p.universities.includes(u));
                        // 重复协 II 能从供应堆再拿（别人、自己拿过的也行）：能点的不淡，亮的边框也不跟着淡（12-18 23:08）
                        const h = hot?.uni?.(u);
                        return (
                            <g key={u}>
                                <g opacity={h ? 1 : taken ? 0.2 : here ? 1 : 0.55}>
                                    <UniTile u={u} x={x} y={y} w={MARINE_UNI_W} h={MARINE_UNI_H} />
                                </g>
                                <HotShape shape="uni" x={x} y={y} w={MARINE_UNI_W} h={MARINE_UNI_H} hot={h} label={UNIVERSITY_LABEL[u]} />
                            </g>
                        );
                    })}
                </g>
            )}

            {/* 声望、保护项目整栏 */}
            {(["reputation", "project"] as const).map((t) => {
                const h = hot?.section?.(t);
                if (!h) return null;
                const s = SECTION[t];
                return (
                    <rect
                        key={t}
                        className={`ab-hot${h.on ? " on" : ""}`}
                        x={s.x + 8}
                        y={8}
                        width={s.w - 16}
                        height={H - 16}
                        rx={24}
                        role="button"
                        tabIndex={0}
                        aria-pressed={h.on}
                        aria-label={h.title}
                        onClick={h.onClick}
                        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), h.onClick())}
                    >
                        {h.title && <title>{h.title}</title>}
                    </rect>
                );
            })}

            {/* 工人 */}
            {(Object.keys(WORKER_BOX) as AssociationTaskType[]).map((t) => (
                <Workers key={t} view={view} task={t} names={names} />
            ))}
        </svg>
    );
}

function HotCircle({ cx, cy, r, hot, label, className = "" }: { cx: number; cy: number; r: number; hot?: Hot | null; label: string; className?: string }) {
    if (!hot) return className ? <circle className={className} cx={cx} cy={cy} r={r} /> : null;
    return (
        <circle
            className={`ab-hot${hot.on ? " on" : ""} ${className}`}
            cx={cx}
            cy={cy}
            r={r}
            role="button"
            tabIndex={0}
            aria-pressed={hot.on}
            aria-label={hot.title ?? label}
            onClick={hot.onClick}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), hot.onClick())}
        >
            <title>{hot.title ?? label}</title>
        </circle>
    );
}

/** 能拿的伙伴动物园、大学：照板块的外形描边（M2-6，原来是圆圈） */
function HotShape({ shape, x, y, hot, label, w: uw, h: uh }: { shape: "zoo" | "uni"; x: number; y: number; hot?: Hot | null; label: string; w?: number; h?: number }) {
    if (!hot) return null;
    const common = {
        className: `ab-hot ab-hot-shape${hot.on ? " on" : ""}`,
        role: "button",
        tabIndex: 0,
        "aria-pressed": hot.on,
        "aria-label": hot.title ?? label,
        onClick: hot.onClick,
        onKeyDown: (e: React.KeyboardEvent) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), hot.onClick()),
    };
    if (shape === "zoo") {
        const w = ZOO_TILE_W;
        const h = w * 0.8;
        return (
            <svg x={x - w / 2} y={y - h / 2} width={w} height={h} viewBox="-3 -3 106 86" overflow="visible">
                <polygon points={ZOO_SHAPE} {...common}>
                    <title>{hot.title ?? label}</title>
                </polygon>
            </svg>
        );
    }
    const w = uw ?? UNI_TILE_W;
    const h = uh ?? UNI_TILE_H;
    return (
        <polygon points={housePoints(w, h, 0)} transform={`translate(${x - w / 2} ${y - h / 2})`} {...common}>
            <title>{hot.title ?? label}</title>
        </polygon>
    );
}

/** 一项任务下面的工人：谁放了几个画几个，挤不下就叠着 */
function Workers({ view, task, names }: { view: GameState; task: AssociationTaskType; names: Names }) {
    const box = WORKER_BOX[task];
    const list: Seat[] = view.turnOrder.flatMap((s) => Array<Seat>(view.players[s].workersOnTask[task]).fill(s));
    const keys = list.map((s, i) => `${s}:${i}`);
    const fresh = useNewKeys(keys);
    if (list.length === 0) return null;
    const size = Math.min(box.h * 0.9, 150);
    const step = Math.min(size * 0.9, (box.w - size) / Math.max(1, list.length - 1));
    const x0 = box.x + (box.w - (size + step * (list.length - 1))) / 2;
    return (
        <g aria-label={`${list.map((s) => names[s]).join("、")}的工人`}>
            {list.map((s, i) => (
                <g key={keys[i]} className={fresh.has(keys[i]) ? "anim-worker-drop" : undefined}>
                    <Sprite sheet={WORKER_SPRITE} index={s} x={x0 + i * step} y={box.y + box.h - size} size={size} title={`${names[s]}的工人`} />
                </g>
            ))}
        </g>
    );
}

// ---------- 板块（M2-6 重画：都用 SVG 画，形状照实物，大小可以贴合协会板、地图上的阴影框） ----------

/** 伙伴动物园板块的外形：从图集里亚洲那块的轮廓描下来的（宽 100、高 80，上面两只"耳朵"、下面 U 形） */
const ZOO_SHAPE =
    "25.6,0 0,25.6 0,26.7 13.9,41.1 15.6,44.4 17.2,55.6 20,62.2 23.9,67.8 29.4,72.8 36.1,76.7 43.3,78.9 56.1,79.4 62.8,77.8 69.4,74.4 77.2,67.2 79.4,63.9 82.8,56.1 83.9,48.3 85.6,43.3 87.8,40 96.7,31.1 99.4,25.6 73.9,0.6 60,13.3 57.8,12.2 52.2,12.2 51.7,11.7 38.3,12.8";

/** 板块颜色：照协会板上印的（和卡上大洲图标的颜色一样） */
const ZOO_COLOR: Record<ContinentTag, string> = {
    americas: "#f39a3c",
    europe: "#79c3ea",
    asia: "#9fd89a",
    africa: "#f1d548",
    australia: "#ee4b5b",
};
const BADGE: Record<ContinentTag, string> = { africa: "Africa", americas: "Americas", asia: "Asia", australia: "Australia", europe: "Europe" };

const ZOO_TILE_W = ZOO_R * 2.6;
const UNI_TILE_W = UNI_R * 2.65;
const UNI_TILE_H = UNI_R * 1.78;

/** 大学板块的房子外形：屋顶占三成多；inset 是描边往里缩的量 */
const housePoints = (w: number, h: number, inset: number, roofK = 0.36) => {
    const roof = h * roofK;
    return `${w / 2},${inset} ${w - inset},${roof} ${w - inset},${h - inset} ${inset},${h - inset} ${inset},${roof}`;
};

export function ZooTile({ c, x, y, w = ZOO_TILE_W }: { c: ContinentTag; x: number; y: number; w?: number }) {
    const h = w * 0.8;
    return (
        <svg x={x - w / 2} y={y - h / 2} width={w} height={h} viewBox="-3 -3 106 86" className="ab-zoo" overflow="visible">
            <title>伙伴动物园：{CONTINENT_LABEL[c]}</title>
            <polygon points={ZOO_SHAPE} fill={ZOO_COLOR[c]} stroke="#1f2d36" strokeWidth={2.6} strokeLinejoin="round" />
            <circle cx={50} cy={43} r={25} fill="#fff" />
            <foreignObject x={29} y={22} width={42} height={42}>
                <span className="badge-icon ab-zoo-badge" data-type={BADGE[c]} />
            </foreignObject>
        </svg>
    );
}

/**
 * 大学板块：房子形状（屋顶占三成多），淡蓝底、深蓝边，里面照板上印的：
 * 手牌上限 5 + 1 声望；2 个科研；1 个科研 + 2 声望。w、h 给多大就画多大（协会板上扁一点，地图上方一点）
 */
/** 泛用大学（海洋世界）：一个科研 + 一个彩色的"任意动物"圆 */
function GenericUniTile({ x, y, w = UNI_TILE_W, h = UNI_TILE_H }: { x: number; y: number; w?: number; h?: number }) {
    const roofK = 0.36;
    const roof = h * roofK;
    const sw = Math.max(6, w * 0.025);
    const icon = Math.min(h * 0.44, w * 0.34);
    return (
        <g transform={`translate(${x - w / 2} ${y - h / 2})`} className="ab-uni-tile">
            <title>新大学：拿的时候从右边挑一种动物</title>
            <polygon points={housePoints(w, h, sw, roofK)} fill="#c9ced6" stroke="#24364f" strokeWidth={sw} strokeLinejoin="round" />
            <foreignObject x={0} y={roof} width={w} height={h - roof - sw}>
                <div className="ab-uni-in">
                    <span className="badge-icon" data-type="Science" style={{ width: icon, height: icon, borderRadius: "50%" }} />
                    <span className="ab-uni-any" style={{ width: icon, height: icon }} />
                </div>
            </foreignObject>
        </g>
    );
}

export function UniTile({ u, x, y, w = UNI_TILE_W, h = UNI_TILE_H, roofK = 0.36 }: { u: UniversityId; x: number; y: number; w?: number; h?: number; roofK?: number }) {
    const roof = h * roofK;
    const sw = Math.max(6, w * 0.025);
    const pts = housePoints(w, h, sw, roofK);
    const icon = Math.min(h * 0.44, w * 0.34);
    const science = <span className="badge-icon" data-type="Science" style={{ width: icon, height: icon, borderRadius: "50%" }} />;
    return (
        <g transform={`translate(${x - w / 2} ${y - h / 2})`} className="ab-uni-tile">
            <title>{UNIVERSITY_LABEL[u]}</title>
            <defs>
                <linearGradient id="uni-g" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#f4faff" />
                    <stop offset="1" stopColor="#c6e0f2" />
                </linearGradient>
            </defs>
            <polygon points={pts} fill="url(#uni-g)" stroke="#24364f" strokeWidth={sw} strokeLinejoin="round" />
            <polyline points={`${sw * 3},${roof + sw} ${w / 2},${sw * 3.2} ${w - sw * 3},${roof + sw}`} fill="none" stroke="#24364f" strokeOpacity={0.25} strokeWidth={sw * 0.6} />
            <foreignObject x={0} y={roof} width={w} height={h - roof - sw}>
                <div className="ab-uni-in">
                    {u === "handLimit" && (
                        <>
                            <Ico name="hand" size={icon} n={5} />
                            <Ico name="reputation" size={icon} n={1} />
                        </>
                    )}
                    {u === "science2" && (
                        <>
                            {science}
                            {science}
                        </>
                    )}
                    {u === "science1reputation2" && (
                        <>
                            {science}
                            <Ico name="reputation" size={icon} n={2} />
                        </>
                    )}
                    {isMarineUniversity(u) && (
                        <>
                            {science}
                            <span className="badge-icon" data-type={TAG_BADGE[MARINE_UNIVERSITY_TAG[u]]} style={{ width: icon, height: icon, borderRadius: "50%" }} />
                        </>
                    )}
                </div>
            </foreignObject>
        </g>
    );
}

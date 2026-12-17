// 协会板（M2-4）：实物图上叠东西。
//  - 板上还有的伙伴动物园、大学：亮出来，写着名字；拿完了的保持图上的淡色
//  - 工人：每项任务下面的格子里，谁放了几个就画几个（他的颜色）
//  - 捐赠：捐过的格子盖上"已捐"，下一次的格子描黄边
//  - 能点的（做协会行动、奖励板块拿大学 / 伙伴动物园时）：叶绿描边；选中的：向日葵黄
// 坐标是原图（3335×986）上的像素，量的时候先缩到 1400 宽再乘回来（S）。
import { CONTINENT_TAGS, DONATION_COSTS, type AssociationTaskType, type ContinentTag, type GameState, type Seat, type UniversityId } from "@ark/engine";

import type { Names } from "../describe";
import { CONTINENT_LABEL, UNIVERSITY_LABEL, UNIVERSITY_SHORT } from "../labels";
import { Sprite, WORKER_SPRITE } from "./sprites";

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
const ZOO_COLOR: Record<ContinentTag, string> = {
    americas: "#C9A86A",
    europe: "#6FB7D9",
    asia: "#7CC9A6",
    africa: "#9BCB57",
    australia: "#A57BC4",
};
const ZOO_R = 64 * S;
const UNI_AT: Record<UniversityId, [number, number]> = {
    handLimit: [1090 * S, 95 * S],
    science2: [962 * S, 243 * S],
    science1reputation2: [1160 * S, 243 * S],
};
const UNI_R = 62 * S;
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

export function AssocBoard({ view, names, hot }: { view: GameState; names: Names; hot?: AssocHot }) {
    const b = view.board;
    const n = view.options.playerCount;
    const next = donationCell(n, b.donations);

    return (
        <svg className="ab" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="协会板">
            <image href="/img/association-board.jpg" width={W} height={H} />

            {/* 捐赠：捐过的盖上，下一次的描黄边 */}
            {Array.from({ length: Math.min(b.donations, DONATION_COSTS[n as 2 | 3 | 4].length) }, (_, i) => {
                const [x, y] = donationCell(n, i);
                return (
                    <g key={i} className="ab-donated">
                        <circle cx={x} cy={y} r={34 * S} />
                        <text x={x} y={y + 6}>
                            已捐
                        </text>
                    </g>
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
                            <g className="ab-tile">
                                <circle cx={x} cy={y} r={ZOO_R * 0.92} fill={ZOO_COLOR[c]} />
                                <text x={x} y={y + 14}>
                                    {CONTINENT_LABEL[c]}
                                </text>
                            </g>
                        )}
                        <HotCircle cx={x} cy={y} r={ZOO_R} hot={hot?.zoo?.(c)} label={`伙伴动物园：${CONTINENT_LABEL[c]}`} />
                    </g>
                );
            })}

            {/* 大学 */}
            {(Object.keys(UNI_AT) as UniversityId[]).map((u) => {
                const [x, y] = UNI_AT[u];
                const here = b.universities.includes(u);
                const lines = UNIVERSITY_SHORT[u].split("\n");
                return (
                    <g key={u}>
                        {here && (
                            <g className="ab-tile ab-uni">
                                <circle cx={x} cy={y} r={UNI_R * 0.92} />
                                {lines.map((l, i) => (
                                    <text key={i} x={x} y={y + 12 + (i - (lines.length - 1) / 2) * 52}>
                                        {l}
                                    </text>
                                ))}
                            </g>
                        )}
                        <HotCircle cx={x} cy={y} r={UNI_R} hot={hot?.uni?.(u)} label={UNIVERSITY_LABEL[u]} />
                    </g>
                );
            })}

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

/** 一项任务下面的工人：谁放了几个画几个，挤不下就叠着 */
function Workers({ view, task, names }: { view: GameState; task: AssociationTaskType; names: Names }) {
    const box = WORKER_BOX[task];
    const list: Seat[] = view.turnOrder.flatMap((s) => Array<Seat>(view.players[s].workersOnTask[task]).fill(s));
    if (list.length === 0) return null;
    const size = Math.min(box.h * 0.9, 150);
    const step = Math.min(size * 0.9, (box.w - size) / Math.max(1, list.length - 1));
    const x0 = box.x + (box.w - (size + step * (list.length - 1))) / 2;
    return (
        <g aria-label={`${list.map((s) => names[s]).join("、")}的工人`}>
            {list.map((s, i) => (
                <Sprite key={i} sheet={WORKER_SPRITE} index={s} x={x0 + i * step} y={box.y + box.h - size} size={size} title={`${names[s]}的工人`} />
            ))}
        </g>
    );
}

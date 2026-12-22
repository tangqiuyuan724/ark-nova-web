// 桌面上的几块：一排牌、打出的牌、别人的概况（紧凑版）。协会板 M2-4 起在 AssocBoard.tsx。
import { animalById, appealIncome, handLimit, iconCount, kioskIncome, mapIncome, scoreSponsorEnd, SPONSOR_END_APPEAL, type GameState, type PlayerState, type Seat, type Tag } from "@ark/engine";

import { playerColor } from "../colors";
import type { Names } from "../describe";
import { variantName } from "../actionArt";
import { ACTION_LABEL, tagLabel } from "../labels";
import { scoreOf } from "../score";
import { CardThumb } from "../TablePanels";
import { AnimRes, useBump, useDeferredSlots, useFlipRow } from "./anim";
import { ACTION_ICON, CardTokens, Ico, TagBadge, VariantBadge } from "./Icon";
import type { CardPick } from "./picks";
import { SpriteImg, WORKER_SPRITE } from "./sprites";

/** 一排牌，scale 是相对原卡（375×522）的大小 */
export function CardRow({
    ids,
    scale,
    kind = "zoo",
    empty,
    pick,
    current,
    cost,
}: {
    ids: readonly string[];
    scale: number;
    kind?: "zoo" | "endgame";
    empty?: string;
    pick?: (card: string) => CardPick | null;
    /** 终局计分卡现在能拿几个保护点（M5-5） */
    current?: (card: string) => number;
    /** 手牌里的动物打折后要花多少钱（12-18 11:41；没打折是 undefined） */
    cost?: (card: string) => number | undefined;
}) {
    return (
        <div className="tb-cards" style={{ "--arkNovaZooCardScale": scale } as React.CSSProperties}>
            {ids.length === 0 && empty && <p className="lp-empty">{empty}</p>}
            {ids.map((id, i) => (
                <CardThumb key={`${id}-${i}`} id={id} kind={kind} pick={pick?.(id)} current={current?.(id)} cost={cost?.(id)} />
            ))}
        </div>
    );
}

/**
 * 打出的牌（M2-6 照实物摆法）：动物一列、赞助商一列，两列顶端对齐；
 * 每列往下叠，前面的牌只露出上边一条（等级/饲养区大小、图标），最后一张整张露出来。
 * 牌和公共区的一样大（缩放在 CSS 的 .tb-stack 里，跟展示区一起变）；鼠标停上去照样放大看。
 */
export function Tableau({ p, state, pick }: { p: PlayerState; state?: GameState; pick?: (card: string) => CardPick | null }) {
    // 育儿袋压着牌的动物：牌上边贴一个数字，压了几张（压的是哪几张只有主人看得到，M4-2；12-17 20:29 只写数字）
    const pouch = new Map(p.animals.filter((a) => (a.under?.length ?? 0) > 0).map((a) => [a.card, a.under!.length]));
    // 赞助商牌下面压的牌（澳洲专家的育儿袋）一样只写张数；牌上放着的标记画成木片（M5-4）
    const tucked = (id: string) => (p.sponsorUnder?.[id]?.length ? String(p.sponsorUnder[id].length) : undefined);
    // 动物那一列能点（群集动物选和谁住一起、搬动物进特殊饲养区，M4-3-1）
    const cols: {
        label: string;
        ids: readonly string[];
        tag?: (id: string) => string | undefined;
        tokens?: (id: string) => number | undefined;
        endScore?: (id: string) => { n: number; icon: "conservation" | "appeal" } | null;
        pick?: (card: string) => CardPick | null;
    }[] = [
        { label: "动物", ids: p.animals.map((a) => a.card), tag: (id) => (pouch.has(id) ? String(pouch.get(id)) : undefined), pick },
        // 有终局效果的赞助商：右边挂现在的终局分（12-18 01:59）
        { label: "赞助商", ids: p.sponsors, tag: tucked, tokens: (id) => p.sponsorTokens?.[id], endScore: (id) => endScoreOf(p, id, state) },
    ];
    return (
        <div className="tb-tableau tb-stacks">
            {cols.map((c) => (
                <section key={c.label} className="tb-col">
                    <h3>
                        {c.label} <b className="lp-num">{c.ids.length}</b>
                        {/* 动物右边：小、中、大型各几只，白底棕字（12-18 11:50） */}
                        {c.label === "动物" && <AnimalSizes ids={c.ids} />}
                    </h3>
                    <div className="tb-cards tb-stack">
                        {c.ids.map((id, i) => (
                            <CardThumb key={`${id}-${i}`} id={id} label={c.tag?.(id)} tokens={c.tokens?.(id)} tokenColor={playerColor(p.seat)} endScore={c.endScore?.(id)} pick={c.pick?.(id)} />
                        ))}
                    </div>
                </section>
            ))}
        </div>
    );
}

/** 赞助商现在的终局分：侧门（257）给吸引力，别的给保护点；没有终局效果的是 null */
function endScoreOf(p: PlayerState, id: string, state?: GameState): { n: number; icon: "conservation" | "appeal" } | null {
    const it = scoreSponsorEnd(p, id, state);
    if (it === null) return null;
    return SPONSOR_END_APPEAL.includes(id) ? { n: it.appeal, icon: "appeal" } : { n: it.conservation, icon: "conservation" };
}

/** 动物园里的图标：大洲、动物类别、科研、岩石、水（两行；海洋扩时多一个海洋动物） */
const tagRowsOf = (marine: boolean): readonly (readonly Tag[])[] => [
    ["africa", "americas", "asia", "australia", "europe", "science", "rock", "water"],
    marine ? ["bird", "predator", "reptile", "herbivore", "primate", "pet", "bear", "seaAnimal"] : ["bird", "predator", "reptile", "herbivore", "primate", "pet", "bear"],
];

/** 动物园标题那一行右边的图标顺序：大洲、动物、科研、岩石和水（12-18 11:28；海洋扩时多一个海洋动物） */
const zooIconOrderOf = (marine: boolean): readonly Tag[] =>
    marine
        ? ["africa", "americas", "asia", "australia", "europe", "bird", "predator", "reptile", "herbivore", "primate", "pet", "bear", "seaAnimal", "science", "rock", "water"]
        : ["africa", "americas", "asia", "australia", "europe", "bird", "predator", "reptile", "herbivore", "primate", "pet", "bear", "science", "rock", "water"];

/** 动物园标题那一行右边：每种图标几个，没有的置灰（12-18 11:24、11:28） */
export function ZooIcons({ p, marine = false }: { p: PlayerState; marine?: boolean }) {
    return (
        <span className="zoo-icons" aria-label="动物园里的图标">
            {zooIconOrderOf(marine).map((t) => (
                <TagBadge key={t} tag={t} n={iconCount(p, t)} size={26} title={`${tagLabel(t)}：${iconCount(p, t)}`} />
            ))}
        </span>
    );
}

/**
 * 每个人一张卡（M2-6 你说的：图案做底、上面压数字，不要小字）：
 *   名字（轮到的人边框发亮）、分数
 *   钱、收入（休息时拿多少：吸引力那一格的 + 贩售亭）、吸引力、保护点、声望、X 标记、手牌、能用的工人 / 一共几个
 *   动物园里的图标：每种几个（没有的淡掉）
 */
/** order：从上到下的座位，自己的永远在第一个（12-18 00:40），后面按行动顺序；没给就按行动顺序 */
function MiniStrength({ n }: { n: number }) {
    const tick = useBump(n);
    return (
        <b key={tick} className={`lp-num${tick > 0 ? " anim-bump" : ""}`}>
            {n}
        </b>
    );
}

function PlayerMiniRow({
    view,
    p,
    name,
    on,
    turn,
    marine,
    onPick,
}: {
    view: GameState;
    p: PlayerState;
    name: string;
    on: boolean;
    turn: boolean;
    marine: boolean;
    onPick?: (s: Seat) => void;
}) {
    const seat = p.seat;
    const income = appealIncome(p.appeal) + kioskIncome(p) + mapIncome(p);
    const score = scoreOf(p);
    const { slots } = useDeferredSlots(view, seat, p.actionSlots);
    const flip = useFlipRow<HTMLSpanElement>(slots.map((c) => c.type));
    return (
        <li>
            <button
                className={`pm-row${on ? " on" : ""}${turn ? " turn" : ""}`}
                style={{ "--who": playerColor(seat) } as React.CSSProperties}
                onClick={() => onPick?.(seat)}
                aria-pressed={on}
                title={`看${name}的动物园`}
            >
                <span className="pm-name">
                    {name}
                    <AnimRes value={score}>
                        {(n) => (
                            <b className="pm-score lp-num" title="分数">
                                {n}
                            </b>
                        )}
                    </AnimRes>
                </span>
                <span className="pm-res">
                    <AnimRes value={p.money}>{(n) => <Ico name="money" size={24} n={n} title="钱" />}</AnimRes>
                    <AnimRes value={income}>
                        {(n) => (
                            <span className="pm-inc" title={`休息时的收入：吸引力 ${appealIncome(p.appeal)} + 贩售亭 ${kioskIncome(p)}${mapIncome(p) > 0 ? ` + 地图 ${mapIncome(p)}` : ""}`}>
                                <Ico name="income" size={16} />
                                <b className="lp-num">+{n}</b>
                            </span>
                        )}
                    </AnimRes>
                    <AnimRes value={p.appeal}>{(n) => <Ico name="appeal" size={26} n={n} title="吸引力" />}</AnimRes>
                    <AnimRes value={p.conservation}>{(n) => <Ico name="conservation" size={26} n={n} title="保护点" />}</AnimRes>
                    <AnimRes value={p.reputation}>{(n) => <Ico name="reputation" size={24} n={n} title="声望" />}</AnimRes>
                    <AnimRes value={p.xTokens}>{(n) => <Ico name="xtoken" size={22} n={n} title="X 标记" />}</AnimRes>
                    <AnimRes value={p.hand.length}>
                        {(n) => (
                            <span className={`hd-count${p.hand.length > handLimit(p) ? " over" : ""}`} title={`手牌 ${p.hand.length}，上限 ${handLimit(p)}`}>
                                <Ico name="hand" size={24} n={n} />
                                <small>/{handLimit(p)}</small>
                            </span>
                        )}
                    </AnimRes>
                    <AnimRes value={p.workers.active}>
                        {(n) => (
                            <span className="pm-workers" title={`能用的工人 ${p.workers.active}`}>
                                <SpriteImg sheet={WORKER_SPRITE} index={seat} size={26} />
                                <b>{n}</b>
                            </span>
                        )}
                    </AnimRes>
                </span>
                {/* 行动卡的顺序：位置就是强度 1~5，II 面紫色底（12-17 18:07） */}
                <span className="pm-acts" aria-label="行动卡顺序">
                    {slots.map((c, i) => (
                        <span
                            key={c.type}
                            ref={flip.setRef(c.type)}
                            className={`pm-act${c.upgraded ? " up" : ""}${flip.usedKey === c.type ? " anim-card-used" : ""}`}
                            title={`强度 ${i + 1}：${variantName(c.type, c.variant) ?? ACTION_LABEL[c.type]} ${c.upgraded ? "II" : "I"}`}
                        >
                            <Ico name={ACTION_ICON[c.type]} size={20} />
                            <VariantBadge type={c.type} variant={c.variant} upgraded={c.upgraded} size={18} />
                            <MiniStrength n={i + 1} />
                            <CardTokens c={c} size={14} />
                        </span>
                    ))}
                </span>
                {tagRowsOf(marine).map((row, r) => (
                    <span key={r} className="pm-tags">
                        {row.map((t) => (
                            <TagBadge key={t} tag={t} n={iconCount(p, t)} size={22} title={`${tagLabel(t)}：${iconCount(p, t)}`} />
                        ))}
                    </span>
                ))}
            </button>
        </li>
    );
}

export function PlayerMini({ view, names, focus, onPick, order }: { view: GameState; names: Names; focus: Seat; onPick?: (s: Seat) => void; order?: readonly Seat[] }) {
    const marine = view.options.marine === true;
    return (
        <ol className="pm">
            {(order ?? view.turnOrder).map((seat) => (
                <PlayerMiniRow key={seat} view={view} p={view.players[seat]} name={names[seat]} on={seat === focus} turn={view.turn === seat} marine={marine} onPick={onPick} />
            ))}
        </ol>
    );
}

/** 小型（1~2 格）、中型（3 格）、大型（4 格以上）各几只 */
function AnimalSizes({ ids }: { ids: readonly string[] }) {
    const n = { 小: 0, 中: 0, 大: 0 };
    for (const id of ids) {
        const size = animalById(id)?.size;
        if (size === undefined) continue;
        n[size <= 2 ? "小" : size === 3 ? "中" : "大"]++;
    }
    return (
        <span className="tb-sizes">
            {(["小", "中", "大"] as const).map((k) => (
                <span key={k} className="tb-size" title={`${k}型动物 ${n[k]} 只`}>
                    {k}
                    <b className="lp-num">{n[k]}</b>
                </span>
            ))}
        </span>
    );
}

// 中间一栏（M2-1 的临时摆法，M2-2 起换成真正的桌面）：公共信息、展示区、保护项目、手牌。
// 牌用 E神的卡面缩小显示，鼠标停上去在旁边放大。
import {
    BREAK_TRACK_LENGTH,
    donationCost,
    HIDDEN,
    reputationRange,
    type GameState,
    type ProjectState,
    type Seat,
} from "@ark/engine";
import { useState } from "react";
import { create } from "zustand";

import { ArkCard } from "../cards/ArkCard";
import { playerColor } from "./colors";
import type { Names } from "./describe";
import { BONUS_TILE_LABEL, CONTINENT_LABEL, UNIVERSITY_LABEL } from "./labels";
import type { CardPick } from "./table/picks";

// ---------- 放大 ----------

interface Zoom {
    id: string;
    kind: "zoo" | "endgame";
    x: number;
    y: number;
}
const useZoom = create<{ zoom: Zoom | null }>(() => ({ zoom: null }));

/** 一张缩小的牌，鼠标停上去放大；pick 给了就是能点的（描绿边，角上写钱或等级） */
export function CardThumb({ id, kind = "zoo", label, pick }: { id: string; kind?: "zoo" | "endgame"; label?: string; pick?: CardPick | null }) {
    if (id === HIDDEN) return <div className="lp-card-back" aria-label="看不到的牌" />;
    const can = pick?.ready && pick.onClick;
    return (
        <figure
            className={`lp-thumb${pick?.ready ? " pickable" : ""}${pick?.on ? " picked" : ""}`}
            role={can ? "button" : undefined}
            tabIndex={can ? 0 : undefined}
            aria-pressed={can ? Boolean(pick.on) : undefined}
            onClick={can ? () => pick.onClick!() : undefined}
            onKeyDown={can ? (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), pick.onClick!()) : undefined}
            onMouseEnter={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                useZoom.setState({ zoom: { id, kind, x: r.right, y: r.top } });
            }}
            onMouseLeave={() => useZoom.setState({ zoom: null })}
        >
            <ArkCard id={id} kind={kind} />
            {pick?.badge && <span className="lp-badge">{pick.badge}</span>}
            {label && <figcaption>{label}</figcaption>}
        </figure>
    );
}

/** 放大的那张牌：放在缩小的牌右边，放不下就放左边 */
export function CardZoom() {
    const zoom = useZoom((s) => s.zoom);
    if (zoom === null) return null;
    const w = 0.8 * 375;
    const h = 0.8 * 522;
    const left = zoom.x + 12 + w > window.innerWidth ? zoom.x - w - 180 : zoom.x + 12;
    const top = Math.max(8, Math.min(zoom.y, window.innerHeight - h - 8));
    return (
        <div className="lp-zoom" style={{ left, top }} aria-hidden>
            <ArkCard id={zoom.id} kind={zoom.kind} />
        </div>
    );
}

// ---------- 公共信息 ----------

export function BoardStrip({ view, names }: { view: GameState; names: Names }) {
    const b = view.board;
    const total = BREAK_TRACK_LENGTH[view.options.playerCount];
    return (
        <section className="lp-panel lp-board" aria-label="公共版图">
            <div className="lp-facts">
                <Fact label="休息标记" value={b.breakCalledBy !== null ? `到终点了（${names[b.breakCalledBy]}叫的）` : `还差 ${b.breakRemaining} 格（共 ${total} 格）`} />
                <Fact label="牌库" value={`${b.deck.length} 张`} />
                <Fact label="弃牌堆" value={`${b.discard.length} 张`} />
                <Fact label="下一次捐赠" value={`${donationCost(view)} 元`} />
                <Fact label="板上的伙伴动物园" value={b.partnerZoos.map((c) => CONTINENT_LABEL[c]).join("、") || "没有了"} />
                <Fact label="板上的大学" value={b.universities.length ? `${b.universities.length} 所` : "没有了"} title={b.universities.map((u) => UNIVERSITY_LABEL[u]).join("\n")} />
                <Fact label="保护点 5 格旁" value={b.bonusTiles[5].map((t) => BONUS_TILE_LABEL[t]).join("、") || "拿完了"} />
                <Fact label="保护点 8 格旁" value={b.bonusTiles[8].map((t) => BONUS_TILE_LABEL[t]).join("、") || "拿完了"} />
            </div>
        </section>
    );
}

function Fact({ label, value, title }: { label: string; value: string; title?: string }) {
    return (
        <div className="lp-fact" title={title}>
            <span>{label}</span>
            <b>{value}</b>
        </div>
    );
}

/** 展示区 6 格。range 是某个人的声望范围（前几格是他能拿的） */
export function DisplayRow({ view, seat, names, pick }: { view: GameState; seat: Seat; names: Names; pick?: (slot: number) => CardPick | null }) {
    const range = reputationRange(view, seat);
    return (
        <section className="lp-panel" aria-label="展示区">
            <h2 className="lp-h">
                展示区
                <small>
                    前 {range} 格在<span style={{ color: playerColor(seat) }}>{names[seat]}</span>的声望范围里
                </small>
            </h2>
            <div className="lp-row lp-row-display">
                {view.board.display.map((c, i) => (
                    <div key={i} className={`lp-slot${i < range ? " in" : ""}`} style={{ "--who": playerColor(seat) } as React.CSSProperties}>
                        <span className="lp-slot-no">{i + 1}</span>
                        {c === null ? <div className="lp-card-empty">空</div> : <CardThumb id={c} pick={pick?.(i)} />}
                    </div>
                ))}
            </div>
        </section>
    );
}

/** 协会板上方打出的项目、下方的基础项目，牌下面写着谁支持了哪一档 */
export function ProjectsRow({ view, names }: { view: GameState; names: Names }) {
    const [open, setOpen] = useState(true);
    const all = [...view.board.projects.map((p) => ({ p, base: false })), ...view.board.baseProjects.map((p) => ({ p, base: true }))];
    return (
        <section className="lp-panel" aria-label="保护项目">
            <h2 className="lp-h">
                <button className="lp-fold" onClick={() => setOpen(!open)} aria-expanded={open}>
                    保护项目
                </button>
                <small>打出的 {view.board.projects.length} 张，基础的 {view.board.baseProjects.length} 张</small>
            </h2>
            {open && (
                <div className="lp-row">
                    {all.map(({ p, base }) => (
                        <div key={p.card} className="lp-project">
                            <CardThumb id={p.card} />
                            <Tokens p={p} names={names} />
                            {base && <span className="lp-chip">基础项目</span>}
                        </div>
                    ))}
                </div>
            )}
        </section>
    );
}

function Tokens({ p, names }: { p: ProjectState; names: Names }) {
    return (
        <ol className="lp-tokens" aria-label="三档">
            {p.tokens.map((t, i) => (
                <li key={i} title={t === null ? "空着" : t === "blocked" ? "2 人局挡住了" : `${names[t]}支持了`}>
                    {t === null ? "空" : t === "blocked" ? "挡" : <span className="lp-dot" style={{ background: playerColor(t) }} />}
                </li>
            ))}
        </ol>
    );
}

/** 某个人的手牌和终局计分卡 */
export function HandRow({ view, seat, names }: { view: GameState; seat: Seat; names: Names }) {
    const p = view.players[seat];
    return (
        <section className="lp-panel" aria-label="手牌">
            <h2 className="lp-h">
                <span style={{ color: playerColor(seat) }}>{names[seat]}</span>的手牌
                <small>{p.hand.length} 张</small>
            </h2>
            <div className="lp-row">
                {p.hand.length === 0 && <p className="lp-empty">没有手牌</p>}
                {p.hand.map((c, i) => (
                    <CardThumb key={`${c}-${i}`} id={c} />
                ))}
                {p.finalScoring.map((c, i) => (
                    <CardThumb key={`f${c}-${i}`} id={c} kind="endgame" label="终局计分卡" />
                ))}
            </div>
        </section>
    );
}

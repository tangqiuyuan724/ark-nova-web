// 牌：缩小的卡面（鼠标停上去在旁边放大）、展示区那一排（M2-4 起上面带着声望轨）。
import { HIDDEN, reputationRange, type GameState, type Seat } from "@ark/engine";
import { create } from "zustand";

import { ArkCard } from "../cards/ArkCard";
import { playerColor } from "./colors";
import type { Names } from "./describe";
import type { CardPick } from "./table/picks";
import { RepSegment } from "./table/Tracks";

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

/** 展示区 6 格。range 是某个人的声望范围（前几格是他能拿的） */
export function DisplayRow({
    view,
    seat,
    names,
    pick,
    track,
}: {
    view: GameState;
    seat: Seat;
    names: Names;
    pick?: (slot: number) => CardPick | null;
    /** 每格上面画对着的那一段声望轨（M2-4） */
    track?: boolean;
}) {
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
                        {track && <RepSegment view={view} slot={i} names={names} />}
                        <span className="lp-slot-no">{i + 1}</span>
                        {c === null ? <div className="lp-card-empty">空</div> : <CardThumb id={c} pick={pick?.(i)} />}
                    </div>
                ))}
            </div>
        </section>
    );
}


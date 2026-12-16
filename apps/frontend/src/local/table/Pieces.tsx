// 桌面上的几块：一排牌、打出的牌、别人的概况（紧凑版）、协会板。
import { donationCost, type GameState, type PlayerState, type Seat } from "@ark/engine";

import { playerColor } from "../colors";
import type { Names } from "../describe";
import { CONTINENT_LABEL } from "../labels";
import { scoreOf } from "../score";
import { CardThumb } from "../TablePanels";
import type { CardPick } from "./picks";

/** 一排牌，scale 是相对原卡（375×522）的大小 */
export function CardRow({
    ids,
    scale,
    kind = "zoo",
    empty,
    pick,
}: {
    ids: readonly string[];
    scale: number;
    kind?: "zoo" | "endgame";
    empty?: string;
    pick?: (card: string) => CardPick | null;
}) {
    return (
        <div className="tb-cards" style={{ "--arkNovaZooCardScale": scale } as React.CSSProperties}>
            {ids.length === 0 && empty && <p className="lp-empty">{empty}</p>}
            {ids.map((id, i) => (
                <CardThumb key={`${id}-${i}`} id={id} kind={kind} pick={pick?.(id)} />
            ))}
        </div>
    );
}

/** 打出的牌：动物、赞助商（照实物摆在地图旁边） */
export function Tableau({ p, scale }: { p: PlayerState; scale: number }) {
    return (
        <div className="tb-tableau">
            <section>
                <h3>
                    动物<small>{p.animals.length} 只</small>
                </h3>
                <CardRow ids={p.animals.map((a) => a.card)} scale={scale} empty="还没有动物" />
            </section>
            <section>
                <h3>
                    赞助商<small>{p.sponsors.length} 张</small>
                </h3>
                <CardRow ids={p.sponsors} scale={scale} empty="还没有赞助商" />
            </section>
        </div>
    );
}

/** 每个人一行：颜色、名字、四个数、手牌张数 */
export function PlayerMini({ view, names, focus, onPick }: { view: GameState; names: Names; focus: Seat; onPick?: (s: Seat) => void }) {
    return (
        <ol className="pm">
            {view.turnOrder.map((seat) => {
                const p = view.players[seat];
                const on = seat === focus;
                const turn = view.turn === seat;
                return (
                    <li key={seat}>
                        <button className={`pm-row${on ? " on" : ""}`} style={{ "--who": playerColor(seat) } as React.CSSProperties} onClick={() => onPick?.(seat)} aria-pressed={on}>
                            <span className="pm-name">
                                {names[seat]}
                                {turn && <span className="lp-chip lp-chip-act">轮到</span>}
                            </span>
                            <span className="pm-nums">
                                <Num label="钱" v={p.money} />
                                <Num label="吸引力" v={p.appeal} />
                                <Num label="保护点" v={p.conservation} />
                                <Num label="声望" v={p.reputation} />
                                <Num label="分数" v={scoreOf(p)} />
                                <Num label="手牌" v={p.hand.length} />
                            </span>
                        </button>
                    </li>
                );
            })}
        </ol>
    );
}

function Num({ label, v }: { label: string; v: number }) {
    return (
        <span className="pm-num">
            <b className="lp-num">{v}</b>
            <small>{label}</small>
        </span>
    );
}

/** 协会板（这一版只摆图和保护项目，工人、捐赠格的标记 M2-4 叠上去） */
export function AssociationPanel({ view, names, scale }: { view: GameState; names: Names; scale: number }) {
    const b = view.board;
    const projects = [...b.projects, ...b.baseProjects];
    return (
        <div className="tb-assoc">
            <img src="/img/association-board.jpg" alt="协会板" className="tb-assoc-img" />
            <p className="tb-assoc-facts">
                伙伴动物园还有 {b.partnerZoos.map((c) => CONTINENT_LABEL[c]).join("、") || "——"}；大学还有 {b.universities.length} 所；下一次捐 {donationCost(view)} 元
            </p>
            <div className="tb-projects" style={{ "--arkNovaZooCardScale": scale } as React.CSSProperties}>
                {projects.map((x) => (
                    <figure key={x.card} className="tb-project">
                        <CardThumb id={x.card} />
                        <ol className="lp-tokens">
                            {x.tokens.map((t, i) => (
                                <li key={i} title={t === null ? "空着" : t === "blocked" ? "2 人局挡住了" : `${names[t]}支持了`}>
                                    {t === null ? "" : t === "blocked" ? "挡" : <span className="lp-dot" style={{ background: playerColor(t) }} />}
                                </li>
                            ))}
                        </ol>
                    </figure>
                ))}
            </div>
        </div>
    );
}

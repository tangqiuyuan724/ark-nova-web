// 桌面上的几块：一排牌、打出的牌、别人的概况（紧凑版）。协会板 M2-4 起在 AssocBoard.tsx。
import { type GameState, type PlayerState, type Seat } from "@ark/engine";

import { playerColor } from "../colors";
import type { Names } from "../describe";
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


// 左边一列：每个人的概况。点一个人，中间的手牌换成他的（上帝视角时）。
import { targetNumber, victoryPoints, type GameState, type PlayerState, type Seat } from "@ark/engine";

import { playerColor } from "./colors";
import type { Names } from "./describe";
import { ACTION_LABEL, CONTINENT_LABEL } from "./labels";

const UNIVERSITY_SHORT = { handLimit: "手牌上限", science2: "2 科研", science1reputation2: "科研 + 声望" } as const;

export function PlayersPanel({
    view,
    names,
    focus,
    onFocus,
    acting,
}: {
    view: GameState;
    names: Names;
    focus: Seat;
    onFocus: ((seat: Seat) => void) | null;
    acting: readonly Seat[];
}) {
    return (
        <aside className="lp-players" aria-label="玩家">
            {view.turnOrder.map((seat) => (
                <PlayerCard
                    key={seat}
                    p={view.players[seat]}
                    name={names[seat]}
                    state={view}
                    focused={seat === focus}
                    acting={acting.includes(seat)}
                    onFocus={onFocus ? () => onFocus(seat) : null}
                />
            ))}
        </aside>
    );
}

function PlayerCard({
    p,
    name,
    state,
    focused,
    acting,
    onFocus,
}: {
    p: PlayerState;
    name: string;
    state: GameState;
    focused: boolean;
    acting: boolean;
    onFocus: (() => void) | null;
}) {
    const color = playerColor(p.seat);
    const chips: string[] = [];
    if (state.turnOrder[0] === p.seat) chips.push("先手");
    if (state.turn === p.seat) chips.push(state.acted ? "已做主行动" : "轮到 TA");
    if (state.endGame?.lastTurns.includes(p.seat)) chips.push("还有最后一回合");
    const rank = state.result?.players.find((r) => r.seat === p.seat)?.rank;
    if (rank !== undefined) chips.push(`第 ${rank} 名`);

    const body = (
        <>
            <div className="lp-pc-head">
                <span className="lp-dot" style={{ background: color }} />
                <strong>{name}</strong>
                {acting && <span className="lp-chip lp-chip-act">要操作</span>}
                {chips.map((c) => (
                    <span key={c} className="lp-chip">
                        {c}
                    </span>
                ))}
            </div>

            <dl className="lp-stats">
                <Stat label="钱" value={p.money} />
                <Stat label="吸引力" value={p.appeal} />
                <Stat label="保护点" value={p.conservation} />
                <Stat label="声望" value={p.reputation} />
            </dl>

            <dl className="lp-mini">
                <Mini label="X 标记" value={p.xTokens} />
                <Mini label="手牌" value={p.hand.length} />
                <Mini label="工人" value={`${p.workers.active} / ${p.workers.active + p.workers.lying}`} />
                <Mini label="目标数" value={targetNumber(p.conservation)} />
                <Mini label="胜利分" value={victoryPoints(p.appeal, p.conservation)} />
                <Mini label="终局卡" value={p.finalScoring.length} />
            </dl>

            <ol className="lp-slots" aria-label="行动卡（从强度 1 到 5）">
                {p.actionSlots.map((c, i) => (
                    <li key={c.type} className={c.upgraded ? "up" : ""} title={`强度 ${i + 1}${c.upgraded ? "，II 面" : "，I 面"}`}>
                        <b>{i + 1}</b>
                        {ACTION_LABEL[c.type]}
                        {c.upgraded && <sup>II</sup>}
                        {c.multipliers ? <em>×{c.multipliers + 1}</em> : null}
                    </li>
                ))}
            </ol>

            <p className="lp-zoo">
                建筑 {p.buildings.length}，动物 {p.animals.length}，赞助商 {p.sponsors.length}，支持项目 {p.leftTaken.length} 次
                {p.partnerZoos.length > 0 && <>；伙伴动物园：{p.partnerZoos.map((c) => CONTINENT_LABEL[c]).join("、")}</>}
                {p.universities.length > 0 && <>；大学：{p.universities.map((u) => UNIVERSITY_SHORT[u]).join("、")}</>}
            </p>
        </>
    );

    const style = { "--who": color } as React.CSSProperties;
    if (onFocus === null) {
        return (
            <section className={`lp-pc${focused ? " on" : ""}`} style={style}>
                {body}
            </section>
        );
    }
    return (
        <button className={`lp-pc${focused ? " on" : ""}`} style={style} onClick={onFocus} aria-pressed={focused} title="看 TA 的手牌">
            {body}
        </button>
    );
}

function Stat({ label, value }: { label: string; value: number }) {
    return (
        <div>
            <dt>{label}</dt>
            <dd className="lp-num">{value}</dd>
        </div>
    );
}

function Mini({ label, value }: { label: string; value: number | string }) {
    return (
        <div>
            <dt>{label}</dt>
            <dd>{value}</dd>
        </div>
    );
}

// 万能按钮（计划第 5 节）：把引擎列出的每条能走的指令写成一句中文，点了就走。
// 很丑，但能把一整局点完；后面几步把每一类操作换成在桌面上点，这里收进"开发"折叠栏。
// 引擎不列的走法（造好几个建筑、花 X 标记、协会做好几项、工具箱）要等桌面上的点法做好（M2-2 ~ M2-5）。
// 开局留牌、弃牌、终局填分这三种先有个简单的表单，不然按钮太多（8 张留 4 张就有 70 种）。
import {
    getLegalMoves,
    seatsToAct,
    validateMove,
    type CardId,
    type Decision,
    type GameState,
    type Move,
    type Seat,
} from "@ark/engine";
import { useMemo, useState } from "react";

import { playerColor } from "./colors";
import { describeMove, type Names } from "./describe";
import { ACTION_LABEL, DECISION_LABEL, RULE_ERROR_TEXT } from "./labels";
import { pickActor, send, useLocalGame } from "./localGame";
import { CardThumb } from "./TablePanels";

const SHOW_FIRST = 24;

function groupOf(state: GameState, move: Move): string {
    switch (move.t) {
        case "decide": {
            const d = state.pending.find((x) => x.id === move.id);
            return d ? DECISION_LABEL[d.kind] : "决定";
        }
        case "keepCards":
            return "开局留牌";
        case "xToken":
            return "X 标记行动";
        case "endTurn":
            return "结束回合";
        case "manual":
            return "工具箱";
        default:
            return `${ACTION_LABEL[move.t]}行动`;
    }
}

export function MovesPanel({ state, actor, names }: { state: GameState; actor: Seat | null; names: Names }) {
    const viewer = useLocalGame((s) => s.viewer);
    const busy = useLocalGame((s) => s.auto !== null);
    const acting = seatsToAct(state);

    if (state.phase === "ended") return null;

    return (
        <section className="lp-panel lp-moves" aria-label="能走的指令">
            <h2 className="lp-h">
                能做的
                {viewer === "all" && acting.length > 1 && (
                    <span className="lp-who-picker">
                        替谁操作：
                        {acting.map((s) => (
                            <button
                                key={s}
                                className={`lp-pill${s === actor ? " on" : ""}`}
                                style={{ "--who": playerColor(s) } as React.CSSProperties}
                                onClick={() => pickActor(s)}
                            >
                                {names[s]}
                            </button>
                        ))}
                    </span>
                )}
            </h2>
            {actor === null ? (
                <p className="lp-empty">现在不是你操作。等 {acting.map((s) => names[s]).join("、")}。</p>
            ) : (
                <MovesFor key={actor} state={state} actor={actor} disabled={busy} />
            )}
        </section>
    );
}

function MovesFor({ state, actor, disabled }: { state: GameState; actor: Seat; disabled: boolean }) {
    const moves = useMemo(() => getLegalMoves(state, actor), [state, actor]);
    const mine = state.pending.filter((d) => d.seat === actor);
    const keep = mine.find((d) => d.kind === "keepCards");
    const discard = mine.find((d) => d.kind === "discardCards");
    const fill = mine.find((d) => d.kind === "finalScore");

    const groups = useMemo(() => {
        const out = new Map<string, Move[]>();
        for (const m of moves) {
            if (keep && m.t === "keepCards") continue; // 用下面的选牌表单
            if (m.t === "decide" && ((discard && m.id === discard.id) || (fill && m.id === fill.id))) continue;
            const g = groupOf(state, m);
            out.set(g, [...(out.get(g) ?? []), m]);
        }
        return [...out.entries()];
    }, [moves, state, keep, discard, fill]);

    return (
        <div className="lp-moves-body">
            {keep?.kind === "keepCards" && (
                <CardPicker
                    title="从这 8 张里留 4 张（其余的背面朝上弃掉）"
                    options={keep.options}
                    count={keep.keep}
                    confirm="留下这 4 张"
                    disabled={disabled}
                    toMove={(cards) => ({ t: "keepCards", keep: cards })}
                    state={state}
                    actor={actor}
                />
            )}
            {discard?.kind === "discardCards" && (
                <CardPicker
                    title={`从手牌里弃 ${discard.count} 张`}
                    options={state.players[actor].hand}
                    count={discard.count}
                    confirm={`弃这 ${discard.count} 张`}
                    disabled={disabled}
                    toMove={(cards) => ({ t: "decide", id: discard.id, choice: { kind: "discardCards", cards } })}
                    state={state}
                    actor={actor}
                />
            )}
            {fill && <FinalScoreForm d={fill} state={state} actor={actor} disabled={disabled} />}

            {groups.length === 0 && !keep && !discard && !fill && <p className="lp-empty">没有能走的。</p>}
            {groups.map(([name, list]) => (
                <MoveGroup key={name} name={name} moves={list} disabled={disabled} actor={actor} />
            ))}
            <p className="lp-hint">这里只列引擎"不花 X 标记、一次做一样"的走法，试规则用。造好几个建筑、花 X 标记、协会一次做好几项、手动结算的工具箱都在桌面上。</p>
        </div>
    );
}

function MoveGroup({ name, moves, disabled, actor }: { name: string; moves: Move[]; disabled: boolean; actor: Seat }) {
    const [all, setAll] = useState(false);
    const shown = all ? moves : moves.slice(0, SHOW_FIRST);
    return (
        <div className="lp-group">
            <h3>
                {name}
                <small>{moves.length} 种</small>
            </h3>
            <div className="lp-group-btns">
                {shown.map((m, i) => (
                    <button key={i} className="lp-move" disabled={disabled} onClick={() => send(actor, m)}>
                        {describeMove(m)}
                    </button>
                ))}
                {moves.length > SHOW_FIRST && (
                    <button className="lp-btn lp-btn-ghost" onClick={() => setAll(!all)}>
                        {all ? "收起" : `再显示 ${moves.length - SHOW_FIRST} 种`}
                    </button>
                )}
            </div>
        </div>
    );
}

/** 挑几张牌：点牌选上 / 取消，选够了点确定 */
function CardPicker({
    title,
    options,
    count,
    confirm,
    disabled,
    toMove,
    state,
    actor,
}: {
    title: string;
    options: readonly CardId[];
    count: number;
    confirm: string;
    disabled: boolean;
    toMove: (cards: CardId[]) => Move;
    state: GameState;
    actor: Seat;
}) {
    const [picked, setPicked] = useState<number[]>([]);
    const cards = picked.map((i) => options[i]);
    const err = picked.length === count ? validateMove(state, actor, toMove(cards)) : null;
    return (
        <div className="lp-picker">
            <h3>
                {title}
                <small>
                    选了 {picked.length} / {count}
                </small>
            </h3>
            <div className="lp-row">
                {options.map((c, i) => {
                    const on = picked.includes(i);
                    return (
                        <button
                            key={i}
                            className={`lp-pick${on ? " on" : ""}`}
                            aria-pressed={on}
                            onClick={() => setPicked(on ? picked.filter((x) => x !== i) : picked.length < count ? [...picked, i] : picked)}
                        >
                            <CardThumb id={c} />
                        </button>
                    );
                })}
            </div>
            <button
                className="lp-btn lp-btn-main"
                disabled={disabled || picked.length !== count || err !== null}
                title={err ? RULE_ERROR_TEXT[err] : undefined}
                onClick={() => send(actor, toMove(cards)) && setPicked([])}
            >
                {confirm}
            </button>
        </div>
    );
}

/** 终局填分：终局计分卡给几个保护点（每张最多 4），带终局图标的牌给几个保护点、几个吸引力 */
function FinalScoreForm({ d, state, actor, disabled }: { d: Decision; state: GameState; actor: Seat; disabled: boolean }) {
    const p = state.players[actor];
    const [cards, setCards] = useState(0);
    const [cp, setCp] = useState(0);
    const [appeal, setAppeal] = useState(0);
    const move: Move = { t: "decide", id: d.id, choice: { kind: "finalScore", scoringCards: cards, conservation: cp, appeal } };
    const err = validateMove(state, actor, move);
    const num = (v: number, set: (n: number) => void, max: number, label: string) => (
        <label className="lp-num-field">
            <span>{label}</span>
            <input type="number" min={0} max={max} value={v} onChange={(e) => set(Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
        </label>
    );
    return (
        <div className="lp-picker">
            <h3>终局计分：看着自己的终局计分卡和打出的牌，填得了几分</h3>
            <div className="lp-row">
                {p.finalScoring.map((c) => (
                    <CardThumb key={c} id={c} kind="endgame" />
                ))}
            </div>
            <div className="lp-fill">
                {num(cards, setCards, 4 * p.finalScoring.length, `终局计分卡给的保护点（每张最多 4）`)}
                {num(cp, setCp, 40, "带终局图标的牌给的保护点")}
                {num(appeal, setAppeal, 40, "带终局图标的牌给的吸引力")}
            </div>
            <button className="lp-btn lp-btn-main" disabled={disabled || err !== null} title={err ? RULE_ERROR_TEXT[err] : undefined} onClick={() => send(actor, move)}>
                填好了
            </button>
        </div>
    );
}

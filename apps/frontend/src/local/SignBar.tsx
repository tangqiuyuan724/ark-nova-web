// 顶上一条（M2-6 缩窄了）：
//   左：导览牌（谁、做什么），主行动做完了右边出"结束回合"；
//       正在做行动（放建筑）时换成那个行动的面板：图标和强度、按钮、取消（M2-6，内容多就往下展开盖在桌面上）
//   中：操作的人的五张行动卡（图标 + 强度，能点的叶绿边、正在用的黄边、II 面紫色底）、X 标记 − n +、X 标记行动、工具箱
//   中右：休息（图标 + 推了几格/一共几格）、牌库、弃牌（M2-6 从公共区搬上来）
//   右：视角、撤销、随机走、退出
import { BREAK_TRACK_LENGTH, validateMove, type ActionType, type GameState, type Seat } from "@ark/engine";

import { playerColor } from "./colors";
import type { Names } from "./describe";
import { ACTION_LABEL } from "./labels";
import { AUTO_SPEEDS, leaveGame, send, setAutoSpeed, setViewer, startAuto, stopAuto, undo, useLocalGame, type AutoGoal, type AutoSpeed, type Viewer } from "./localGame";
import { promptOf } from "./prompt";
import { ActPanel, useActingFor } from "./table/ActPanel";
import { useCardControls } from "./table/cardControls";
import { ACTION_ICON, Ico } from "./table/Icon";
import { PlacePanel, usePlacingFor } from "./table/PlacePanel";

const GOALS: { goal: AutoGoal; label: string; title: string }[] = [
    { goal: "step", label: "走一步", title: "随机走一步" },
    { goal: "break", label: "到休息", title: "随机走到下一次休息结束" },
    { goal: "end", label: "到终局", title: "随机走到游戏结束" },
];

export function SignBar({ state, actor, names, onShowResult }: { state: GameState; actor: Seat | null; names: Names; onShowResult: () => void }) {
    const viewer = useLocalGame((s) => s.viewer);
    const auto = useLocalGame((s) => s.auto);
    const speed = useLocalGame((s) => s.autoSpeed);
    const canUndo = useLocalGame((s) => s.steps.length > 0 && s.auto === null);
    const prompt = promptOf(state, actor, names);
    const ended = state.phase === "ended";
    const color = prompt.who !== null ? playerColor(prompt.who) : undefined;
    // 主行动做完、决定都答完了：牌子上出一个"结束回合"（手动结算还能先点，所以不自动结束）
    const canEnd = actor !== null && auto === null && validateMove(state, actor, { t: "endTurn" }) === null;
    // 正在替 actor 做行动、放建筑：牌子换成行动面板
    const me = actor ?? (-1 as Seat);
    const placing = usePlacingFor(me, actor);
    const doing = useActingFor(me, actor);

    return (
        <header className="lp-bar">
            {placing || doing ? (
                <div className="lp-act" style={color ? ({ "--who": color } as React.CSSProperties) : undefined}>
                    {placing ? <PlacePanel state={state} seat={actor!} /> : <ActPanel state={state} />}
                </div>
            ) : (
                <div className={`lp-sign${prompt.who === null ? " lp-sign-quiet" : ""}`} style={color ? ({ "--who": color } as React.CSSProperties) : undefined} title={prompt.detail}>
                    {prompt.who !== null && <span className="lp-sign-post" aria-hidden />}
                    <p className="lp-sign-text">
                        {prompt.who !== null && <strong>{names[prompt.who]}</strong>}
                        <span>{prompt.text}</span>
                    </p>
                    {canEnd && actor !== null && (
                        <button className="lp-btn lp-btn-on-sign" onClick={() => send(actor, { t: "endTurn" })}>
                            结束回合
                        </button>
                    )}
                    {ended && (
                        <button className="lp-btn lp-btn-on-sign" onClick={onShowResult}>
                            成绩表
                        </button>
                    )}
                </div>
            )}

            <ActionStrip state={state} actor={actor} />

            <div className="lp-piles">
                <BreakCount state={state} names={names} />
                <span className="lp-pile" title="牌库">
                    牌库 <b className="lp-num">{state.board.deck.length}</b>
                </span>
                <span className="lp-pile" title="弃牌堆（背面朝上）">
                    弃 <b className="lp-num">{state.board.discard.length}</b>
                </span>
            </div>

            <div className="lp-tools">
                <select value={String(viewer)} onChange={(e) => setViewer(e.target.value === "all" ? "all" : (Number(e.target.value) as Viewer))} aria-label="视角">
                    <option value="all">上帝视角</option>
                    {names.map((n, i) => (
                        <option key={i} value={i}>
                            {n}的视角
                        </option>
                    ))}
                </select>
                <button className="lp-btn" onClick={undo} disabled={!canUndo}>
                    撤销
                </button>
                <span className="lp-auto" role="group" aria-label="随机走">
                    {auto ? (
                        <button className="lp-btn lp-btn-stop" onClick={stopAuto}>
                            停（{auto.done} 步）
                        </button>
                    ) : (
                        GOALS.map((g) => (
                            <button key={g.goal} className="lp-btn" onClick={() => startAuto(g.goal)} disabled={ended} title={g.title}>
                                {g.label}
                            </button>
                        ))
                    )}
                    <select value={speed} onChange={(e) => setAutoSpeed(e.target.value as AutoSpeed)} aria-label="随机走的速度">
                        {(Object.keys(AUTO_SPEEDS) as AutoSpeed[]).map((k) => (
                            <option key={k} value={k}>
                                {AUTO_SPEEDS[k].label}速
                            </option>
                        ))}
                    </select>
                </span>
                <button className="lp-btn lp-btn-ghost" onClick={leaveGame} title="回开始页">
                    退出
                </button>
            </div>
        </header>
    );
}

/** 休息：图标 + 推了几格/一共几格；有人叫了休息，鼠标停上去看是谁 */
function BreakCount({ state, names }: { state: GameState; names: Names }) {
    const total = BREAK_TRACK_LENGTH[state.options.playerCount];
    const at = total - state.board.breakRemaining;
    const called = state.board.breakCalledBy;
    return (
        <span className="lp-pile lp-break" title={called !== null ? `${names[called]}叫的休息` : `休息轨：推了 ${at} 格，一共 ${total} 格`}>
            <Ico name="break" size={22} />
            <b className="lp-num">{at}</b>
            <small>/{total}</small>
        </span>
    );
}

/** 操作的人的五张行动卡、X 标记、X 标记行动、工具箱 */
function ActionStrip({ state, actor }: { state: GameState; actor: Seat | null }) {
    const c = useCardControls(state, actor, actor);
    if (c === null || actor === null || state.phase !== "actions") return null;
    const slots = state.players[actor].actionSlots;
    return (
        <nav className="as" aria-label="行动卡" style={{ "--who": playerColor(actor) } as React.CSSProperties}>
            {slots.map((s) => {
                const t: ActionType = s.type;
                const ready = c.ready(t);
                return (
                    <button
                        key={t}
                        className={`as-card${s.upgraded ? " up" : ""}${ready ? " ready" : ""}${ready && c.xMode ? " x" : ""}${c.on === t ? " on" : ""}`}
                        disabled={!ready}
                        onClick={() => c.click(t)}
                        title={`${ACTION_LABEL[t]}${s.upgraded ? " II" : " I"}，强度 ${c.strength(t)}`}
                        aria-pressed={c.on === t}
                    >
                        <Ico name={ACTION_ICON[t]} size={24} />
                        <b className={`lp-num${c.boosted(t) ? " as-boost" : ""}`}>{c.strength(t)}</b>
                        {s.multipliers ? <i className="as-mult">×{s.multipliers + 1}</i> : null}
                    </button>
                );
            })}
            <span className={`as-x${c.canSetX ? "" : " off"}`} title="这次花几个 X 标记（加在用的那张卡的强度上）">
                <button className="lp-btn" onClick={() => c.setX(c.x - 1)} disabled={!c.canSetX || c.x === 0} aria-label="少花一个 X 标记">
                    −
                </button>
                <Ico name="xtoken" size={22} title={`花 ${c.x} 个，手上 ${c.maxX} 个`} />
                <b className="as-xn lp-num">{c.x}</b>
                <button className="lp-btn" onClick={() => c.setX(c.x + 1)} disabled={!c.canSetX || c.x >= c.maxX} aria-label="多花一个 X 标记">
                    +
                </button>
                <small className="as-have">/{c.maxX}</small>
            </span>
            <button className={`lp-btn as-xact${c.xMode ? " lp-btn-on" : ""}`} onClick={c.toggleX} disabled={!c.canX && !c.xMode} title="X 标记行动：一张卡挪到 1 号位，拿 1 个 X 标记">
                <Ico name="xtoken" size={18} />
                +1
            </button>
            {c.canTool && (
                <button className="lp-btn" onClick={c.openTool} title="手动结算工具箱">
                    工具箱
                </button>
            )}
        </nav>
    );
}

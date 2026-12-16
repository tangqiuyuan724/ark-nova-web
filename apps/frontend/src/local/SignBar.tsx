// 顶上的"导览牌"：现在轮到谁、要做什么；右边是视角、撤销、随机走。
import { validateMove, type GameState, type Seat } from "@ark/engine";

import { playerColor } from "./colors";
import type { Names } from "./describe";
import { AUTO_SPEEDS, leaveGame, send, setAutoSpeed, setViewer, startAuto, stopAuto, undo, useLocalGame, type AutoGoal, type AutoSpeed, type Viewer } from "./localGame";
import { promptOf } from "./prompt";

const GOALS: { goal: AutoGoal; label: string }[] = [
    { goal: "step", label: "走一步" },
    { goal: "break", label: "走到休息完" },
    { goal: "end", label: "走到终局" },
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

    return (
        <header className="lp-bar">
            <div className={`lp-sign${prompt.who === null ? " lp-sign-quiet" : ""}`} style={color ? ({ "--who": color } as React.CSSProperties) : undefined}>
                {prompt.who !== null && <span className="lp-sign-post" aria-hidden />}
                <p className="lp-sign-text">
                    {prompt.who !== null && <strong>{names[prompt.who]}</strong>}
                    <span>{prompt.text}</span>
                </p>
                {prompt.detail && <p className="lp-sign-detail">{prompt.detail}</p>}
                {canEnd && actor !== null && (
                    <button className="lp-btn lp-btn-on-sign" onClick={() => send(actor, { t: "endTurn" })}>
                        结束回合
                    </button>
                )}
                {ended && (
                    <button className="lp-btn lp-btn-on-sign" onClick={onShowResult}>
                        看终局成绩
                    </button>
                )}
            </div>

            <div className="lp-tools">
                <label className="lp-tool">
                    <span>视角</span>
                    <select value={String(viewer)} onChange={(e) => setViewer(e.target.value === "all" ? "all" : (Number(e.target.value) as Viewer))}>
                        <option value="all">上帝视角</option>
                        {names.map((n, i) => (
                            <option key={i} value={i}>
                                {n}的视角
                            </option>
                        ))}
                    </select>
                </label>

                <button className="lp-btn" onClick={undo} disabled={!canUndo}>
                    撤销
                </button>

                <div className="lp-tool lp-auto">
                    <span>随机走</span>
                    {auto ? (
                        <button className="lp-btn lp-btn-stop" onClick={stopAuto}>
                            停下（已走 {auto.done} 步）
                        </button>
                    ) : (
                        GOALS.map((g) => (
                            <button key={g.goal} className="lp-btn" onClick={() => startAuto(g.goal)} disabled={ended}>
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
                </div>

                <button className="lp-btn lp-btn-ghost" onClick={leaveGame}>
                    回开始页
                </button>
            </div>
        </header>
    );
}

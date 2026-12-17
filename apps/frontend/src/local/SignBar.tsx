// 导览牌那一块。原来是页面顶上横着的一条；12-17 13:18 你说挪到右边那栏最上面，和玩家卡片一样宽，左边不再有固定的顶栏。
// 从上到下：
//   导览牌（谁、做什么；打完了出"成绩表"）
//   休息（图标 + 推了几格/一共几格）、牌库、弃牌
//   视角、随机走。联机时（M3-3）没有视角和随机走；旁观的人这里写"旁观"
//   （退出 12-17 13:36 挪到了悬浮框名字上面）
//   （撤销 12-17 13:25 挪到了悬浮框的行动栏）
// 行动卡、X 标记（12-17 13:10）和所有做决定的按钮（行动面板、结束回合、留牌的确定……，12-17 13:18）都在底部悬浮框的行动栏，
// 见 table/DockActions.tsx
import { BREAK_TRACK_LENGTH, type GameState, type Seat } from "@ark/engine";

import { playerColor } from "./colors";
import type { Names } from "./describe";
import { AUTO_SPEEDS, setAutoSpeed, setViewer, startAuto, stopAuto, useLocalGame, type AutoGoal, type AutoSpeed, type Viewer } from "./localGame";
import { promptOf } from "./prompt";
import { Ico } from "./table/Icon";

const GOALS: { goal: AutoGoal; label: string; title: string }[] = [
    { goal: "step", label: "走一步", title: "随机走一步" },
    { goal: "break", label: "到休息", title: "随机走到下一次休息结束" },
    { goal: "end", label: "到终局", title: "随机走到游戏结束" },
];

export function SignBar({ state, actor, names, onShowResult }: { state: GameState; actor: Seat | null; names: Names; onShowResult: () => void }) {
    const viewer = useLocalGame((s) => s.viewer);
    const auto = useLocalGame((s) => s.auto);
    const speed = useLocalGame((s) => s.autoSpeed);
    const online = useLocalGame((s) => s.online !== null);
    const watching = useLocalGame((s) => s.online !== null && s.online.you === null);
    const prompt = promptOf(state, actor, names);
    const ended = state.phase === "ended";
    const color = prompt.who !== null ? playerColor(prompt.who) : undefined;
    return (
        <header className="lp-bar">
            <div className={`lp-sign${prompt.who === null ? " lp-sign-quiet" : ""}`} style={color ? ({ "--who": color } as React.CSSProperties) : undefined} title={prompt.detail}>
                {prompt.who !== null && <span className="lp-sign-post" aria-hidden />}
                <p className="lp-sign-text">
                    {prompt.who !== null && <strong>{names[prompt.who]}</strong>}
                    <span>{prompt.text}</span>
                </p>
                {ended && (
                    <button className="lp-btn lp-btn-on-sign" onClick={onShowResult}>
                        成绩表
                    </button>
                )}
            </div>

            <div className="lp-piles">
                <BreakCount state={state} names={names} />
                <span className="lp-pile" title="牌库">
                    牌库 <b className="lp-num">{state.board.deck.length}</b>
                </span>
                <span className="lp-pile" title="弃牌堆（背面朝上）">
                    弃 <b className="lp-num">{state.board.discard.length}</b>
                </span>
            </div>

            {online ? (
                watching && (
                    <div className="lp-tools">
                        <span className="lp-chip">旁观</span>
                    </div>
                )
            ) : (
            <div className="lp-tools">
                <select value={String(viewer)} onChange={(e) => setViewer(e.target.value === "all" ? "all" : (Number(e.target.value) as Viewer))} aria-label="视角">
                    <option value="all">上帝视角</option>
                    {names.map((n, i) => (
                        <option key={i} value={i}>
                            {n}的视角
                        </option>
                    ))}
                </select>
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
            </div>
            )}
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

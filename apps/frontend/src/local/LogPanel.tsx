// 右边一栏：日志。每一步一块：谁做了什么（粗），下面是引擎说发生了什么。
// 某个人的视角下，别人抽到、弃掉的牌只显示张数（eventsForViewer）。
import { eventsForViewer } from "@ark/engine";
import { useEffect, useRef } from "react";

import { playerColor } from "./colors";
import { describeEvent, describeMove, type Names } from "./describe";
import { useLocalGame } from "./localGame";

/** 只显示最近这么多步（打完一局要走好几百步，全画出来太慢；往前的看不到也不要紧） */
const SHOW_LAST = 300;

export function LogPanel({ names }: { names: Names }) {
    const steps = useLocalGame((s) => s.steps);
    const viewer = useLocalGame((s) => s.viewer);
    // 有新的一步就把日志框滚到底。只滚日志框自己（不用 scrollIntoView：它会连整页一起滚，
    // 而且新版 Chrome 里它返回 Promise，直接当 useEffect 的返回值会让 React 报错、整页白掉）
    const box = useRef<HTMLElement>(null);
    useEffect(() => {
        const el = box.current;
        if (el) el.scrollTop = el.scrollHeight;
    }, [steps.length]);

    const first = Math.max(0, steps.length - SHOW_LAST);
    return (
        <aside className="lp-panel lp-log" aria-label="日志" ref={box}>
            <h2 className="lp-h">
                日志<small>{steps.length} 步</small>
            </h2>
            <ol className="lp-log-list" start={first + 1}>
                {first > 0 && <li className="lp-log-more">前面 {first} 步没显示</li>}
                {steps.slice(first).map((s, i) => {
                    const events = viewer === "all" ? s.events : eventsForViewer(s.events, viewer);
                    const lines = events.map((e) => describeEvent(e, names)).filter((x): x is string => x !== null);
                    const hidden = viewer !== "all" && viewer !== s.seat && (s.move.t === "keepCards" || (s.move.t === "decide" && s.move.choice.kind.startsWith("discard")));
                    return (
                        <li key={first + i} style={{ "--who": playerColor(s.seat) } as React.CSSProperties}>
                            <p className="lp-log-move">
                                <b>{names[s.seat]}</b>
                                {hidden ? "做了一个看不到内容的选择" : describeMove(s.move)}
                            </p>
                            {lines.length > 0 && (
                                <ul>
                                    {lines.map((l, j) => (
                                        <li key={j}>{l}</li>
                                    ))}
                                </ul>
                            )}
                        </li>
                    );
                })}
            </ol>
        </aside>
    );
}

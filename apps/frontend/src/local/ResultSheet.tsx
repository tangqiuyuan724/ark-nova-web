// 终局成绩表（M2-1 的简表）。按名次排，第一名一行高亮；下面每人一栏终局加分的明细（M5-5）。
import type { GameResult } from "@ark/engine";
import { useEffect } from "react";

import { playerColor } from "./colors";
import { finalItem, gainText } from "./finalItems";
import type { Names } from "./describe";
import { scoreFromVp } from "./score";

export function ResultSheet({ result, names, onClose }: { result: GameResult; names: Names; onClose: () => void }) {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);

    const tied = result.winners.length > 1;
    return (
        <div className="lp-overlay" role="dialog" aria-modal="true" aria-labelledby="lp-result-title">
            <section className="lp-sheet">
                <h2 id="lp-result-title">
                    {result.winners.map((s) => names[s]).join("、")}
                    {tied ? "并列第一" : "赢了"}
                </h2>
                <table className="lp-result">
                    <thead>
                        <tr>
                            <th>名次</th>
                            <th>名字</th>
                            <th>吸引力</th>
                            <th>保护点</th>
                            <th>分数</th>
                            <th>支持项目</th>
                        </tr>
                    </thead>
                    <tbody>
                        {result.players.map((r) => (
                            <tr key={r.seat} className={r.rank === 1 ? "win" : ""}>
                                <td>{r.rank}</td>
                                <td>
                                    <span className="lp-dot" style={{ background: playerColor(r.seat) }} /> {names[r.seat]}
                                </td>
                                <td className="lp-num">{r.appeal}</td>
                                <td className="lp-num">{r.conservation}</td>
                                <td className="lp-num lp-vp">{scoreFromVp(r.victoryPoints)}</td>
                                <td className="lp-num">{r.supports}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                <div className="lp-breakdown">
                    {result.players.map((r) => (
                        <section key={r.seat} className="lp-bd" style={{ "--who": playerColor(r.seat) } as React.CSSProperties}>
                            <h3>
                                {names[r.seat]}
                                <span>终局 {gainText(sum(r.breakdown))}</span>
                            </h3>
                            {r.breakdown.length === 0 ? (
                                <p className="lp-empty">没有终局加分</p>
                            ) : (
                                <table>
                                    <tbody>
                                        {r.breakdown.map((it, i) => {
                                            const f = finalItem(it);
                                            return (
                                                <tr key={i} className={it.conservation + it.appeal > 0 ? "" : "zero"}>
                                                    <th>{f.name}</th>
                                                    <td>{f.what}</td>
                                                    <td className="lp-num">{f.gain}</td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            )}
                        </section>
                    ))}
                </div>
                <p className="lp-hint">分数 = 吸引力 + 保护点换的分（前 10 个每个 2 分，第 11 个起每个 3 分）− 14。分数一样时，支持保护项目多的排前面。</p>
                <button className="lp-btn lp-btn-main" onClick={onClose}>
                    收起，看最后的局面
                </button>
            </section>
        </div>
    );
}

const sum = (items: readonly { conservation: number; appeal: number }[]) => ({
    conservation: items.reduce((n, i) => n + i.conservation, 0),
    appeal: items.reduce((n, i) => n + i.appeal, 0),
});

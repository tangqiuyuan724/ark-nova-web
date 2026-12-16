// 终局成绩表（M2-1 的简表；M2-5 再加终局计分卡的明细）。按名次排，第一名一行高亮。
import type { GameResult } from "@ark/engine";
import { useEffect } from "react";

import { playerColor } from "./colors";
import type { Names } from "./describe";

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
                            <th>目标数</th>
                            <th>胜利分</th>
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
                                <td className="lp-num">{r.target}</td>
                                <td className="lp-num lp-vp">{r.victoryPoints}</td>
                                <td className="lp-num">{r.supports}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                <p className="lp-hint">胜利分 = 吸引力 − 目标数（目标数看保护点）。胜利分一样时，支持保护项目多的排前面。</p>
                <button className="lp-btn lp-btn-main" onClick={onClose}>
                    收起，看最后的局面
                </button>
            </section>
        </div>
    );
}

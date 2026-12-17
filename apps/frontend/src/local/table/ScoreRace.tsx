// 分数：每人一个数字（算法见 score.ts）和一条进度条（从开局的 −14 走到 100，到头就触发游戏结束）。
import type { GameState } from "@ark/engine";

import { playerColor } from "../colors";
import type { Names } from "../describe";
import { SCORE_END, scoreOf } from "../score";

/** 进度条的起点：开局最低的分数 */
const SCORE_MIN = -14;

export function Scores({ view, names }: { view: GameState; names: Names }) {
    return (
        <ol className="sc" aria-label="分数">
            {view.turnOrder.map((seat) => {
                const p = view.players[seat];
                const score = scoreOf(p);
                const fill = Math.max(0, Math.min(1, (score - SCORE_MIN) / (SCORE_END - SCORE_MIN)));
                return (
                    <li key={seat} style={{ "--who": playerColor(seat) } as React.CSSProperties} title={`吸引力 ${p.appeal}，保护点 ${p.conservation}`}>
                        <span className="sc-name">{names[seat]}</span>
                        <b className="sc-n lp-num">{score}</b>
                        <span className="sc-bar" title={score >= SCORE_END ? `到 ${SCORE_END} 了` : `到 ${SCORE_END} 还差 ${SCORE_END - score}`}>
                            <i style={{ width: `${fill * 100}%` }} />
                        </span>
                    </li>
                );
            })}
        </ol>
    );
}

// 分数：每人一个数字（算法见 score.ts），旁边小字写到 100 还差多少。到 100 就触发游戏结束。
import type { GameState } from "@ark/engine";

import { playerColor } from "../colors";
import type { Names } from "../describe";
import { SCORE_END, scoreOf } from "../score";

export function Scores({ view, names }: { view: GameState; names: Names }) {
    return (
        <ol className="sc" aria-label="分数">
            {view.turnOrder.map((seat) => {
                const p = view.players[seat];
                const score = scoreOf(p);
                const left = SCORE_END - score;
                return (
                    <li key={seat} style={{ "--who": playerColor(seat) } as React.CSSProperties} title={`吸引力 ${p.appeal}，保护点 ${p.conservation}`}>
                        <span className="sc-name">{names[seat]}</span>
                        <b className="sc-n lp-num">{score}</b>
                        <small className="sc-left">{left > 0 ? `到 ${SCORE_END} 还差 ${left}` : `到 ${SCORE_END} 了`}</small>
                    </li>
                );
            })}
        </ol>
    );
}

// 分数（你 12-17 定的算法，一个数字）：吸引力 + 保护点换的分 − 14。
// 保护点：前 10 个每个 2 分，第 11 个起每个 3 分。开局的吸引力按先后手是 0、1、2、3，所以第二位一开始是 −13、第三位 −12。
// 到 100 就触发游戏结束（和规则书"两个标记碰上"是一回事：分数 = 100 + 胜利分）。
import { conservationScore, type PlayerState } from "@ark/engine";

export const SCORE_END = 100;

export const scoreOf = (p: Pick<PlayerState, "appeal" | "conservation">) => p.appeal + conservationScore(p.conservation);

/** 引擎成绩里的胜利分换成分数 */
export const scoreFromVp = (vp: number) => vp + SCORE_END;

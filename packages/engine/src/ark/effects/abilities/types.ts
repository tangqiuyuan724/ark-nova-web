// 动物能力的效果文件（M4，总计划 4.4 节）：一个关键词一个文件，都长这样。
import type { AnimalCard } from "../../content/index.js";
import type { GameEvent, GameState, Seat } from "../../types.js";
import { abilityLabel } from "./names.js";

export interface AbilityContext {
    state: GameState;
    /** 打出这只动物的人 */
    seat: Seat;
    /** 这只动物 */
    card: AnimalCard;
    keyword: string;
    /** 牌上印的数（疾跑 3 的 3）或者大洲（标志性动物：Europe）；没印的是 undefined */
    value: number | string | undefined;
    events: GameEvent[];
}

export interface AbilityEffect {
    /** E神数据里的关键词（keywords.json 的 id） */
    keyword: string;
    /** 打出这只动物、吸引力 / 保护点 / 声望加完以后马上做。要选的排成决定 */
    play(ctx: AbilityContext): void;
}

/** 牌上印的数；没印的当 1（E神数据里"创造力"没写数，卡面上是拿 1 个） */
export const amount = (ctx: AbilityContext): number => (typeof ctx.value === "number" ? ctx.value : 1);

/** 日志里"为什么"那一栏：牌号 + 能力名，比如"动物 402的群居"（前端把"动物 402"换成牌名：动物「狮子」的群居） */
export const why = (ctx: AbilityContext): string => `动物 ${ctx.card.id}的${abilityLabel(ctx.keyword, ctx.value)}`;

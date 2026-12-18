// 赞助商牌效果（M5）：一张牌一个对象，写着它管牌上哪几类效果、在哪些时机做什么。
// 牌上的某类效果（打出时 / 被动 / 收入 / 终局）有了这里的实现就是自动；没有的照旧走手动结算（manual.ts）。
import type { AnimalCard, Tag } from "../../content/index.js";
import type { GameEvent, GameState, Seat } from "../../types.js";

export type SponsorEffectType = "immediate" | "passive" | "income" | "endgame";

export interface SponsorContext {
    state: GameState;
    /** 牌的主人 */
    owner: Seat;
    card: string;
    events: GameEvent[];
}

export interface SponsorEffect {
    /** 这个文件做了牌上哪几类效果（没写的那几类还是手动） */
    covers: SponsorEffectType[];
    /** 休息第 ⑤ 步收入 */
    income?(ctx: SponsorContext): void;
    /** 打出这张牌时（"打出时"的效果，M5-3 起）。在打赞助商的先后那一排里是一项（"effect"） */
    onPlay?(ctx: SponsorContext): void;
    /**
     * 主人打出一只动物时（不看图标，看这只动物，M5-3：世界动物园协会特别任务）。在打动物的先后那一排里和图标触发一样是一项
     */
    animal?: {
        applies(state: GameState, owner: Seat, animal: AnimalCard): boolean;
        chip(animal: AnimalCard): TriggerChip;
        on(ctx: SponsorContext, animal: AnimalCard): void;
    };
    /**
     * 有牌放进某个动物园、打出了图标（M5-1）。scope：any = 任何人的动物园都算；own = 只算主人自己的。
     * icons：这次打出的图标，一个图标一项（一张牌两个研究图标就是两项）。tags：管哪几种图标。
     * chip：打牌的人自己的这张牌被触发时，在"先后"那一排里怎么显示（M5-2）
     */
    /**
     * 有人打出一张赞助商牌时（推销团队 282：人物赞助商）。打牌的人自己的放进打赞助商的"先后"那一排（"sponsor:282"），
     * 别人的打出时马上做
     */
    sponsorPlayed?: {
        applies(played: string): boolean;
        chip: TriggerChip;
        on(ctx: SponsorContext & { by: Seat; played: string }): void;
    };
    icons?: {
        scope: "any" | "own";
        tags: readonly Tag[];
        chip(icons: readonly Tag[]): TriggerChip;
        /** 有些要牌上还有标记才做（霍加狓马厩） */
        active?(state: GameState, owner: Seat, card: string, icons: readonly Tag[], placed: boolean): boolean;
        on(ctx: SponsorContext & { by: Seat; icons: readonly Tag[] }): void;
    };
}

/** "先后"那一排里一张赞助商牌的触发怎么显示：拿多少东西，或者一个能力的名字（关键词） */
export interface TriggerChip {
    gain?: "appeal" | "conservation" | "reputation" | "xTokens" | "money";
    amount?: number;
    text?: string;
}

/** 赞助商牌的 "why"：日志里写"赞助商 236" */
export const sponsorWhy = (card: string) => `赞助商 ${card}`;

// 变体赞助商卡"行动之外那一样"里要挑牌的几种（12-18 23:27 你说的：所有这类都改成简洁的交互）：
// 面板上每种只有一个按钮（赞换赞、弃牌拿 4 元……），点了先在手牌里点要弃的那张，赞换赞再在展示区点要拿的那张。
// 选项还是引擎给的字符串（sell:牌、cheap:牌、swap:牌:格、fund:牌），这里只管怎么一步步挑出来。
import { CHEAP_SPONSOR_LEVEL, SELL_SPONSOR_MONEY, sponsorById } from "@ark/engine";

import type { CardPick } from "./picks";

/** 要挑牌的几种 */
export const CARD_KINDS = ["swap", "sell", "cheap", "fund"] as const;
export type CardKind = (typeof CARD_KINDS)[number];

export const KIND_LABEL: Record<CardKind, string> = {
    swap: "赞换赞",
    sell: `弃牌拿 ${SELL_SPONSOR_MONEY} 元`,
    cheap: `弃牌强度 +${CHEAP_SPONSOR_LEVEL}`,
    fund: "弃牌钱赞",
};

const kindOf = (o: string) => o.split(":")[0];
export const isCardKind = (o: string): o is CardKind => (CARD_KINDS as readonly string[]).includes(kindOf(o));

/** 不用挑牌的选项照原样一个个列；要挑牌的每种一个按钮 */
export function splitOptions(options: string[]): { plain: string[]; kinds: CardKind[] } {
    const plain = options.filter((o) => !isCardKind(o));
    const kinds = CARD_KINDS.filter((k) => options.some((o) => kindOf(o) === k));
    return { plain, kinds };
}

/** 挑到哪一步了，提示一句 */
export function pickPrompt(options: string[], pick: string[]): string {
    const [kind, card] = pick;
    if (kind === "swap" && card !== undefined) return "选展示区里要拿的赞助商";
    const cards = options.filter((o) => kindOf(o) === kind).map((o) => o.split(":")[1]);
    return cards.every((c) => sponsorById(c) !== undefined) ? "选一张赞助商手牌弃掉" : "选一张手牌弃掉";
}

/**
 * 手牌、展示区哪些能点。pick：[种类] 或者 [赞换赞, 弃的牌]。
 * 挑完了调 done(选项)；赞换赞挑了手牌以后调 next([赞换赞, 牌]) 接着挑展示区
 */
export function extraCardPicks(
    options: string[],
    pick: string[],
    done: (option: string) => void,
    next: (pick: string[]) => void,
): { hand: (card: string) => CardPick | null; display: (slot: number) => CardPick | null } {
    const [kind, chosen] = pick;
    if (kind === "swap" && chosen !== undefined) {
        return {
            hand: (card) => (card === chosen ? { ready: true, on: true, badge: "换一张", onClick: () => next(["swap"]) } : null),
            display: (slot) => (options.includes(`swap:${chosen}:${slot}`) ? { ready: true, badge: "拿这张", onClick: () => done(`swap:${chosen}:${slot}`) } : null),
        };
    }
    return {
        hand: (card) => {
            if (!options.some((o) => kindOf(o) === kind && o.split(":")[1] === card)) return null;
            return { ready: true, badge: "弃这张", onClick: () => (kind === "swap" ? next(["swap", card]) : done(`${kind}:${card}`)) };
        },
        display: () => null,
    };
}

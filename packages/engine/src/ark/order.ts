// 打一只动物、一张赞助商、支持一个保护项目时，几样收入和效果按什么顺序结算（12-17 22:46：自己挑）。
// 指令里带 order（一串项目名）；没写的按默认顺序排在后面。项目名：
//   动物："appeal"、"conservation"、"reputation"、"ability:0"（牌上第几个能力）
//   赞助商："appeal"、"conservation"、"reputation"
//   保护项目："bonus:0"、"bonus:1"（那一档的第几个奖励）、"token"（地图左边那个标记的奖励）
import type { RuleError } from "./types.js";

/** order 写得对不对：不重复、都是这一次有的项目 */
export function checkOrder(order: readonly string[] | undefined, items: readonly string[]): RuleError | null {
    if (order === undefined) return null;
    if (!Array.isArray(order) || new Set(order).size !== order.length) return "wrong-choice";
    return order.every((o) => items.includes(o)) ? null : "wrong-choice";
}

/** 按 order 排好的全部项目：写了的在前，没写的按默认顺序在后 */
export function inOrder(order: readonly string[] | undefined, items: readonly string[]): string[] {
    const first = (order ?? []).filter((o) => items.includes(o));
    return [...first, ...items.filter((i) => !first.includes(i))];
}

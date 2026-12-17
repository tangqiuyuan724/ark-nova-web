// 同时有好几个待决定时先做哪个（12-17 21:49）：底部悬浮框里一排按钮，一个决定一个，点了就去做那个。
//  - 没点过（或点的那个做完了）就做排在最前面的
//  - 桌面上只亮"正在做的那个"：地图上放建筑、行动面板、展示区、协会板、保护点轨都跟着它走
//  - 每个决定的界面都是按现在的局面算的，先做的那个改了局面（多了饲养区、多了钱……），后做的跟着变
// 引擎让同一个人的几个决定自己挑先后，只有几种要等（decisionWait：弃终局计分卡、动物能力、协会任务带出来的）。
import { abilityLabel, BUILDINGS, decisionWait, type Decision, type DecisionWait, type GameState, type Seat } from "@ark/engine";
import { create } from "zustand";

import { buildingLabel, cardName } from "../labels";

export const useFocus = create<{ id: string | null }>(() => ({ id: null }));
export const setFocus = (id: string | null) => useFocus.setState({ id });

/** seat 现在要做的决定 */
export function myDecisions(state: GameState, seat: Seat | null): Decision[] {
    if (seat === null) return [];
    return state.pending.filter((d) => d.seat === seat);
}

/**
 * 这个决定现在还不能做（引擎说的，decisionWait）：
 * 大家要弃终局计分卡时只能弃；"再打一只动物"要等动物能力做完；协会接着做要等这次任务带出来的决定
 */
export const decisionBlocked = (state: GameState, d: Decision): boolean => decisionWait(state, d) !== null;

/** 按钮灰着时，鼠标停上去看为什么 */
export const WAIT_TEXT: Record<DecisionWait, string> = {
    finalDiscard: "先弃一张终局计分卡",
    ability: "动物能力做完才能打",
    associationEffects: "这次任务带来的先做完",
};
export const blockedWhy = (state: GameState, d: Decision): string | undefined => {
    const w = decisionWait(state, d);
    return w === null ? undefined : WAIT_TEXT[w];
};

/** 正在做的那个：点过的还在就是它，不然是排在最前面、现在能做的 */
export function focusedDecision(state: GameState, seat: Seat | null, id: string | null): Decision | null {
    const mine = myDecisions(state, seat);
    const picked = id === null ? undefined : mine.find((d) => d.id === id && !decisionBlocked(state, d));
    return picked ?? mine.find((d) => !decisionBlocked(state, d)) ?? null;
}

export function useFocused(state: GameState, seat: Seat | null): Decision | null {
    const id = useFocus((s) => s.id);
    return focusedDecision(state, seat, id);
}

/** 按钮上的字：短 */
export function decisionShort(d: Decision): string {
    if ("keyword" in d && typeof d.keyword === "string") return abilityLabel(d.keyword, (d as { value?: number | string }).value);
    switch (d.kind) {
        case "takeFromDisplay":
            return "拿 1 张";
        case "drawCards":
            return `抽 ${d.remaining} 张`;
        case "discardCards":
            return `弃 ${d.count} 张`;
        case "playAnimal":
            return "打动物";
        case "upgradeAction":
            return "升级行动卡";
        case "freeEnclosure":
            return buildingLabel(`enclosure${d.size}` as keyof typeof BUILDINGS);
        case "playSponsor":
            return "打赞助商";
        case "moreAssociation":
            return "接着协会";
        case "conservation2":
            return "升级或唤醒工人";
        case "conservationTile":
            return "保护点奖励";
        case "placeMultiplier":
            return "放倍数标记";
        case "takeUniversity":
            return "拿大学";
        case "takePartnerZoo":
            return "拿伙伴动物园";
        case "sponsorForMoney":
            return "付钱打赞助商";
        case "discardFinalScoring":
            return "弃终局计分卡";
        case "manual":
            return `「${cardName(d.card)}」`;
        case "keepCards":
            return "留 4 张";
        case "finalScore":
            return "终局计分";
        case "moveIn":
            return `搬进${buildingLabel(d.building)}`;
        default:
            return d.kind;
    }
}

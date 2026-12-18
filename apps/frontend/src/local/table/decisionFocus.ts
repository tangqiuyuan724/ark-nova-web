// 同时有好几个待决定时先做哪个（12-17 21:49）：底部悬浮框里一排按钮，一个决定一个，点了就去做那个。
//  - 没点过（或点的那个做完了）就做排在最前面的
//  - 桌面上只亮"正在做的那个"：地图上放建筑、行动面板、展示区、协会板、保护点轨都跟着它走
//  - 每个决定的界面都是按现在的局面算的，先做的那个改了局面（多了饲养区、多了钱……），后做的跟着变
// 引擎让同一个人的几个决定自己挑先后，只有几种要等（decisionWait：弃终局计分卡、动物能力、协会任务带出来的）。
import { abilityLabel, BUILDINGS, decisionWait, type Decision, type DecisionWait, type GameState, type Seat } from "@ark/engine";
import { create } from "zustand";

import { ACTION_LABEL, buildingLabel, cardName } from "../labels";

/**
 * id：点过的那个；seen：上一回桌面上正在做的那个；seenPending：那时候还排着的别的决定；
 * base：一个决定带出了新决定（12-17 22:32）时，那之前就排着的那些——带出来的（不在 base 里的）都做完以前，
 * 只能做带出来的，按钮那一排别的点不了（12-17 22:52）
 */
export interface FocusState {
    id: string | null;
    seen: string | null;
    seenPending: string[];
    base: string[] | null;
}
export const useFocus = create<FocusState>(() => ({ id: null, seen: null, seenPending: [], base: null }));
export const setFocus = (id: string | null) => useFocus.setState({ id });
/** 桌面上正在做的是这个（ZooTable 每次记下）；带出来的都做完了就解锁 */
export function markSeen(state: GameState, seat: Seat, id: string | null) {
    const f = useFocus.getState();
    const mine = myDecisions(state, seat);
    const lock = lockedOf(mine, f);
    const base = lock === null ? null : (f.base ?? f.seenPending);
    const seenPending = mine.filter((d) => d.id !== id).map((d) => d.id);
    if (f.seen !== id || f.base !== base || f.seenPending.join() !== seenPending.join()) useFocus.setState({ seen: id, seenPending, base });
}

/** 带出来的、还没做完的那几个；没有是 null（不锁） */
function lockedOf(mine: Decision[], f: FocusState): Decision[] | null {
    const base = f.base ?? (f.seen !== null && !mine.some((d) => d.id === f.seen) ? f.seenPending : null);
    if (base === null) return null;
    const fresh = mine.filter((d) => !base.includes(d.id));
    return fresh.length > 0 ? fresh : null;
}

/** 决定的编号是 d 加顺序号：越大越新 */
const seq = (id: string) => Number(id.slice(1)) || 0;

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
    actionNotDone: "这次行动带来的先做完",
    broughtOut: "刚结算的那一样带来的先做完",
};
export const blockedWhy = (state: GameState, d: Decision): string | undefined => {
    const w = decisionWait(state, d);
    return w === null ? undefined : WAIT_TEXT[w];
};

/**
 * 正在做的那个：
 *  1. 刚做完的那个带出来了新决定（保护点奖励拿了伙伴动物园、3 格饲养区……）：只能做带出来的，
 *     点过的是其中一个就是它，不然是其中最新的（12-17 22:32、22:52）；
 *  2. 点过的还在就是它；
 *  3. 不然是排在最前面、现在能做的
 */
export function focusedDecision(state: GameState, seat: Seat | null, f: Partial<FocusState> = {}): Decision | null {
    const full: FocusState = { id: null, seen: null, seenPending: [], base: null, ...f };
    const mine = myDecisions(state, seat);
    const ok = (d: Decision) => !decisionBlocked(state, d);
    const lock = lockedOf(mine, full)?.filter(ok) ?? [];
    if (lock.length > 0) return lock.find((d) => d.id === full.id) ?? lock.reduce((a, b) => (seq(b.id) > seq(a.id) ? b : a));
    const picked = full.id === null ? undefined : mine.find((d) => d.id === full.id && ok(d));
    return picked ?? mine.find(ok) ?? null;
}

export function useFocused(state: GameState, seat: Seat | null): Decision | null {
    const f = useFocus();
    return focusedDecision(state, seat, f);
}

/** 现在锁着时，这个决定点不了（不是带出来的那几个之一） */
export function useLockedOut(state: GameState, seat: Seat | null): (d: Decision) => boolean {
    const f = useFocus();
    const lock = lockedOf(myDecisions(state, seat), f);
    return (d) => lock !== null && !lock.some((x) => x.id === d.id);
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
        case "incomeEffects":
            return "休息收入";
        case "sponsorEffects":
        case "projectEffects":
            return `「${cardName(d.card)}」`;
        case "laterReputation":
            return `${d.why}的声望 +${d.amount}`;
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
        case "chooseMap":
            return "选地图";
        case "draftPick":
            return "挑变体行动卡";
        case "sponsorExtra":
            return "赞助商卡上的另一样";
        case "cardsChoice":
            return "刨挖完：抽牌还是精选";
        case "moveIn":
            return `搬进${buildingLabel(d.building)}`;
        case "archaeologist":
            return "考古学家";
        case "wazaSize":
            return "标小型还是大型";
        case "animalEffects":
            return `「${cardName(d.card)}」接着结算`;
        case "pilfer":
            return "被偷";
        case "extraAction":
            return d.from ? abilityLabel(d.from.keyword, d.from.value) : `再做一次${ACTION_LABEL[d.cards[0]]}`;
        default:
            return d.kind;
    }
}

// 同一个人的几个待决定，先后随便挑；只有这几种要等别的先做完（decisionWait）。
// 回合里排出来的决定分三层（M4-4）：
//   0 层：行动自己带出来的（再打一只动物、接着抽、动物能力要选的、协会接着做、保护点奖励……）
//   1 层：倍数标记"再做一次"：0 层都做完才做（这一次行动的事都做完了才做下一次）
//   2 层："当前行动做完以后"的（机灵、推动挪行动卡；催眠，M4-5）：0、1 层都做完才做
//   3 层：行动、果断、地图的「↻」再做一个行动：前面几层都做完、这次行动给别人排的（被偷的人选给什么）也做完才做（12-18 10:57）
// 0 层里还有两条：动物能力要选的做完才打下一只动物；协会任务带出来的做完才接着做协会
import { isAbilityDecision } from "./effects/abilities/types.js";
import type { ActionType, Decision, GameState, Seat } from "./types.js";

/** "当前行动做完以后"那一层（2 层） */
export const isFollowUp = (d: Decision): boolean =>
    d.kind === "moveActionCard" || d.kind === "hypnosis" || (d.kind === "extraAction" && d.remaining === undefined);
/** 0 / 1 / 2 / 3 层 */
const tierOf = (d: Decision): 0 | 1 | 2 | 3 => (d.kind === "extraAction" ? (d.remaining === undefined ? 3 : 1) : isFollowUp(d) ? 2 : 0);

/** seat 还有动物能力要选的决定没做（M4-2；"做完以后"那一层不算） */
export const abilityPending = (state: GameState, seat: Seat): boolean => state.pending.some((d) => d.seat === seat && isAbilityDecision(d) && !isFollowUp(d));

/** 这个决定为什么现在还不能答（要先答别的）；能答是 null */
export type DecisionWait = "finalDiscard" | "ability" | "associationEffects" | "actionNotDone";
export function decisionWait(state: GameState, d: Decision): DecisionWait | null {
    const others = state.pending.filter((x) => x.seat === d.seat && x.id !== d.id);
    // 终局计分：自己弃完终局计分卡才能填分（12-17 22:13 起别的决定不用等弃牌；大家都弃完才能结束回合，turn.ts）
    // 上一只动物的能力（狩猎留哪张、日光浴卖哪几张……）做完才打下一只（M4-2）
    if (d.kind === "playAnimal" && (abilityPending(state, d.seat) || others.some((x) => x.kind === "animalEffects"))) return "ability";
    // 上一样带出来的决定（排在它前面的）做完才点下一样（12-18 00:53）
    if (d.kind === "animalEffects" && state.pending.slice(0, state.pending.indexOf(d)).some((x) => x.seat === d.seat && tierOf(x) === 0)) return "ability";
    // 协会 II 接着做：这次任务带出来的决定（保护点奖励、地图左边标记的免费饲养区、拿大学……）都答完才能接着做（12-17 22:02）
    if (d.kind === "moreAssociation" && others.some((x) => tierOf(x) === 0)) return "associationEffects";
    // 倍数标记再做一次、"做完以后"的：这次行动带出来的都做完才做（M4-4）
    const tier = tierOf(d);
    if (tier > 0 && others.some((x) => tierOf(x) < tier)) return "actionNotDone";
    // 果断这些再做一个行动：被偷的人还没选给钱还是给牌，也算这次行动没做完（12-18 10:57）
    if (tier === 3 && state.pending.some((x) => x.kind === "pilfer" && x.thief === d.seat)) return "actionNotDone";
    return null;
}

/** 现在能拿来"再做一个行动"的那个决定：用 card（不写是哪张都行）做行动 */
export function extraActionFor(state: GameState, seat: Seat, card?: ActionType): Extract<Decision, { kind: "extraAction" }> | undefined {
    for (const d of state.pending) {
        if (d.seat !== seat || d.kind !== "extraAction") continue;
        if (card !== undefined && !d.cards.includes(card)) continue;
        if (decisionWait(state, d) === null) return d;
    }
    return undefined;
}

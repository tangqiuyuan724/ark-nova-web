// 同一个人的几个待决定，先后随便挑；只有这几种要等别的先做完（decisionWait）。
// 回合里排出来的决定分四层（M4-4；2026-12-22 调整：先结算完"做完以后"的决定，再问倍数标记是否再做一次）：
//   0 层：行动自己带出来的（再打一只动物、接着抽、动物能力要选的、协会接着做、保护点奖励……）
//   1 层："当前行动做完以后"的（机灵、推动挪行动卡；催眠，M4-5；变体动物狩猎/标记 after；赞助商额外效果）：0 层都做完才做
//   2 层：倍数标记"再做一次"：0、1 层都做完（且本次被偷的人已选完）才问要不要再做一次
//   3 层：行动、果断、地图的「↻」再做一个行动：前面几层都做完、这次行动给别人排的（被偷的人选给什么）也做完才做（12-18 10:57）
// 0 层里还有三条：动物能力要选的做完才打下一只动物；协会任务带出来的做完才接着做协会；
// 赞助商 II 再打一张要等刚打出那张带出来的都做完，连 1 层的挪卡也先做（12-18 11:15）
import { isAbilityDecision } from "./effects/abilities/types.js";
import type { ActionType, Decision, GameState, Seat } from "./types.js";

/** "当前行动做完以后"那一层（1 层） */
export const isFollowUp = (d: Decision): boolean =>
    d.kind === "moveActionCard" || d.kind === "hypnosis" || (d.kind === "extraAction" && d.remaining === undefined) || (d.kind === "marine" && d.after === true) || d.kind === "sponsorExtra";
/** 0 / 1 / 2 / 3 层 */
const tierOf = (d: Decision): 0 | 1 | 2 | 3 => (d.kind === "extraAction" ? (d.remaining === undefined ? 3 : 2) : isFollowUp(d) ? 1 : 0);

/** seat 还有动物能力要选的决定没做（M4-2；"做完以后"那一层不算） */
export const abilityPending = (state: GameState, seat: Seat): boolean => state.pending.some((d) => d.seat === seat && isAbilityDecision(d) && !isFollowUp(d));

/** 这个决定为什么现在还不能答（要先答别的）；能答是 null */
export type DecisionWait = "finalDiscard" | "ability" | "associationEffects" | "actionNotDone" | "broughtOut";
export function decisionWait(state: GameState, d: Decision): DecisionWait | null {
    const others = state.pending.filter((x) => x.seat === d.seat && x.id !== d.id);
    // 有人到了保护点 10：马上弃终局计分卡，弃完才接着做别的决定（12-18 13:17，改回 12-17 22:13 之前那样）
    if (d.kind !== "discardFinalScoring" && others.some((x) => x.kind === "discardFinalScoring")) return "finalDiscard";
    // 刨挖牌（变体卡牌 2，M7-5-2）：先刨挖完才抽
    if ((d.kind === "drawCards" || d.kind === "cardsChoice") && others.some((x) => x.kind === "digging" && x.card.startsWith("V:"))) return "actionNotDone";
    // 终局计分：自己弃完终局计分卡才能填分；大家都弃完才能结束回合（turn.ts）
    // 上一只动物的能力（狩猎留哪张、日光浴卖哪几张……）做完才打下一只（M4-2）
    if (d.kind === "playAnimal" && (abilityPending(state, d.seat) || others.some((x) => x.kind === "animalEffects"))) return "ability";
    // 别的带出来的（动物 II 强度 5 先 +1 声望碰到声望轨的奖励"抽 1 张"、上一只的保护点奖励……）也先做完才打（12-18 11:18）
    if (d.kind === "playAnimal" && others.some((x) => tierOf(x) === 0 && x.kind !== "discardFinalScoring")) return "actionNotDone";
    // 上一样带出来的决定（排在它前面的）做完才点下一样（12-18 00:53）；赞助商、休息收入的那一排也是（12-18 13:23）
    if (d.kind === "animalEffects" && state.pending.slice(0, state.pending.indexOf(d)).some((x) => x.seat === d.seat && tierOf(x) === 0)) return "ability";
    if ((d.kind === "sponsorEffects" || d.kind === "incomeEffects" || d.kind === "projectEffects") && state.pending.slice(0, state.pending.indexOf(d)).some((x) => x.seat === d.seat && tierOf(x) === 0)) return "broughtOut";
    // 协会 II 接着做：这次任务带出来的决定（保护点奖励、地图左边标记的免费饲养区、拿大学……）都答完才能接着做（12-17 22:02）
    if (d.kind === "moreAssociation" && others.some((x) => tierOf(x) === 0)) return "associationEffects";
    // 赞助商 II 再打一张：刚打出那张带出来的效果都做完（包括机灵这种"做完以后"的挪卡）才决定接着打还是结束（12-18 11:15）
    // （变体赞助商"行动之外"那一样不算：它本来就能在打完以后做，M7-5-3）
    if (d.kind === "playSponsor" && others.some((x) => (tierOf(x) === 0 || tierOf(x) === 1) && x.kind !== "discardFinalScoring" && x.kind !== "sponsorExtra")) return "actionNotDone";
    // 倍数标记再做一次、"做完以后"的：这次行动带出来的都做完才做（M4-4）
    const tier = tierOf(d);
    // 还在打赞助商时，挪卡这些（1 层）只等别的 0 层，不等"再打一张"和倍数的再做一次（不然三个互相等）
    if (tier === 1 && others.some((x) => x.kind === "playSponsor")) {
        if (others.some((x) => tierOf(x) === 0 && x.kind !== "playSponsor")) return "actionNotDone";
    } else if (tier > 0 && others.some((x) => tierOf(x) < tier)) return "actionNotDone";
    // 倍数标记再做一次、果断这些再做一个行动：被偷的人还没选给钱还是给牌，也算这次行动没做完（12-18 10:57）
    if ((tier === 2 || tier === 3) && state.pending.some((x) => x.kind === "pilfer" && x.thief === d.seat)) return "actionNotDone";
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

// 提示条上那一句：现在是什么阶段、谁要做什么。
import { abilityLabel, isAbilityDecision, seatsToAct, type Decision, type GameState, type Seat } from "@ark/engine";

import type { Names } from "./describe";
import { DECISION_LABEL, PHASE_LABEL } from "./labels";

export interface Prompt {
    /** 大字：谁 */
    who: Seat | null;
    /** 大字后面：要做什么 */
    text: string;
    /** 小字：补充 */
    detail?: string;
}

const list = (seats: readonly Seat[], names: Names) => seats.map((s) => names[s] ?? `座位 ${s + 1}`).join("、");

/** 决定写成一句话；动物能力的写上是哪个能力（"狩猎 2：从几张里留几张"，M4-2） */
const decisionText = (d: Decision) =>
    isAbilityDecision(d) && d.kind === "chooseCards"
        ? `${abilityLabel(d.keyword, d.value)}：${DECISION_LABEL[d.kind]}`
        : isAbilityDecision(d) && d.kind === "marine"
          ? abilityLabel(d.keyword, d.value) // 海洋世界的能力（M7-2）直接写能力名
          : d.kind === "placeBuilding" && d.grow
            ? "扩大一个饲养区" // 澳洲会议（M7-3）
            : d.kind === "placeBuilding" && d.moveFrom !== undefined
              ? "挪建筑" // 改建（M7-3）
              : DECISION_LABEL[d.kind];

export function promptOf(state: GameState, actor: Seat | null, names: Names): Prompt {
    const acting = seatsToAct(state);
    const waiting = acting.length > 1 ? `还没做完的：${list(acting, names)}` : undefined;

    if (state.phase === "ended") {
        const winners = state.result!.winners;
        return { who: null, text: `游戏结束，${list(winners, names)}${winners.length > 1 ? "并列" : ""}第一` };
    }

    const mine = actor === null ? [] : state.pending.filter((d) => d.seat === actor);
    const decision = mine[0];

    if (state.phase === "setup") return { who: actor, text: decision?.kind === "chooseMap" ? "选地图" : decision?.kind === "draftPick" ? (decision.round === 3 ? "变体行动卡：留 2 张不同种的" : `变体行动卡第 ${decision.round} 轮：留 1 张`) : state.draft ? "等别人挑变体行动卡" : "从发的 8 张里留 4 张", detail: waiting };
    if (state.phase === "break") {
        return { who: actor, text: decision ? `休息：${DECISION_LABEL[decision.kind]}` : "休息", detail: waiting };
    }
    if (state.phase === "finalScoring") {
        return { who: actor, text: decision ? DECISION_LABEL[decision.kind] : PHASE_LABEL.finalScoring, detail: waiting };
    }

    // 行动阶段
    const last = state.endGame !== null ? "最后一回合" : undefined;
    // 轮到的人做完了，等别人弃终局计分卡（12-17 22:13）
    const discarding = [...new Set(state.pending.filter((d) => d.kind === "discardFinalScoring").map((d) => d.seat))];
    if (actor === null && state.acted && discarding.length > 0) return { who: null, text: `等${list(discarding, names)}弃终局计分卡`, detail: last };
    if (actor === null) return { who: state.turn, text: "的回合，等 TA 操作", detail: last };
    if (decision) {
        const more = mine.length > 1 ? `（还有 ${mine.length - 1} 个决定，先做哪个都行）` : "";
        return { who: actor, text: decisionText(decision) + more, detail: actor !== state.turn ? `不是 TA 的回合，但要先做这个决定` : last };
    }
    if (!state.acted) return { who: actor, text: "选一个主行动", detail: last };
    return { who: actor, text: "做完了，结束回合", detail: last };
}

// 动物能力排出来的决定在桌面上怎么点（M4-2、M4-3）：
//  - 从几张里留几张（狩猎、食腐、洞察力、抵抗）：翻开、抽出来的牌放在底部悬浮框（换掉手牌那一排），点牌选上，"留下"
//  - 日光浴、育儿袋：点手牌选上（最多 X 张），面板上"卖"/"压"，或者"不卖"/"不压"
//  - 刨挖：点展示区一张弃掉，或者点一张手牌换一张新的；面板上"不挖了"
//  - 捕捉：点展示区任意一张拿走；捕捉 2 第二次之前面板上可以"先补展示区"
//  - 执着：没翻开的基础保护项目摆在小窗里，点一张就拿，或者"不拿"（BaseProjectWindow）
//  - 姿态、炫耀（M4-3）：放建筑的小窗（PlaceWindow 的 ability），点地图就放，或者"不放了"
//  - 偷窃、催眠并列挑人（M4-5）：面板上每人一个按钮；催眠：面板上点对象的一张行动卡照常做那个行动，或者"不做了"
// 都拿整条指令问 validateMove，界面不重复写规则。
import { keepable, validateMove, type AbilityDecision, type DecisionChoice, type GameState, type Move } from "@ark/engine";

import { useAct, type ActMode } from "./actMode";

export type AbilityAct = Extract<ActMode, { kind: "ability" }>;

/** 这个模式对着的那个决定（已经答掉了是 undefined） */
export function abilityDecision(state: GameState, m: AbilityAct): AbilityDecision | undefined {
    const d = state.pending.find((x) => x.id === m.decision);
    return d && "keyword" in d ? (d as AbilityDecision) : undefined;
}

export const abilityMove = (m: AbilityAct, choice: DecisionChoice): Move => ({ t: "decide", id: m.decision, choice });

/** 能点着选的上限：留几张 / 最多卖、压几张 */
export function pickLimit(d: AbilityDecision): number {
    if (d.kind === "chooseCards") return d.keep;
    if (d.kind === "sellCards" || d.kind === "tuckCards") return d.max;
    return 0;
}

/** 点一张牌：选上 / 取消（满了就不加） */
export function togglePick(card: string, limit: number) {
    const m = useAct.getState().mode;
    if (m?.kind !== "ability") return;
    if (m.picked.includes(card)) useAct.setState({ mode: { ...m, picked: m.picked.filter((c) => c !== card) } });
    else if (m.picked.length < limit) useAct.setState({ mode: { ...m, picked: [...m.picked, card] } });
}

/** 选好的这几张交上去的指令（留下 / 卖 / 压） */
export function pickedMove(m: AbilityAct, d: AbilityDecision): Move | null {
    if (d.kind === "chooseCards") return abilityMove(m, { kind: "chooseCards", cards: m.picked });
    if (d.kind === "sellCards") return abilityMove(m, { kind: "sellCards", cards: m.picked });
    if (d.kind === "tuckCards") return abilityMove(m, { kind: "tuckCards", cards: m.picked });
    return null;
}

/** 从几张里留几张：这张能不能留（狩猎只能留动物） */
export const canKeep = (d: Extract<AbilityDecision, { kind: "chooseCards" }>, card: string) => keepable(d).includes(card);

/** "不卖""不压""不挖了""不拿"：放弃这个能力的那条指令；不能放弃的（留牌、捕捉）是 null */
export function skipMove(state: GameState, m: AbilityAct, d: AbilityDecision): Move | null {
    let move: Move | null = null;
    if (d.kind === "sellCards") move = abilityMove(m, { kind: "sellCards", cards: [] });
    if (d.kind === "tuckCards") move = abilityMove(m, { kind: "tuckCards", cards: [] });
    if (d.kind === "digging") move = abilityMove(m, { kind: "digging" });
    if (d.kind === "takeBaseProject") move = abilityMove(m, { kind: "takeBaseProject", project: null });
    if (d.kind === "placeBuilding") move = abilityMove(m, { kind: "placeBuilding" });
    if (d.kind === "moveActionCard") move = abilityMove(m, { kind: "moveActionCard", card: null });
    if (d.kind === "hypnosis") move = abilityMove(m, { kind: "hypnosis" });
    // 捕捉：展示区一张牌都没有时才能不拿
    if (d.kind === "snapCard") move = abilityMove(m, { kind: "snapCard" });
    // 海洋世界（M7-2）：不做了 / 到此为止（滑翔"拿什么"那一步不行，validateMove 会挡）
    if (d.kind === "marine") move = abilityMove(m, { kind: "marine", option: null });
    return move && validateMove(state, m.seat, move) === null ? move : null;
}

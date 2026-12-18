// 剩下的决定和手动结算工具箱（M2-5）：拼指令、哪些东西能点。
// 都拿整条指令问 validateMove，界面不重复写规则。
import {
    sponsorPlayOptions,
    UNIQUE_BUILDING_OF,
    validateMove,
    moveInBuilding,
    moveInPendingChoice,
    type ActionType,
    type GameState,
    type ManualOp,
    type Move,
    type Seat,
} from "@ark/engine";

import { setAct, useAct, type ActMode } from "./actMode";

export type DecideAct = Extract<ActMode, { kind: "decide" }>;
export type ToolAct = Extract<ActMode, { kind: "toolkit" }>;

const decide = (id: string, choice: Extract<Move, { t: "decide" }>["choice"]): Move => ({ t: "decide", id, choice });
export const manual = (op: ManualOp): Move => ({ t: "manual", op });

/** 点地图下面一张行动卡是什么指令（升级、放倍数标记、保护点 2 格升级、工具箱升级）；这个模式点卡没用时 null */
export function cardMoveFor(m: ActMode | null, card: ActionType): Move | null {
    if (m === null) return null;
    if (m.kind === "toolkit") return m.sub === "upgrade" ? manual({ op: "upgrade", card }) : null;
    // 机灵、推动：点一张卡挪到 1 号位（推动挪到 5 号位在面板上点，M4-4）
    if (m.kind === "ability" && m.dkind === "moveActionCard") return decide(m.decision, { kind: "moveActionCard", card, to: 1 });
    if (m.kind !== "decide") return null;
    if (m.dkind === "upgradeAction") return decide(m.decision, { kind: "upgradeAction", card });
    if (m.dkind === "conservation2") return decide(m.decision, { kind: "conservation2", upgrade: card });
    if (m.dkind === "placeMultiplier") return decide(m.decision, { kind: "placeMultiplier", card });
    return null;
}

/** 点卡的提示（地图下面那一行） */
export function cardHint(m: ActMode | null): string | null {
    if (m?.kind === "toolkit" && m.sub === "upgrade") return "点一张还没升级的行动卡，翻到 II 面。";
    if (m?.kind !== "decide") return null;
    if (m.dkind === "upgradeAction" || m.dkind === "conservation2") return "点一张还没升级的行动卡，翻到 II 面。";
    if (m.dkind === "placeMultiplier") return "点一张行动卡，把倍数标记放上去。";
    return null;
}

export const keepMove = (m: DecideAct): Move => ({ t: "keepCards", keep: m.picked });
export const workerMove = (m: DecideAct): Move => decide(m.decision, { kind: "conservation2" });
export const finalDiscardMove = (m: DecideAct, card: string): Move => decide(m.decision, { kind: "discardFinalScoring", card });
export const sponsorForMoneySkip = (m: DecideAct): Move => decide(m.decision, { kind: "sponsorForMoney", play: null });
export const manualDone = (id: string): Move => decide(id, { kind: "manualDone" });

/** 付钱打赞助商：手牌里能打的（带独特建筑的，只要有一个能放的位置就算） */
export function sponsorForMoneyChoices(state: GameState, m: DecideAct): { card: string; building: boolean }[] {
    const seen = new Set<string>();
    const out: { card: string; building: boolean }[] = [];
    for (const play of sponsorPlayOptions(state, m.seat, Number.MAX_SAFE_INTEGER)) {
        if (play.from !== "hand" || seen.has(play.card)) continue;
        if (validateMove(state, m.seat, decide(m.decision, { kind: "sponsorForMoney", play })) !== null) continue;
        seen.add(play.card);
        out.push({ card: play.card, building: UNIQUE_BUILDING_OF[play.card] !== undefined });
    }
    return out;
}

/** 工具箱里加减的五样 */
export const TOOL_NUMBERS = [
    { op: "money", label: "钱", icon: "money", steps: [-5, -1, 1, 5] },
    { op: "appeal", label: "吸引力", icon: "appeal", steps: [-1, 1] },
    { op: "conservation", label: "保护点", icon: "conservation", steps: [-1, 1] },
    { op: "reputation", label: "声望", icon: "reputation", steps: [-1, 1] },
    { op: "xTokens", label: "X 标记", icon: "xtoken", steps: [-1, 1] },
] as const;

export const valueOf = (state: GameState, seat: Seat, op: (typeof TOOL_NUMBERS)[number]["op"]) => state.players[seat][op];

// ---------- 搬动物进刚造好的爬行馆、鸟禽馆（M4-3-1）：点右边动物那一列里能搬的，选上、取消，"搬进去" ----------

/** 搬的每只从哪个饲养区搬（挑过的才写，12-18 10:50） */
export function moveInMove(m: DecideAct, cards: string[]): Move {
    const from = cards.map((c) => m.from?.[c] ?? null);
    return decide(m.decision, { kind: "moveIn", cards, ...(from.some((x) => x !== null) ? { from } : {}) });
}

/** 下一只要挑从哪搬的（能翻的饲养区不止一个）：哪只、地图上亮哪几个；都挑好了是 null */
export function moveInPending(state: GameState, m: DecideAct): { card: string; hexes: string[] } | null {
    const d = state.pending.find((x) => x.id === m.decision);
    if (d?.kind !== "moveIn") return null;
    const b = moveInBuilding(state, m.seat, d);
    if (b === undefined) return null;
    return moveInPendingChoice(state, m.seat, b, m.picked, m.picked.map((c) => m.from?.[c] ?? null));
}

/** 地图上点了一个亮着的饲养区：记成这只从这里搬 */
export function setMoveFrom(card: string, hex: string) {
    const m = useAct.getState().mode;
    if (m?.kind !== "decide" || m.dkind !== "moveIn") return;
    setAct({ ...m, from: { ...m.from, [card]: hex } });
}

/** 这只能不能点：已经选上的能取消；没选上的，加上它一起还搬得进去才能选 */
export function moveInPick(state: GameState, m: DecideAct, card: string): "on" | "can" | null {
    if (m.picked.includes(card)) return "on";
    return validateMove(state, m.seat, moveInMove(m, [...m.picked, card])) === null ? "can" : null;
}

export function toggleMoveIn(state: GameState, card: string) {
    const m = useAct.getState().mode;
    if (m?.kind !== "decide" || m.dkind !== "moveIn") return;
    const pick = moveInPick(state, m, card);
    if (pick === "on") {
        // 拿掉一只：它后面那几只能挑的可能变了，挑过的清掉
        const at = m.picked.indexOf(card);
        const keep = Object.fromEntries(Object.entries(m.from ?? {}).filter(([c]) => m.picked.indexOf(c) < at));
        setAct({ ...m, picked: m.picked.filter((c) => c !== card), from: keep });
    } else if (pick === "can") setAct({ ...m, picked: [...m.picked, card] });
}

// 开局留牌放在底部悬浮框里点（M2-5）：发的 8 张换掉手牌那一排，点牌选上 / 取消，标题条上"留下这 4 张"。
// M4-2 起动物能力也用这一排：狩猎翻开的、洞察力 / 食腐抽出来的、抵抗抽出来的终局计分卡（点着选，"留下"）。
// （执着挑基础保护项目在单独的小窗里，BaseProjectWindow.tsx）
import { abilityLabel, validateMove, type GameState, type Seat } from "@ark/engine";
import type { ReactNode } from "react";

import { RULE_ERROR_TEXT } from "../labels";
import { send } from "../localGame";
import { togglePicked, useAct } from "./actMode";
import { keepMove } from "./decideMode";
import { abilityDecision, canKeep, pickedMove, togglePick, type AbilityAct } from "./abilityMode";
import type { CardPick } from "./picks";

export interface KeepDock {
    title: string;
    ids: readonly string[];
    pick: (card: string) => CardPick | null;
    action: ReactNode;
    /** 左边切换那里写什么（默认"发牌"） */
    tab?: string;
    /** 这排是终局计分卡（抵抗） */
    kind?: "zoo" | "endgame";
}

export function useKeepDock(state: GameState, seat: Seat, actor: Seat | null): KeepDock | null {
    const m = useAct((s) => s.mode);
    if (actor === null || seat !== actor || m === null || m.seat !== actor) return null;
    if (m.kind === "ability") return abilityDock(state, m);
    if (m.kind !== "decide" || m.dkind !== "keepCards") return null;
    const d = state.pending.find((x) => x.id === m.decision);
    if (d?.kind !== "keepCards") return null;
    const move = keepMove(m);
    const err = m.picked.length === d.keep ? validateMove(state, actor, move) : null;
    return {
        title: `开局留 ${d.keep} 张：${m.picked.length} / ${d.keep}`,
        ids: d.options,
        pick: (card) => {
            const on = m.picked.includes(card);
            return { ready: on || m.picked.length < d.keep, on, badge: on ? "留" : undefined, onClick: () => togglePicked(card, d.keep) };
        },
        action: (
            <button
                className="lp-btn lp-btn-main"
                disabled={m.picked.length !== d.keep || err !== null}
                title={err ? RULE_ERROR_TEXT[err] : undefined}
                onClick={() => send(actor, move)}
            >
                留下这 {d.keep} 张
            </button>
        ),
    };
}

/** 动物能力：从几张里留几张 */
function abilityDock(state: GameState, m: AbilityAct): KeepDock | null {
    const d = abilityDecision(state, m);
    if (d?.kind === "chooseCards") {
        const move = pickedMove(m, d)!;
        const full = m.picked.length === d.keep;
        const err = full ? validateMove(state, m.seat, move) : null;
        const src = d.finalScoring ? "抽到的终局计分卡" : d.shown ? "翻开的" : "抽到的";
        return {
            title: `${abilityLabel(d.keyword, d.value)}：留 ${m.picked.length} / ${d.keep}`,
            tab: d.shown ? "翻开" : "抽到",
            kind: d.finalScoring ? "endgame" : "zoo",
            ids: d.options,
            pick: (card) => {
                const on = m.picked.includes(card);
                if (!on && !canKeep(d, card)) return { ready: false, badge: "不是动物，留不了" };
                return { ready: on || !full, on, badge: on ? "留" : `留下这张（${src}）`, onClick: () => togglePick(card, d.keep) };
            },
            action: (
                <button className="lp-btn lp-btn-main" disabled={!full || err !== null} title={err ? RULE_ERROR_TEXT[err] : undefined} onClick={() => send(m.seat, move)}>
                    留下{d.keep === 1 ? "这张" : `这 ${d.keep} 张`}
                </button>
            ),
        };
    }
    return null;
}

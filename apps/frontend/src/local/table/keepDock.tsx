// 开局留牌放在底部悬浮框里点（M2-5）：发的 8 张换掉手牌那一排，点牌选上 / 取消，标题条上"留下这 4 张"。
import { validateMove, type GameState, type Seat } from "@ark/engine";
import type { ReactNode } from "react";

import { RULE_ERROR_TEXT } from "../labels";
import { send } from "../localGame";
import { togglePicked, useAct } from "./actMode";
import { keepMove } from "./decideMode";
import type { CardPick } from "./picks";

export interface KeepDock {
    title: string;
    ids: readonly string[];
    pick: (card: string) => CardPick | null;
    action: ReactNode;
}

export function useKeepDock(state: GameState, seat: Seat, actor: Seat | null): KeepDock | null {
    const m = useAct((s) => s.mode);
    if (actor === null || seat !== actor || m?.kind !== "decide" || m.dkind !== "keepCards" || m.seat !== actor) return null;
    const d = state.pending.find((x) => x.id === m.decision);
    if (d?.kind !== "keepCards") return null;
    const move = keepMove(m);
    const err = m.picked.length === d.keep ? validateMove(state, actor, move) : null;
    return {
        title: `开局：从发的 ${d.options.length} 张里留 ${d.keep} 张（选了 ${m.picked.length} / ${d.keep}）`,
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

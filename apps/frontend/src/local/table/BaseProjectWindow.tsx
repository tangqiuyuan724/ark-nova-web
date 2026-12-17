// 执着（M4-2，12-17 20:29 改成小窗）：没翻开的基础保护项目摆在一个能拖的小窗里，点一张就拿，或者"不拿"。
// 选完小窗自己关掉；不能直接关（这是要答的决定）。拿了哪张别人看不到（引擎里只有本人看得到）。
import { abilityLabel, validateMove, type GameState, type Seat } from "@ark/engine";

import { cardName } from "../labels";
import { send } from "../localGame";
import { abilityDecision, abilityMove, skipMove } from "./abilityMode";
import { useAct } from "./actMode";
import { FloatWindow } from "./FloatWindow";
import { CardRow } from "./Pieces";

const fallback = () => ({ x: Math.max(16, Math.round(window.innerWidth / 2 - 330)), y: 110 });

export function BaseProjectWindow({ state, actor }: { state: GameState; actor: Seat | null }) {
    const m = useAct((s) => s.mode);
    if (m === null || m.kind !== "ability" || m.dkind !== "takeBaseProject" || m.seat !== actor) return null;
    const d = abilityDecision(state, m);
    if (d?.kind !== "takeBaseProject") return null;
    const title = `「${cardName(d.card)}」：${abilityLabel(d.keyword)}`;
    const skip = skipMove(state, m, d);
    return (
        <FloatWindow storeKey="ark-base-project-pos" fallback={fallback} title={title} label={title} className="tw-projects">
            <CardRow
                ids={d.options}
                scale={0.3}
                pick={(card) => {
                    const move = abilityMove(m, { kind: "takeBaseProject", project: card });
                    return validateMove(state, m.seat, move) === null ? { ready: true, badge: "拿这张", onClick: () => void send(m.seat, move) } : null;
                }}
            />
            {skip && (
                <div className="zt-row">
                    <button className="lp-btn" onClick={() => send(m.seat, skip)}>
                        不拿
                    </button>
                </div>
            )}
        </FloatWindow>
    );
}

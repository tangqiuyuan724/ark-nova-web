// 打出一张牌以后几样效果的先后（12-17 22:46 / 23:40 / M5-2）。
//  - 动物：点了住的地方以后摆在动物面板里（actMode 的 staged）
//  - 赞助商（M5-2）：点了要打的牌（带独特建筑的放好建筑）以后，摆在这里；牌上的吸引力 / 保护点 / 声望、
//    自己的赞助商牌被它的图标触发的，玩家一个个点，点到只剩一样就打出去
// 一排按钮只展示效果，不标序号（12-17 23:37）
import { abilityLabel, animalById, inOrder, sponsorById, type Seat } from "@ark/engine";
import { create } from "zustand";

import { cardName } from "../labels";
import { useLocalGame } from "../localGame";
import { PlayItemText, visibleItems } from "./effectText";
import { Ico } from "./Icon";

export interface EffectStage {
    seat: Seat;
    card: string;
    items: string[];
    chosen: string[];
    /** 按点的先后发出去；发成了返回 true */
    send(order: string[]): boolean;
}

export const useEffectStage = create<{ stage: EffectStage | null }>(() => ({ stage: null }));
export const clearStage = () => useEffectStage.setState({ stage: null });

/** 只有一样就直接发出去；好几样先摆着等玩家点 */
export function stageOrSend(seat: Seat, card: string, items: string[], send: (order: string[]) => boolean): boolean {
    const state = useLocalGame.getState().state;
    if ((state ? visibleItems(state, seat, card, items) : items).length < 2) return send([]);
    useEffectStage.setState({ stage: { seat, card, items, chosen: [], send } });
    return true;
}

/** 点一样：排到下一个；只剩最后一样就发出去 */
export function chooseStaged(item: string): boolean {
    const st = useEffectStage.getState().stage;
    if (!st) return false;
    const chosen = [...st.chosen, item];
    const state = useLocalGame.getState().state;
    const shown = state ? visibleItems(state, st.seat, st.card, st.items) : st.items;
    if (shown.filter((i) => !chosen.includes(i)).length <= 1) {
        const ok = st.send(chosen);
        if (ok) clearStage();
        return ok;
    }
    useEffectStage.setState({ stage: { ...st, chosen } });
    return true;
}


/** 一样效果怎么显示：牌上的数值、动物能力、赞助商的触发（牌名 + 拿什么） */
export function EffectLabel({ item, card, seat }: { item: string; card: string; seat?: Seat }) {
    const a = animalById(card);
    const s = sponsorById(card);
    const num = (k: "appeal" | "conservationPoint" | "reputation") => a?.[k] ?? s?.[k] ?? 0;
    if (item === "appeal") return <Ico name="appeal" size={18} n={`+${num("appeal")}`} />;
    if (item === "conservation") return <Ico name="conservation" size={18} n={`+${num("conservationPoint")}`} />;
    if (item === "reputation") return <Ico name="reputation" size={18} n={`+${num("reputation")}`} />;
    // 赞助商的触发、赞助商打出时的效果、观测塔：写具体拿什么，括号里是哪张牌（12-18 12:17）
    if (item === "effect" || item === "tower" || item.startsWith("sponsor:")) return <PlayItemText item={item} card={card} seat={seat} />;
    const ab = a?.abilities?.[Number(item.split(":")[1])];
    return <>{ab ? abilityLabel(ab.keyword, ab.value) : item}</>;
}

/** 那一排按钮 */
export function EffectOrder({ items, order, card, onClick, seat }: { items: string[]; order: string[] | undefined; card: string; onClick: (item: string) => void; seat?: Seat }) {
    const state = useLocalGame((s) => s.state);
    const shown = state ? visibleItems(state, seat ?? state.turn ?? 0, card, items) : items;
    if (shown.length < 2) return null;
    const chosen = order ?? [];
    return (
        <div className="zt-options zt-order" aria-label="先后">
            {inOrder(order, shown).map((item) => (
                <button key={item} type="button" className={`zt-pick${chosen.includes(item) ? " on" : ""}`} aria-pressed={chosen.includes(item)} disabled={chosen.includes(item)} onClick={() => onClick(item)}>
                    <EffectLabel item={item} card={card} seat={seat} />
                </button>
            ))}
        </div>
    );
}

/** 赞助商摆着等点先后时的面板 */
export function StagedEffects({ stage }: { stage: EffectStage }) {
    return (
        <>
            <p className="zt-title">
                <Ico name="action-sponsors" size={24} />「{cardName(stage.card)}」
            </p>
            <EffectOrder items={stage.items} order={stage.chosen} card={stage.card} onClick={chooseStaged} seat={stage.seat} />
            <div className="zt-row">
                <button className="lp-btn" onClick={clearStage}>
                    换一张
                </button>
            </div>
        </>
    );
}

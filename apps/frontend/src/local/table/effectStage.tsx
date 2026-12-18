// 打出一张牌以后几样效果的先后（12-17 22:46 / 23:40 / M5-2）。
//  - 动物：点了住的地方以后摆在动物面板里（actMode 的 staged）
//  - 赞助商（M5-2）：点了要打的牌（带独特建筑的放好建筑）以后，摆在这里；牌上的吸引力 / 保护点 / 声望、
//    自己的赞助商牌被它的图标触发的，玩家一个个点，点到只剩一样就打出去
// 一排按钮只展示效果，不标序号（12-17 23:37）
import { abilityLabel, animalById, inOrder, sponsorById, type Seat } from "@ark/engine";
import type { ReactNode } from "react";
import { create } from "zustand";

import { cardName } from "../labels";
import { useLocalGame } from "../localGame";
import { PlayItemText, visibleItems } from "./effectText";
import { Ico, type IconName } from "./Icon";

export interface EffectStage {
    seat: Seat;
    card: string;
    items: string[];
    /** 发出去：first 是点的那一样，马上结算它，剩下的引擎排成"接着结算哪一样"（12-18 13:10）；不写是按默认顺序全结算 */
    send(first?: string): boolean;
    /** 保护项目（12-18 14:31）：标题图标、每一样怎么写、退回去的按钮上写什么；不写是赞助商的 */
    icon?: IconName;
    render?: (item: string) => ReactNode;
    back?: string;
}

export const useEffectStage = create<{ stage: EffectStage | null }>(() => ({ stage: null }));
export const clearStage = () => useEffectStage.setState({ stage: null });

/** 只有一样就直接发出去；好几样先摆着等玩家点 */
export function stageOrSend(seat: Seat, card: string, items: string[], send: (first?: string) => boolean, extra: Pick<EffectStage, "icon" | "render" | "back"> = {}): boolean {
    const state = useLocalGame.getState().state;
    if ((state ? visibleItems(state, seat, card, items) : items).length < 2) return send();
    useEffectStage.setState({ stage: { seat, card, items, send, ...extra } });
    return true;
}

/** 点一样：马上打出去、先结算这一样（12-18 13:10：不再记着先后最后一起结算） */
export function chooseStaged(item: string): boolean {
    const st = useEffectStage.getState().stage;
    if (!st) return false;
    const ok = st.send(item);
    if (ok) clearStage();
    return ok;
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
    // 珊瑚礁效果（海洋世界，M7-2）也这样写：拿什么（哪只的珊瑚礁效果）
    if (item === "effect" || item === "tower" || item.startsWith("sponsor:") || item.startsWith("reef:")) return <PlayItemText item={item} card={card} seat={seat} />;
    const ab = a?.abilities?.[Number(item.split(":")[1])];
    return <>{ab ? abilityLabel(ab.keyword, ab.value) : item}</>;
}

/** 那一排按钮 */
export function EffectOrder({
    items,
    order,
    card,
    onClick,
    seat,
    always,
    render,
}: {
    items: string[];
    order: string[] | undefined;
    card: string;
    onClick: (item: string) => void;
    seat?: Seat;
    /** 引擎排的"接着结算哪一样"的决定：只剩一样能点也要出按钮（拿不到东西的不列，剩下的总要点一下） */
    always?: boolean;
    /** 每一样怎么写（保护项目用）；不写是 EffectLabel */
    render?: (item: string) => ReactNode;
}) {
    const state = useLocalGame((s) => s.state);
    const shown = state ? visibleItems(state, seat ?? state.turn ?? 0, card, items) : items;
    if (shown.length < (always ? 1 : 2)) return null;
    const chosen = order ?? [];
    return (
        <div className="zt-options zt-order" aria-label="先后">
            {inOrder(order, shown).map((item) => (
                <button key={item} type="button" className={`zt-pick${chosen.includes(item) ? " on" : ""}`} aria-pressed={chosen.includes(item)} disabled={chosen.includes(item)} onClick={() => onClick(item)}>
                    {render ? render(item) : <EffectLabel item={item} card={card} seat={seat} />}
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
                <Ico name={stage.icon ?? "action-sponsors"} size={24} />「{cardName(stage.card)}」
            </p>
            <EffectOrder items={stage.items} order={undefined} card={stage.card} onClick={chooseStaged} seat={stage.seat} render={stage.render} />
            <div className="zt-row">
                <button className="lp-btn" onClick={clearStage}>
                    {stage.back ?? "换一张"}
                </button>
            </div>
        </>
    );
}

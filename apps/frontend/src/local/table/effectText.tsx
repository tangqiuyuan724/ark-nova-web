// 先后那一排、休息收入那一排的按钮上写具体效果，括号里写是哪张牌（12-18 12:17）。
// 拿多少用引擎在拷贝上试做一遍算出来（engine 的 preview.ts），和真结算一样
import { abilityLabel, isAbilityDecision, MIGRATION_CP, previewIncomeItem, previewPlayItem, projectById, RELEASE_PLAY_REPUTATION, zooMap, type Decision, type EffectPreview, type GameState, type Seat } from "@ark/engine";
import type { ReactNode } from "react";

import { useLocalGame } from "../localGame";
import { DECISION_LABEL, MAP_BONUS_LABEL, buildingLabel, cardName } from "../labels";
import { Ico, type IconName } from "./Icon";

const GAIN_ICON: Partial<Record<string, IconName>> = { appeal: "appeal", conservation: "conservation", reputation: "reputation", xToken: "xtoken", money: "money" };

/** 一个排出来的决定写成一句短话 */
function decisionText(d: Decision): string {
    if (d.kind === "placeBuilding" && d.grow) return "扩大一个饲养区";
    if (d.kind === "placeBuilding" && d.moveFrom !== undefined) return "挪建筑";
    if (d.kind === "placeBuilding") return `免费放${d.buildings.map(buildingLabel).join("或")}`;
    if (d.kind === "moveActionCard") return "挪一张行动卡到 1 号位";
    if (d.kind === "drawCards") return `抽 ${d.remaining} 张（牌库或声望范围）`;
    if (d.kind === "takeFromDisplay") return d.range >= 6 ? "从展示区任意拿 1 张" : "从声望范围内拿 1 张";
    if (isAbilityDecision(d)) return abilityLabel(d.keyword, d.value);
    return DECISION_LABEL[d.kind];
}

/** 拿到的东西（自己的画图标，别人的写"别人"）、排出来的决定、抽几张 */
export function PreviewText({ preview, seat }: { preview: EffectPreview; seat: Seat }) {
    const parts: ReactNode[] = [];
    const mine = preview.gains.filter((g) => g.seat === seat);
    const others = preview.gains.filter((g) => g.seat !== seat);
    for (const g of mine) {
        const icon = GAIN_ICON[g.what];
        parts.push(icon ? <Ico key={`g-${g.what}`} name={icon} size={18} n={`+${g.amount}`} /> : <span key={`g-${g.what}`}>{g.what === "worker" ? `唤醒 ${g.amount} 个工人` : `+${g.amount}`}</span>);
    }
    if (others.length > 0) {
        const money = others.filter((g) => g.what === "money");
        if (money.length > 0) parts.push(<span key="others">别人各 +{money[0].amount} 元</span>);
    }
    if (preview.draws > 0 && preview.decisions.length === 0) parts.push(<span key="draw">抽 {preview.draws} 张</span>);
    if (preview.displayTakes > 0) parts.push(<span key="display">从展示区任意拿 {preview.displayTakes} 张（前面的人拿完再轮到）</span>);
    preview.decisions.forEach((d, i) => parts.push(<span key={`d-${i}`}>{decisionText(d)}</span>));
    if (parts.length === 0) parts.push(<span key="none">这次什么也不拿</span>);
    return <span className="et-parts">{parts}</span>;
}

/**
 * 先后那一排里要列出来的几样：这次什么也拿不到的赞助商触发、打出时的效果不列（12-18 12:48），结算时引擎放在最后做掉。
 * 都拿不到东西的话照旧全列（不然没得点）
 */
export function visibleItems(state: GameState, seat: Seat, card: string, items: readonly string[]): string[] {
    const shown = items.filter((item) => {
        if (item !== "effect" && !item.startsWith("sponsor:")) return true;
        const p = previewPlayItem(state, seat, card, item);
        return p.gains.length > 0 || p.decisions.length > 0 || p.draws > 0 || p.displayTakes > 0;
    });
    return shown.length > 0 ? shown : [...items];
}

/** 打牌时先后那一排里，赞助商触发 / 赞助商打出时的效果 / 观测塔：具体拿什么（哪张牌） */
export function PlayItemText({ item, card, seat }: { item: string; card: string; seat?: Seat }) {
    const state = useLocalGame((s) => s.state);
    if (!state) return null;
    const who = seat ?? state.turn ?? 0;
    const source =
        item === "tower"
            ? "观测塔"
            : item === "effect"
              ? cardName(card)
              : item.startsWith("reef:")
                ? `${cardName(item.slice("reef:".length))}的珊瑚礁效果`
                : cardName(item.slice("sponsor:".length));
    return (
        <>
            <PreviewText preview={previewPlayItem(state, who, card, item)} seat={who} />
            <span className="et-src">（{source}）</span>
        </>
    );
}

/** 休息收入的一样：具体拿什么（从哪来） */
export function IncomeItemText({ state, seat, item }: { state: GameState; seat: Seat; item: string }) {
    let source: string;
    if (item === "money") source = "收入";
    else if (item.startsWith("left:")) source = `地图左边：${MAP_BONUS_LABEL[zooMap(state.players[seat].map).leftSide[Number(item.slice("left:".length))].bonus]}`;
    else source = cardName(item.slice("sponsor:".length));
    return (
        <>
            <PreviewText preview={previewIncomeItem(state, seat, item)} seat={seat} />
            <span className="et-src">（{source}）</span>
        </>
    );
}

/** 支持保护项目时那一排的一样（12-18 14:31）：那一档的奖励、地图左边标记的奖励、打出放归野外项目的声望、迁徙记录的保护点 */
export function ProjectItemText({ state, seat, card, slot, token, item }: { state: GameState; seat: Seat; card: string; slot: number; token: number; item: string }) {
    if (item === "token") return <span className="et-parts">{MAP_BONUS_LABEL[zooMap(state.players[seat].map).leftSide[token].bonus]}<span className="et-src">（地图左边）</span></span>;
    if (item === "play")
        return (
            <>
                <Ico name="reputation" size={18} n={`+${RELEASE_PLAY_REPUTATION}`} />
                <span className="et-src">（打出放归野外项目）</span>
            </>
        );
    if (item === "migration")
        return (
            <>
                <Ico name="conservation" size={18} n={`+${MIGRATION_CP}`} />
                <span className="et-src">（{cardName("224")}）</span>
            </>
        );
    const b = projectById(card)?.slots[slot]?.bonuses[Number(item.slice("bonus:".length))];
    if (!b) return <>{item}</>;
    return <Ico name={b.bonusType === "Conservation Point" ? "conservation" : "reputation"} size={18} n={`+${b.bonusValue}`} />;
}

/** 摆着等点先后时每一样怎么写（assocMode 是 .ts，在这里造好给它） */
export const projectItemRender = (state: GameState, seat: Seat, card: string, slot: number, token: number) => (item: string) => <ProjectItemText state={state} seat={seat} card={card} slot={slot} token={token} item={item} />;

// WAZA 三张（M5-3）里要"做"的部分：
//  227 特别任务：打出时标小型或大型（排"标哪种"的决定）；标了以后从牌库顶一张张翻，第一张那种动物进手牌，翻过的进弃牌堆（12-18 13:23）。
//      之后打标的那种动物 +2 / +4 吸引力（放进打动物的先后那一排），另一种不能打（rules.ts 的 wazaAllows）
//  228 小动物计划：一次动物行动只打了小型动物，行动做完时问一次"从手牌再打 1 只小型动物"，打了再从展示区拿 1 张小型动物
//  263 大型动物计划：打出时可以免费放 1 个 5 格饲养区；打大型动物少 1 个条件（rules.ts 的 conditionSkips）
import { animalById } from "../../content/index.js";
import type { GameEvent, GameState, Seat } from "../../types.js";
import { gainAppeal } from "../../resources.js";
import { revealUntil } from "../../mapAbilities.js";
import { canPlaceAny } from "../abilities/decisions/placeBuilding.js";
import { queueAbilityDecision, type AbilityContext } from "../abilities/types.js";
import type { AnimalCard } from "../../content/index.js";
import { isLarge, isSmall, owns, WAZA_APPEAL } from "./rules.js";
import { sponsorWhy, type SponsorEffect } from "./types.js";

/** 世界动物园协会特别任务翻牌的关键字（前端弹框认这个） */
export const WAZA_KEYWORD = "WAZA";

/** 标了以后从牌库顶一张张翻，第一张那种动物进手牌，翻过的别的进弃牌堆（12-18 13:23；翻了哪几张只有自己看得到） */
export function wazaReveal(state: GameState, seat: Seat, size: "small" | "large", events: GameEvent[]) {
    state.players[seat].wazaSize = size;
    events.push({ type: "wazaMarked", seat, size });
    revealUntil(
        state,
        seat,
        (c) => {
            const a = animalById(c);
            return a !== undefined && (size === "small" ? isSmall(a) : isLarge(a));
        },
        "227",
        WAZA_KEYWORD,
        events,
    );
}

/** 动物行动做完了（一只只都打完、或者不打了）：世界动物园协会小型动物计划看要不要再问一次 */
export function finishAnimalsAction(state: GameState, seat: Seat) {
    const played = state.actionAnimals;
    delete state.actionAnimals;
    if (played === undefined || played.length === 0) return;
    const p = state.players[seat];
    if (!owns(p, "228") || !played.every((c) => isSmall(animalById(c)!))) return;
    if (!p.hand.some((c) => animalById(c) !== undefined && isSmall(animalById(c)!))) return;
    state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "playAnimal", remaining: 1, waza: true });
}

export const WAZA_EFFECTS: Record<string, SponsorEffect> = {
    "227": {
        covers: ["immediate", "passive"],
        onPlay: ({ state, owner }) => void state.pending.push({ id: `d${state.decisionSeq++}`, seat: owner, kind: "wazaSize" }),
        animal: {
            applies: (state, owner, a) => (state.players[owner].wazaSize === "small" && isSmall(a)) || (state.players[owner].wazaSize === "large" && isLarge(a)),
            chip: (a) => ({ gain: "appeal", amount: isSmall(a) ? WAZA_APPEAL.small : WAZA_APPEAL.large }),
            on: ({ state, owner, card, events }, a) => gainAppeal(state, owner, isSmall(a) ? WAZA_APPEAL.small : WAZA_APPEAL.large, sponsorWhy(card), events),
        },
    },
    "228": { covers: ["passive"] },
    "263": {
        covers: ["immediate", "passive"],
        onPlay: (ctx) => {
            if (!canPlaceAny(ctx.state, ctx.owner, ["enclosure5"], false)) return;
            const a: AbilityContext = { state: ctx.state, seat: ctx.owner, card: { id: ctx.card } as AnimalCard, keyword: "FREE_ENCLOSURE_5", value: undefined, events: ctx.events };
            queueAbilityDecision(a, "placeBuilding", { buildings: ["enclosure5"], remaining: 1 });
        },
    },
};

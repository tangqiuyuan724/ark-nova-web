// 海洋世界的能力要选的（M7-2）：一种决定 "marine"，按 keyword 分开做。选项都是字符串（marine.ts 的 marineOptions）
import { animalById } from "../../../content/index.js";
import { BUILD_COST_PER_HEX, BUILDINGS } from "../../../buildings.js";
import { gainAppeal, gainConservation, gainMoney, gainReputation, gainXTokens } from "../../../resources.js";
import { donate } from "../../../association.js";
import { buildingAt } from "../../../animals.js";
import type { AnimalCard } from "../../../content/index.js";
import type { AssociationTaskType, DecisionChoice, GameEvent, GameState, Seat } from "../../../types.js";
import { EXPEDITION_SCUBA, GLIDE_REWARD, marineOptions, scubaReveal, tagsOn, TRADE_MONEY } from "../marine.js";
import { abilityWhy, type AbilityDecision } from "../types.js";
import { hunter } from "../hunter.js";
import { requeue, type AbilityDecisionHandler } from "./types.js";

type MarineDecision = Extract<AbilityDecision, { kind: "marine" }>;

/** 共生借来的能力怎么做（index.ts 填进来，免得互相 import） */
let runBorrowed: (state: GameState, seat: Seat, card: string, index: number, events: GameEvent[]) => void = () => {};
export function setSymbiosisRunner(f: typeof runBorrowed) {
    runBorrowed = f;
}

/** 能不能选 null（不做了 / 到此为止）：滑翔"拿什么"那一步每个图标都要拿一样，不能停 */
const canStop = (d: MarineDecision) => !(d.keyword === "GLIDE" && d.step === "reward") && d.keyword !== "EXPEDITION";

/**
 * 现在还能选的（M7-6 随机局查出来的）：排决定时记下的选项，答之前可能已经变了——
 * 比如鲨鱼攻击排着的时候先答了别的、从展示区拿走了那一格（空格还在选项里，弃了一张不存在的牌）；钱、X 标记、手牌也一样。
 * 所以答的时候和现在的局面再对一遍；一个都不剩了就只能"到此为止"
 */
function liveOptions(state: GameState, seat: Seat, d: MarineDecision): string[] {
    const now = marineOptions(state, seat, d.keyword, d.step, d.card);
    // 标示排着时展示区可能先被补牌/挪位（刨挖、捕捉等），只要现在是没被标示的动物格就能标
    if (d.keyword === "MARK") return now;
    const allowed = new Set(now);
    return d.options.filter((o) => allowed.has(o));
}

/** 再排一次同样的（还有能选的才排）；返回排了没有 */
function again(state: GameState, seat: Seat, d: MarineDecision, patch: Partial<MarineDecision>): boolean {
    const next = { ...d, ...patch };
    const options = marineOptions(state, seat, d.keyword, next.step, d.card);
    if (options.length === 0) return false;
    requeue(state, d, { ...patch, options });
    return true;
}

/** 鲨鱼攻击做完：拿弃掉的吸引力的一半（向下取整） */
function finishShark(state: GameState, seat: Seat, d: MarineDecision, acc: number, events: GameEvent[]) {
    const got = Math.floor(acc / 2);
    if (got > 0) gainAppeal(state, seat, got, abilityWhy(d), events);
}

export const marine: AbilityDecisionHandler<"marine"> = {
    kind: "marine",
    validate(state, seat, d, choice) {
        if (choice.kind !== "marine") return "wrong-choice";
        const live = liveOptions(state, seat, d);
        if (choice.option === null) return canStop(d) || live.length === 0 ? null : "wrong-choice";
        return live.includes(choice.option) ? null : "wrong-choice";
    },
    apply(state, seat, d, choice, events) {
        if (choice.kind !== "marine") return;
        const p = state.players[seat];
        const why = abilityWhy(d);
        const opt = choice.option;
        const arg = (opt ?? "").split(":").slice(1).join(":");
        switch (d.keyword) {
            case "MARK": {
                if (opt === null) return;
                const card = state.board.display[Number(arg)]!;
                state.board.marks = [...(state.board.marks ?? []), { card, seat }];
                events.push({ type: "marked", seat, card });
                return;
            }
            case "HUNTER":
                // 动物狩猎（变体动物 2，M7-5-2）：亮出手牌（没有动物），狩猎 4 / 6
                if (opt === "hunt") hunter.play({ state, seat, card: { id: d.card } as AnimalCard, keyword: "HUNTER", value: d.value, events });
                return;
            case "TRADE":
                if (opt === "x2money") {
                    p.xTokens -= 1;
                    events.push({ type: "traded", seat, dir: "x2money" });
                    gainMoney(state, seat, TRADE_MONEY, why, events);
                } else if (opt === "money2x") {
                    p.money -= TRADE_MONEY;
                    events.push({ type: "traded", seat, dir: "money2x" });
                    gainXTokens(state, seat, 1, why, events);
                }
                return;
            case "SHARK_ATTACK": {
                const acc = d.acc ?? 0;
                if (opt === null) return finishShark(state, seat, d, acc, events);
                const slot = Number(arg);
                const card = state.board.display[slot]!;
                state.board.display[slot] = null;
                state.board.discard.push(card);
                events.push({ type: "displayDiscarded", seat, slot, card });
                const total = acc + (animalById(card)?.appeal ?? 0);
                const remaining = (d.remaining ?? 1) - 1;
                if (remaining > 0 && again(state, seat, d, { remaining, acc: total })) return;
                return finishShark(state, seat, d, total, events);
            }
            case "GLIDE": {
                if (d.step === "reward") {
                    if (opt === "reputation") gainReputation(state, seat, GLIDE_REWARD.reputation, why, events);
                    else if (opt === "appeal") gainAppeal(state, seat, GLIDE_REWARD.appeal, why, events);
                    else if (opt === "kiosk") state.pending.push({ id: `d${state.decisionSeq++}`, seat, card: d.card, keyword: "FREE_KIOSK", kind: "placeBuilding", buildings: ["kiosk"], remaining: 1 });
                    const owed = (d.acc ?? 1) - 1;
                    if (owed > 0) {
                        again(state, seat, d, { acc: owed, step: "reward" });
                        return;
                    }
                    if ((d.remaining ?? 0) > 0) again(state, seat, { ...d, step: undefined }, { acc: 0, remaining: d.remaining });
                    return;
                }
                if (opt === null) return;
                p.hand = p.hand.filter((c) => c !== arg);
                state.board.discard.push(arg);
                events.push({ type: "discardedCards", seat, cards: [arg], privateTo: seat });
                const icons = tagsOn(arg, "seaAnimal");
                const remaining = (d.remaining ?? 1) - 1;
                if (icons > 0) {
                    again(state, seat, d, { remaining, acc: icons, step: "reward" });
                    return;
                }
                if (remaining > 0) again(state, seat, d, { remaining, acc: 0 });
                return;
            }
            case "EXTRA_SHIFT": {
                if (opt === null) return;
                const task = arg as AssociationTaskType;
                p.workersOnTask[task] -= 1;
                p.workers.onBoard -= 1;
                p.workers.active += 1;
                events.push({ type: "workerReturned", seat, task });
                return;
            }
            case "CUT_DOWN": {
                if (opt === null) return;
                const i = p.buildings.findIndex((b) => b.hexes[0] === arg);
                const b = p.buildings[i];
                p.buildings.splice(i, 1);
                events.push({ type: "buildingRemoved", seat, building: b.type, hexes: [...b.hexes] });
                gainMoney(state, seat, BUILDINGS[b.type].size * BUILD_COST_PER_HEX, why, events);
                return;
            }
            case "EXPEDITION": {
                if (opt === "scuba") {
                    scubaReveal({ state, seat, card: { id: d.card } as AnimalCard, keyword: "SCUBA_DIVE", value: EXPEDITION_SCUBA, events }, EXPEDITION_SCUBA);
                    return;
                }
                const card = arg;
                p.sponsors = p.sponsors.filter((c) => c !== card);
                if (p.sponsorTokens) delete p.sponsorTokens[card];
                state.board.discard.push(card);
                // 压在它下面的牌（澳洲专家的育儿袋）一起进弃牌堆；记下派走了哪张（M7-6：派走综合研究员以后，盖在岩石、水上的建筑照样留着）
                const under = p.sponsorUnder?.[card];
                if (under !== undefined) {
                    state.board.discard.push(...under);
                    delete p.sponsorUnder![card];
                }
                (p.sentAway ??= []).push(card);
                events.push({ type: "sponsorSentAway", seat, card, by: d.card });
                gainConservation(state, seat, 1, why, events);
                return;
            }
            case "RECONSTRUCT": {
                if (opt === null) return;
                const b = buildingAt(p, arg)!;
                state.pending.push({
                    id: `d${state.decisionSeq++}`,
                    seat,
                    card: d.card,
                    keyword: "RECONSTRUCT",
                    kind: "placeBuilding",
                    buildings: [b.type],
                    remaining: 1,
                    moveFrom: arg,
                    movesLeft: (d.remaining ?? 1) - 1,
                });
                return;
            }
            case "DONATE": {
                if (opt === null) return;
                donate(state, seat, events);
                return;
            }
            case "SYMBIOSIS": {
                if (opt === null) return;
                const [card, index] = arg.split(":");
                runBorrowed(state, seat, card, Number(index), events);
                return;
            }
        }
    },
    choices(state, seat, d) {
        const live = liveOptions(state, seat, d);
        const out: DecisionChoice[] = live.map((option) => ({ kind: "marine", option }));
        if (canStop(d) || live.length === 0) out.push({ kind: "marine", option: null });
        return out;
    },
};

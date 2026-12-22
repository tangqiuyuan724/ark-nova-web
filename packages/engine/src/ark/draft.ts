// 开局轮抽变体行动卡（M7-5，规则照 RulesPal 摘要，《实现计划-M7》6.2）：
//  - 20 张变体（5 种行动各 4 张）洗混，每人发 3 张
//  - 第 1 轮：挑 1 张留下，剩下 2 张传给左边的人（座次下一个）
//  - 第 2 轮：从收到的 2 张里挑 1 张，剩下 1 张传给左边
//  - 第 3 轮：手上 3 张（留的 2 张 + 收到的 1 张）留 2 张，要不同种；3 张同种的话先从没发的里随机补一张别的种类
//  - 大家同时挑，互相看不到；一轮都挑完才传
//  - 留下的两张换掉同种的基础卡（位置不动，变体号记在 actionSlots 上）
// 开启自己选地图时，先选地图，都选完再轮抽；轮抽完了才排留牌（开局时先收在 deferred 里）
import { ACTION_TYPES } from "./constants.js";
import { shuffle } from "./rng.js";
import type { ActionType, Decision, DecisionChoice, DraftState, GameEvent, GameState, RuleError, Seat, VariantCardId } from "./types.js";

/** 20 张变体：animals_1 … sponsors_4 */
export const VARIANT_CARDS: readonly VariantCardId[] = ACTION_TYPES.flatMap((t) => [1, 2, 3, 4].map((v) => `${t}_${v}`));
export const DRAFT_DEAL = 3;

export const variantType = (id: VariantCardId): ActionType => id.split("_")[0] as ActionType;
export const variantNumber = (id: VariantCardId): number => Number(id.split("_")[1]);

/** 开局：洗混、每人 3 张、排第 1 轮；原来的开局决定收起来 */
export function startDraft(state: GameState) {
    let pool: VariantCardId[];
    [pool, state.rng] = shuffle([...VARIANT_CARDS], state.rng);
    const n = state.players.length;
    const hands = Array.from({ length: n }, () => pool.splice(0, DRAFT_DEAL));
    state.draft = { round: 1, kept: Array.from({ length: n }, () => []), passing: Array.from({ length: n }, () => []), pool, deferred: state.pending };
    state.pending = [];
    for (const seat of state.turnOrder) state.pending.push(draftDecision(state, seat, 1, hands[seat]));
}

function draftDecision(state: GameState, seat: Seat, round: 1 | 2 | 3, options: VariantCardId[]): Decision {
    return { id: `draft-${round}-${seat}`, seat, kind: "draftPick", round, options };
}

/** 第 3 轮能留的两张：不同种 */
export function draftKeepPairs(options: readonly VariantCardId[]): VariantCardId[][] {
    const out: VariantCardId[][] = [];
    for (let i = 0; i < options.length; i++)
        for (let j = i + 1; j < options.length; j++) if (variantType(options[i]) !== variantType(options[j])) out.push([options[i], options[j]]);
    return out;
}

export function validateDraftPick(d: Extract<Decision, { kind: "draftPick" }>, choice: DecisionChoice): RuleError | null {
    if (choice.kind !== "draftPick") return "wrong-choice";
    const want = d.round === 3 ? 2 : 1;
    if (choice.cards.length !== want) return "wrong-count";
    if (new Set(choice.cards).size !== choice.cards.length) return "duplicate-card";
    if (!choice.cards.every((c) => d.options.includes(c))) return "not-in-options";
    if (d.round === 3 && variantType(choice.cards[0]) === variantType(choice.cards[1])) return "wrong-choice";
    return null;
}

export function draftChoices(d: Extract<Decision, { kind: "draftPick" }>): DecisionChoice[] {
    if (d.round === 3) return draftKeepPairs(d.options).map((cards) => ({ kind: "draftPick", cards }));
    return d.options.map((c) => ({ kind: "draftPick", cards: [c] }));
}

/** 答了一个（d 已经从待决定里拿掉了）；这一轮都答完就传牌、排下一轮，第 3 轮都答完就换卡 */
export function applyDraftPick(state: GameState, seat: Seat, d: Extract<Decision, { kind: "draftPick" }>, cards: VariantCardId[], events: GameEvent[]) {
    const draft = state.draft!;
    events.push({ type: "draftPicked", seat, round: d.round, cards: [...cards], privateTo: seat });
    if (d.round === 3) {
        draft.kept[seat] = [...cards];
        draft.pool.push(...d.options.filter((c) => !cards.includes(c)));
    } else {
        draft.kept[seat].push(cards[0]);
        draft.passing[seat] = d.options.filter((c) => c !== cards[0]);
    }
    if (state.pending.some((x) => x.kind === "draftPick")) return; // 还有人没挑
    if (draft.round === 3) return finishDraft(state, draft, events);
    // 传给左边（座次下一个）
    const order = state.turnOrder;
    const received: VariantCardId[][] = state.players.map(() => []);
    for (const s of order) received[order[(order.indexOf(s) + 1) % order.length]] = draft.passing[s];
    draft.round = (draft.round + 1) as 2 | 3;
    for (const s of order) {
        let options = draft.round === 3 ? [...draft.kept[s], ...received[s]] : received[s];
        if (draft.round === 3) {
            draft.kept[s] = [];
            // 3 张同种：从没发的里随机补一张别的种类（牌堆已经洗过，拿第一张不同种的）
            if (draftKeepPairs(options).length === 0) {
                const i = draft.pool.findIndex((c) => variantType(c) !== variantType(options[0]));
                if (i >= 0) options = [...options, ...draft.pool.splice(i, 1)];
            }
        }
        state.pending.push(draftDecision(state, s, draft.round, options));
    }
}

function finishDraft(state: GameState, draft: DraftState, events: GameEvent[]) {
    for (const p of state.players) {
        for (const id of draft.kept[p.seat]) {
            const slot = p.actionSlots.find((c) => c.type === variantType(id))!;
            slot.variant = variantNumber(id);
        }
    }
    events.push({ type: "draftDone", variants: draft.kept.map((k) => [...k]) });
    state.pending.push(...draft.deferred);
    delete state.draft;
}

/** 这个人这种行动卡是几号变体；基础卡是 0 */
export const variantOf = (state: GameState, seat: Seat, card: ActionType): number => state.players[seat].actionSlots.find((c) => c.type === card)?.variant ?? 0;

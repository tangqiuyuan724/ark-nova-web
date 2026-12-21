// 在桌面上做行动（M2-3）：点地图下面的一张行动卡开始，右边那栏出来这个行动的面板，能点的牌描绿边。
//  - 动物：点一张能打的动物（手牌，II 面还有声望范围内的展示区）→ 地图上能住的饲养区亮起来 → 点一个
//  - 卡牌：I 面一个"抽牌"按钮；II 面先挑一批（牌库几张 + 展示区哪几格）再抽；能精选时点展示区任意一张
//  - 赞助商：点一张能打的赞助商牌；带独特建筑的接着在地图上放（placeMode 的 sponsor）；或者推休息标记拿钱
//  - X 标记行动：点一张行动卡挪到 1 号位
//  行动里排出来的决定（再打一只动物、接着抽、再打一张赞助商）也走同一套。
// 候选都从引擎来（animalPlayOptions、sponsorPlayOptions、cardsTable），再拿整条指令问 validateMove，界面不重复写规则。
import {
    ABILITY_DECISION_KINDS,
    ANIMALS_II_REPUTATION_MIN,
    animalById,
    animalPlayItems,
    isAbilityDecision,
    animalsCount,
    animalPlayOptions,
    animalPlayCost,
    beginMainAction,
    BOOST_ANIMAL_COST,
    canBoostAnimal,
    cardsTable,
    CHEAP_SPONSOR_LEVEL,
    sponsorExtraOptions,
    cardState,
    clone,
    gainReputation,
    isUpgraded,
    reputationRange,
    sponsorPlayOptions,
    strengthOf,
    UNIQUE_BUILDING_OF,
    validateMove,
    withBorrowed,
    type AbilityDecisionKind,
    type ActionType,
    type AnimalPlay,
    type AssociationTask,
    type AssociationTaskType,
    type DrawBatch,
    type GameState,
    type Move,
    type Seat,
    type SponsorPlay,
} from "@ark/engine";
import { create } from "zustand";

import { send, useLocalGame } from "../localGame";
import { confirmThen, sendChecked } from "./confirm";
import { visibleItems } from "./effectText";

export type DecideKind = "cardsChoice" | "sponsorExtra" | "draftPick" | "chooseMap" | "keepCards" | "upgradeAction" | "laterReputation" | "incomeEffects" | "sponsorEffects" | "projectEffects" | "conservation2" | "placeMultiplier" | "sponsorForMoney" | "discardFinalScoring" | "moveIn" | "pilfer" | "archaeologist" | "wazaSize" | "animalEffects" | "reputationTile";
export type ToolSub = "take" | "discard" | "upgrade" | null;

/** 正在挑的保护项目 */
export interface SupportDraft {
    card: string;
    from: "board" | "hand" | number;
    slot: number | null;
    token: number | null;
    release: string | null;
    /** 全球繁育计划 / 育种计划的标记当 1 个图标（M5-3） */
    wildcard?: string;
    /** 放归野外：翻哪个饲养区回空（那个建筑的一格；能翻的不止一个时在地图上点，12-18 02:33） */
    enclosure?: string;
}

/** 挑中的一张牌：手牌里的，或者展示区第几格（0 起） */
export interface Pick {
    card: string;
    from: "hand" | number;
}

export type ActMode =
    /** hypnosis：回答催眠，用对象的卡（M4-5；动物、卡牌、赞助商、协会四种都有这一项） */
    /**
     * staged：点了住处以后先摆着（12-17 23:40），几样效果由玩家一个个点着结算顺序，点到只剩一样才发出去；
     * order：点过的效果（按点的先后）
     */
    /** boost：动物 -2C II 多付 2 元 +1 吸引力（变体动物 3，M7-5-2） */
    | { kind: "animals"; seat: Seat; x: number; reputation: boolean; pick: Pick | null; hypnosis?: boolean; order?: string[]; staged?: AnimalPlay | null; boost?: boolean }
    | { kind: "playAnimal"; seat: Seat; decision: string; remaining: number; pick: Pick | null; order?: string[]; staged?: AnimalPlay | null; boost?: boolean }
    /** snap：在"精选"（点展示区任意一张拿走）和"抽牌"之间切 */
    | { kind: "cards"; seat: Seat; x: number; deck: number; slots: number[]; snap: boolean; hypnosis?: boolean }
    | { kind: "drawCards"; seat: Seat; decision: string; remaining: number; deck: number; slots: number[] }
    /** extra：变体赞助商卡打牌 / 休息之前先做的那一样（M7-5-3） */
    /** extraPick：变体赞助商要挑牌的那一样挑到哪一步（[种类] 或者 [赞换赞, 弃的牌]，12-18 23:27） */
    | { kind: "sponsors"; seat: Seat; x: number; hypnosis?: boolean; extra?: string; extraPick?: string[] }
    /** main：变体赞助商那一样先做了、赞助商行动本身还没做（打牌或推休息，12-19 00:16） */
    | { kind: "playSponsor"; seat: Seat; decision: string; budget: number; main?: { strength: number; upgraded: boolean } }
    | { kind: "xtoken"; seat: Seat }
    /**
     * 协会（12-17 改成点了就做）：在协会板上点一项任务，马上做。
     *  - decision 是 null：行动刚开始，点的这一项就是协会行动本身
     *  - decision 不是 null：协会 II 做完一项以后的"接着做"决定（引擎的 moreAssociation）：remaining 还剩几级，done 做过哪几种，
     *    donated 这次捐过没有。没有能接着做的任务时问捐不捐；askDonate 是点了"结束"、先问一下捐不捐
     * draft 是正在挑的保护项目（牌、档、地图左边哪个标记、放归哪只），挑齐了马上做
     */
    | {
          kind: "association";
          seat: Seat;
          x: number;
          decision: string | null;
          remaining: number | null;
          done: AssociationTaskType[];
          donated: boolean;
          askDonate: boolean;
          draft: SupportDraft | null;
          hypnosis?: boolean;
          /** 保护项目：地图左边那个标记的奖励先拿，再拿那一档的奖励（12-17 22:46） */
          tokenFirst?: boolean;
          /** 生人协 II（变体协会 2，M7-5-3）：这一项多放几个工人，每个任务强度要求 −2 */
          extraWorkers?: number;
      }
    /**
     * 其余在桌面上回答的决定（M2-5）：开局留牌、升级行动卡、保护点 2 格、倍数标记、付钱打赞助商、弃终局计分卡、终局填分、
     * 搬动物进刚造好的特殊饲养区（M4-3-1）。picked：开局留牌选了哪几张、要搬哪几只
     */
    | { kind: "decide"; seat: Seat; decision: string; dkind: DecideKind; picked: string[]; from?: Record<string, string> }
    /**
     * 手动结算工具箱：decision 是"手动结算这张牌"的决定（自己回合里随手打开的是 null）。
     * sub：正在用哪个要点桌面的工具（从展示区拿、弃手牌、升级行动卡）
     */
    | { kind: "toolkit"; seat: Seat; decision: string | null; sub: ToolSub }
    /** 弃牌：点手牌选够 count 张 */
    | { kind: "discard"; seat: Seat; decision: string; count: number; cards: string[] }
    /**
     * 动物能力排出来的决定（M4-2，abilityMode.ts）：从几张里留几张、日光浴卖牌、育儿袋压牌、刨挖、捕捉、执着。
     * picked：留哪几张 / 卖哪几张 / 压哪几张（点牌选上、取消）
     */
    | { kind: "ability"; seat: Seat; decision: string; dkind: AbilityDecisionKind; picked: string[] }
    /** 再做一个行动（M4-4：倍数标记、行动、果断）：能用的行动卡亮起来，照常点卡做；面板上"不做了" */
    | { kind: "extra"; seat: Seat; decision: string };

/**
 * 商业港口（地图 4，M5-6）：点了「港口」按钮，手牌变成能点，点一张弃掉换 3 元。
 * 单独一个开关、不占行动模式：行动做到一半也能用，用完回到原来那一步
 */
export const useHarbor = create<{ seat: Seat | null }>(() => ({ seat: null }));
export const toggleHarbor = (seat: Seat) => useHarbor.setState((s) => ({ seat: s.seat === seat ? null : seat }));

/** preX：还没开始行动时，顶上先调好的 X 标记数（开始行动时带进去，然后归零） */
export const useAct = create<{ mode: ActMode | null; preX: number }>(() => ({ mode: null, preX: 0 }));
export const setPreX = (preX: number) => useAct.setState({ preX: Math.max(0, preX) });
/** 拿走先调好的 X（开始行动时用） */
export function takePreX(): number {
    const x = useAct.getState().preX;
    useAct.setState({ preX: 0 });
    return x;
}
export const setAct = (mode: ActMode | null) => useAct.setState({ mode });
export const clearAct = () => useAct.setState({ mode: null });
const patch = (p: Partial<ActMode>) => {
    const m = useAct.getState().mode;
    if (m) setAct({ ...m, ...p } as ActMode);
};

/** 点了一张行动卡：开始这个行动（建造走 placeMode，不在这里）。hypnosis：用催眠对象的卡（M4-5） */
export function startAction(seat: Seat, card: Exclude<ActionType, "build">, hypnosis = false) {
    const x = takePreX();
    const h = hypnosis ? { hypnosis: true } : {};
    if (card === "association") setAct({ kind: "association", seat, x, decision: null, remaining: null, done: [], donated: false, askDonate: false, draft: null, ...h });
    if (card === "animals") {
        setAct({ kind: "animals", seat, x, reputation: false, pick: null, ...h });
        startAnimalsNow();
    }
    if (card === "cards") setAct({ kind: "cards", seat, x, deck: 0, slots: [], snap: false, ...h });
    if (card === "sponsors") setAct({ kind: "sponsors", seat, x, ...h });
}

/**
 * 催眠的行动（M4-5）：强度、哪一面按对象的那张卡算。界面上算强度、能打几只这些都包在这里面算；
 * 发出去的指令带 hypnosis，引擎自己会按对象的卡查
 */
export function inHypnosis<T>(state: GameState, m: { seat: Seat; hypnosis?: boolean }, card: ActionType, fn: () => T): T {
    if (!m.hypnosis) return fn();
    const d = state.pending.find((x) => x.seat === m.seat && x.kind === "hypnosis");
    if (d?.kind !== "hypnosis") return fn();
    return withBorrowed({ actor: m.seat, target: d.target, card, decision: d.id }, fn);
}

export const startXToken = (seat: Seat) => setAct({ kind: "xtoken", seat });
/** 自己回合里随手打开工具箱（不是哪张牌的手动结算） */
export const openToolkit = (seat: Seat) => setAct({ kind: "toolkit", seat, decision: null, sub: null });
export const setActX = (x: number) => {
    patch({ x: Math.max(0, x) } as Partial<ActMode>);
    startAnimalsNow();
};

/**
 * 动物 II 强度 ≥ 5（12-18 02:08）：点了动物卡（或者加 X 加到 5）马上开始动物行动，+1 声望马上拿；
 * 声望刷新了，再按新的声望范围挑展示区的动物（引擎排的"打一只动物"决定）
 */
function startAnimalsNow() {
    const m = useAct.getState().mode;
    if (m?.kind !== "animals") return;
    const state = useLocalGame.getState().state;
    if (!state || !canReputation(state, m)) return;
    sendChecked(state, m.seat, { t: "animals", x: m.x, ...(m.hypnosis ? { hypnosis: true } : {}) }, () => clearAct());
}
type AnimalAct = Extract<ActMode, { kind: "animals" | "playAnimal" }>;

/** 这只动物打出去要结算的几样（收入、能力、自己的赞助商牌被它的图标触发的，M5-2） */
export const effectItemsOf = (state: GameState, seat: Seat, card: string, play?: AnimalPlay | null): string[] => {
    const a = animalById(card);
    // 住哪儿定了才知道有没有观测塔的 +2（12-18 12:15）
    return a ? animalPlayItems(state, seat, a, play && play.share === undefined ? play.at : undefined) : [];
};
const liveState = () => useLocalGame.getState().state!;

/**
 * 发出去：成了的话，动物行动结束；"再打一只"的决定清掉摆着的，等下一个决定。
 * 要翻开牌库的牌（狩猎这些）、要盲抽的先弹框问（12-18 00:41），点了才发
 */
function sendAnimal(m: AnimalAct, play: AnimalPlay, order: string[]): boolean {
    return sendChecked(liveState(), m.seat, animalMove({ ...m, order }, play), () => {
        if (m.kind === "animals") clearAct();
        else setAct({ ...m, pick: null, order: [], staged: null, boost: false });
    });
}

/**
 * 点了动物住的地方（12-17 23:40）：只有一样效果的直接打出去；
 * 好几样的先摆着（还能换个地方），玩家点哪样就打出去、先结算那一样（chooseEffect，12-18 00:53）
 */
export function placeAnimal(m: AnimalAct, play: AnimalPlay, tileOk = false): boolean {
    // 要用掉"忽略 3 个条件"板块才能打的：先问用不用（12-18 20:32 你定的：留着的板块到需要时再决定）
    if (play.useTile && !tileOk) {
        confirmThen("这只要用掉「忽略 3 个条件」板块才能打，用吗？", "用掉", () => void placeAnimal(m, play, true));
        return false;
    }
    if (visibleItems(liveState(), m.seat, play.card, effectItemsOf(liveState(), m.seat, play.card, play)).length < 2) return sendAnimal(m, play, []);
    setAct({ ...m, staged: play, order: [] });
    return true;
}

/**
 * 点一样效果：打出去，马上结算这一样（育儿袋这些要选的接着在桌面上选）；
 * 剩下的几样引擎排成 animalEffects 决定，接着一个个点（12-18 00:53）
 */
export function chooseEffect(item: string): boolean {
    const m = useAct.getState().mode;
    if ((m?.kind !== "animals" && m?.kind !== "playAnimal") || !m.staged) return false;
    return sendAnimal(m, { ...m.staged, first: item }, []);
}

/** 换个住处 / 不打这只了：摆着的拿掉 */
export function unstageAnimal() {
    const m = useAct.getState().mode;
    if (m?.kind === "animals" || m?.kind === "playAnimal") setAct({ ...m, staged: null, order: [] });
}

export const setReputation = (reputation: boolean) => patch({ reputation, pick: null } as Partial<ActMode>);
/** 换一张动物：先后从头点 */
export const setPick = (pick: Pick | null) => patch({ pick, order: [], staged: null } as Partial<ActMode>);
export const setDeck = (deck: number) => patch({ deck: Math.max(0, deck) } as Partial<ActMode>);
export const setSnapMode = (snap: boolean) => patch({ snap, slots: [], deck: 0 } as Partial<ActMode>);
/** 精选牌 II 强度 5 先点的那一张（M7-5-2） */
export const setActSlots = (slots: number[]) => patch({ slots } as Partial<ActMode>);

export function setSub(sub: ToolSub) {
    const m = useAct.getState().mode;
    if (m?.kind === "toolkit") setAct({ ...m, sub: m.sub === sub ? null : sub });
}

/** 开局留牌：点一张选上 / 取消，最多 count 张 */
export function togglePicked(card: string, count: number) {
    const m = useAct.getState().mode;
    if (m?.kind !== "decide") return;
    if (m.picked.includes(card)) setAct({ ...m, picked: m.picked.filter((c) => c !== card) });
    else if (m.picked.length < count) setAct({ ...m, picked: [...m.picked, card] });
}

export function toggleDiscard(card: string) {
    const m = useAct.getState().mode;
    if (m?.kind !== "discard") return;
    if (m.cards.includes(card)) setAct({ ...m, cards: m.cards.filter((c) => c !== card) });
    else if (m.cards.length < m.count) setAct({ ...m, cards: [...m.cards, card] });
}

/** 在桌面上接着做的决定有哪几种 */
export const DECIDE_KINDS: readonly DecideKind[] = ["cardsChoice", "sponsorExtra", "draftPick", "chooseMap", "keepCards", "upgradeAction", "laterReputation", "incomeEffects", "sponsorEffects", "projectEffects", "conservation2", "placeMultiplier", "sponsorForMoney", "discardFinalScoring", "moveIn", "pilfer", "archaeologist", "wazaSize", "animalEffects", "reputationTile"];
export const TABLE_DECISIONS = ["playAnimal", "drawCards", "playSponsor", "discardCards", "manual", "moreAssociation", "extraAction", ...DECIDE_KINDS, ...ABILITY_DECISION_KINDS] as const;

/**
 * 要在桌面上接着做的决定 → 对应的模式（不是这几种返回 null）。
 * id 给了就找那一个（面板上"先做别的"切过去），没给就找排在最前面的
 */
export function modeForDecision(state: GameState, seat: Seat, id?: string): ActMode | null {
    const d = state.pending.find((x) => x.seat === seat && (id === undefined ? (TABLE_DECISIONS as readonly string[]).includes(x.kind) : x.id === id));
    if (d === undefined) return null;
    if (d.kind === "manual") return { kind: "toolkit", seat, decision: d.id, sub: null };
    if (d.kind === "extraAction") return { kind: "extra", seat, decision: d.id };
    if (isAbilityDecision(d)) return { kind: "ability", seat, decision: d.id, dkind: d.kind, picked: [] };
    if ((DECIDE_KINDS as readonly string[]).includes(d.kind)) return { kind: "decide", seat, decision: d.id, dkind: d.kind as DecideKind, picked: [] };
    if (d?.kind === "playAnimal") return { kind: "playAnimal", seat, decision: d.id, remaining: d.remaining, pick: null };
    if (d?.kind === "drawCards") return { kind: "drawCards", seat, decision: d.id, remaining: d.remaining, deck: 0, slots: [] };
    if (d?.kind === "playSponsor") return { kind: "playSponsor", seat, decision: d.id, budget: d.budget, ...(d.main ? { main: d.main } : {}) };
    if (d?.kind === "discardCards") return { kind: "discard", seat, decision: d.id, count: d.count, cards: [] };
    if (d?.kind === "moreAssociation")
        return { kind: "association", seat, x: 0, decision: d.id, remaining: d.remaining, done: d.done, donated: d.donated, askDonate: false, draft: null };
    return null;
}

// ---------- 动物 ----------

const animalsUp = (state: GameState, seat: Seat) => isUpgraded(state, seat, "animals");

/** 动物 II、强度 ≥ 5 时能先 +1 声望 */
export function canReputation(state: GameState, m: Extract<ActMode, { kind: "animals" }>): boolean {
    return inHypnosis(state, m, "animals", () => animalsUp(state, m.seat) && strengthOf(state, m.seat, "animals", m.x) >= ANIMALS_II_REPUTATION_MIN);
}

export function animalMove(m: Extract<ActMode, { kind: "animals" | "playAnimal" }>, play0: AnimalPlay): Move {
    const ordered = m.order && m.order.length > 0 ? { ...play0, order: m.order } : play0;
    const play = m.boost ? { ...ordered, boost: true } : ordered;
    if (m.kind === "playAnimal") return { t: "decide", id: m.decision, choice: { kind: "playAnimal", play } };
    return { t: "animals", x: m.x, play, ...(m.reputation ? { reputation: true } : {}), ...(m.hypnosis ? { hypnosis: true } : {}) };
}

/** 现在能打的每一只、每一个能住的饲养区（引擎的候选，再用整条指令过一遍 validateMove） */
/**
 * 打动物时的局面：动物行动还没发出去时，在拷贝上先开始这次行动（变体动物卡要知道"这次的第一只"，M7-5-2），
 * 动物 II 强度 ≥ 5 的 +1 声望总是拿（12-18 00:49），展示区的范围可能大一格
 */
export function animalView(state: GameState, m: Extract<ActMode, { kind: "animals" | "playAnimal" }>): GameState {
    if (m.kind !== "animals") return state;
    return inHypnosis(state, m, "animals", () => {
        const view = clone(state);
        beginMainAction(view, m.seat, "animals", m.x, []);
        view.actionAnimals = [];
        if (canReputation(state, m)) gainReputation(view, m.seat, 1, "", []);
        return view;
    });
}

/** 这一只要付多少（动物 -2C 的减钱、多付都算上） */
export function animalPickCost(state: GameState, m: Extract<ActMode, { kind: "animals" | "playAnimal" }>, card: string, from: "hand" | number): number {
    return animalPlayCost(animalView(state, m), m.seat, animalById(card)!, from) + (m.boost ? BOOST_ANIMAL_COST : 0);
}

/** 动物 -2C II：这次能多付 2 元 +1 吸引力 */
export const animalBoostable = (state: GameState, m: Extract<ActMode, { kind: "animals" | "playAnimal" }>) => canBoostAnimal(animalView(state, m), m.seat);
export const toggleBoost = () => {
    const m = useAct.getState().mode;
    if (m?.kind === "animals" || m?.kind === "playAnimal") {
        const boost = !m.boost;
        setAct({ ...m, boost, ...(m.staged ? { staged: { ...m.staged, boost } } : {}) });
    }
};

export function animalOptions(state: GameState, m: Extract<ActMode, { kind: "animals" | "playAnimal" }>): AnimalPlay[] {
    const view = animalView(state, m);
    const up = m.kind === "animals" ? inHypnosis(state, m, "animals", () => animalsUp(state, m.seat)) : animalsUp(state, m.seat);
    return animalPlayOptions(view, m.seat, up).filter((play) => validateMove(state, m.seat, animalMove(m, play)) === null);
}

/** 这次动物行动能打几只 */
export const animalsAllowed = (state: GameState, m: Extract<ActMode, { kind: "animals" }>) =>
    inHypnosis(state, m, "animals", () => animalsCount(animalsUp(state, m.seat), strengthOf(state, m.seat, "animals", m.x)));

// ---------- 卡牌 ----------

export function cardsInfo(state: GameState, m: Extract<ActMode, { kind: "cards" }>) {
    return inHypnosis(state, m, "cards", () => {
        const upgraded = isUpgraded(state, m.seat, "cards");
        const strength = strengthOf(state, m.seat, "cards", m.x);
        // 变体卡牌（M7-5-2）：不弃牌、精选牌改了表；刨挖牌先挖再抽
        const variant = cardState(state, m.seat, "cards").variant ?? 0;
        return { upgraded, strength, variant, ...cardsTable(upgraded, strength, variant), range: reputationRange(state, m.seat) };
    });
}

/** I 面直接抽；II 面这一批；精选 */
export function cardsMove(m: Extract<ActMode, { kind: "cards" | "drawCards" }>, opts: { snap?: number; snapAlso?: number; batch?: boolean } = {}): Move {
    const batch: DrawBatch = { deck: m.deck, slots: m.slots };
    if (m.kind === "drawCards") return { t: "decide", id: m.decision, choice: { kind: "drawCards", ...batch } };
    const h = m.hypnosis ? { hypnosis: true } : {};
    if (opts.snap !== undefined) return { t: "cards", x: m.x, snap: opts.snap, ...(opts.snapAlso !== undefined ? { snapAlso: opts.snapAlso } : {}), ...h };
    return opts.batch ? { t: "cards", x: m.x, draw: batch, ...h } : { t: "cards", x: m.x, ...h };
}

/** 能精选的展示区格子（不看声望） */
export function snapSlots(state: GameState, m: Extract<ActMode, { kind: "cards" }>): number[] {
    return state.board.display.flatMap((c, i) => (c !== null && validateMove(state, m.seat, cardsMove(m, { snap: i })) === null ? [i] : []));
}

// ---------- 赞助商 ----------

export function sponsorBudget(state: GameState, m: Extract<ActMode, { kind: "sponsors" | "playSponsor" }>): number {
    if (m.kind === "playSponsor") return m.budget;
    return inHypnosis(state, m, "sponsors", () => {
        const strength = strengthOf(state, m.seat, "sponsors", m.x);
        // 赞 4C II 选了弃牌强度 +2（M7-5-3，12-18 20:26）
        const cheap = m.extra?.startsWith("cheap:") ? CHEAP_SPONSOR_LEVEL : 0;
        return (isUpgraded(state, m.seat, "sponsors") ? strength + 1 : strength) + cheap;
    });
}

export function sponsorMove(m: Extract<ActMode, { kind: "sponsors" | "playSponsor" }>, play: SponsorPlay): Move {
    if (m.kind === "playSponsor") return { t: "decide", id: m.decision, choice: { kind: "playSponsor", play } };
    return { t: "sponsors", x: m.x, play, ...(m.extra ? { extra: m.extra } : {}), ...(m.hypnosis ? { hypnosis: true } : {}) };
}

/** 变体赞助商卡行动前能做的那一样（在拷贝上先开始这次行动再问引擎，M7-5-3） */
export function sponsorExtrasBefore(state: GameState, m: Extract<ActMode, { kind: "sponsors" }>): string[] {
    return inHypnosis(state, m, "sponsors", () => {
        if ((cardState(state, m.seat, "sponsors").variant ?? 0) === 0) return [];
        const view = clone(state);
        beginMainAction(view, m.seat, "sponsors", m.x, []);
        return [...new Set([...sponsorExtraOptions(view, m.seat, "before", false), ...sponsorExtraOptions(view, m.seat, "before", true)])];
    });
}
export const setSponsorExtra = (extra: string | undefined) => patch({ extra, extraPick: undefined } as Partial<ActMode>);
export const setSponsorExtraPick = (extraPick: string[] | undefined) => patch({ extraPick } as Partial<ActMode>);

/**
 * 能打的赞助商牌（每张一条；带独特建筑的，只要有一个能放的位置就算能打，放哪儿接着在地图上挑）
 */
export function sponsorChoices(state: GameState, m: Extract<ActMode, { kind: "sponsors" | "playSponsor" }>): (Pick & { building: boolean })[] {
    const seen = new Set<string>();
    const out: (Pick & { building: boolean })[] = [];
    for (const play of sponsorPlayOptions(state, m.seat, sponsorBudget(state, m))) {
        if (validateMove(state, m.seat, sponsorMove(m, play)) !== null) continue;
        const key = `${play.card}@${play.from}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ card: play.card, from: play.from, building: UNIQUE_BUILDING_OF[play.card] !== undefined });
    }
    return out;
}

/** 只做变体赞助商那一样、马上生效（赞换赞换到的牌接着能打，12-19 00:16） */
export const sponsorExtraOnlyMove = (m: Extract<ActMode, { kind: "sponsors" }>, extra: string): Move => ({ t: "sponsors", x: m.x, extra, ...(m.hypnosis ? { hypnosis: true } : {}) });
export const breakMoneyMove = (m: Extract<ActMode, { kind: "sponsors" }>): Move => ({ t: "sponsors", x: m.x, breakMoney: true, ...(m.extra ? { extra: m.extra } : {}), ...(m.hypnosis ? { hypnosis: true } : {}) });

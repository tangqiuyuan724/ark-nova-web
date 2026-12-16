// 引擎的类型：局面、指令、事件、规则错误。
// 前后端之间的"合同"以这个文件为准；改这里要在《接口约定》记一条、CONTRACT_VERSION 加 1。

import type { BuildingType } from "./buildings.js";
import type { ContinentTag } from "./content/types.js";
import type { HexId } from "./hex.js";

export const CONTRACT_VERSION = 4;

/** 座位号：0 起，等于 GameState.players 的下标 */
export type Seat = number;
export type PlayerCount = 2 | 3 | 4;

/** 卡牌编号：动物、赞助商、保护项目共用一套编号（content/data 里的 id），终局计分卡另一套 */
export type CardId = string;
export type FinalScoringId = string;

/** 视图里藏起来的牌用这个代替：长度不变，内容看不到 */
export const HIDDEN = "?";

export type ActionType = "animals" | "cards" | "build" | "association" | "sponsors";

/** 开局设置 */
export interface SetupOptions {
    playerCount: PlayerCount;
    /** 每人用哪张地图，现在只有地图 A（"mA"），不写就是地图 A */
    map?: string;
    /** 加入推广牌（水豚等），默认不加 */
    promo?: boolean;
}

export type Phase =
    | "setup" // 开局：大家同时选留哪 4 张
    | "actions" // 正常轮流
    | "ended";

/** 地图上的一个建筑 */
export interface PlacedBuilding {
    type: BuildingType;
    hexes: HexId[];
    /** 标准饲养区里有没有动物（翻到"有动物"那面） */
    occupied?: boolean;
}

/** 行动卡：哪一种、是 I 面还是 II 面。五个位置从左到右是强度 1~5 */
export interface ActionCardState {
    type: ActionType;
    upgraded: boolean;
}

/** 动物住在哪：标准饲养区，或者三种特殊饲养区之一 */
export type Housing = "standard" | "pettingZoo" | "reptileHouse" | "largeBirdAviary";

/** 打进动物园的一只动物 */
export interface PlayedAnimal {
    card: CardId;
    housing: Housing;
    /** 在特殊饲养区里占几个玩家标记（标准饲养区是 0） */
    tokens: number;
}

export interface WorkerState {
    /** 在笔记本上、能用的 */
    active: number;
    /** 躺着的（还没唤醒） */
    lying: number;
    /** 在协会板上的（休息时收回） */
    onBoard: number;
}

export interface PlayerState {
    seat: Seat;
    money: number;
    appeal: number;
    conservation: number;
    reputation: number;
    xTokens: number;
    workers: WorkerState;
    /** 下标 0~4 对应强度 1~5 */
    actionSlots: ActionCardState[];
    hand: CardId[];
    finalScoring: FinalScoringId[];
    /** 地图左边还剩几个玩家标记 */
    leftTokens: number;
    /** 用的哪张地图 */
    map: string;
    buildings: PlacedBuilding[];
    /** 盖满整张地图的 +7 吸引力拿过了没有 */
    fullMapBonus: boolean;
    /** 打出的动物，按打出的先后 */
    animals: PlayedAnimal[];
    /** 伙伴动物园（大洲），协会行动拿（M1-5） */
    partnerZoos: ContinentTag[];
    /** 大学，协会行动拿（M1-5） */
    universities: string[];
}

/** 待决定的事。按 id 认，同一个人的几个决定可以自己挑先后（大创的做法） */
export type Decision =
    | {
          id: string;
          seat: Seat;
          kind: "keepCards";
          /** 发给他的 8 张，从里面留 4 张 */
          options: CardId[];
          keep: number;
      }
    | {
          id: string;
          seat: Seat;
          /** 从声望范围内的展示区拿 1 张（地图放置奖励等）。展示区里一张都拿不到时可以跳过 */
          kind: "takeFromDisplay";
          /** 能拿第 1~range 格（声望范围） */
          range: number;
      }
    | {
          id: string;
          seat: Seat;
          /** 卡牌 II：还要抽几张。每次回答抽一批（从牌库几张 + 展示区哪几格），看了结果再抽下一批 */
          kind: "drawCards";
          remaining: number;
          /** 展示区能拿第 1~range 格（声望范围） */
          range: number;
          /** 抽完以后要弃几张 */
          thenDiscard: number;
      }
    | {
          id: string;
          seat: Seat;
          /** 从手牌里弃 count 张（卡牌行动抽完以后） */
          kind: "discardCards";
          count: number;
      }
    | {
          id: string;
          seat: Seat;
          /** 动物行动：还能再打几只（可以不打）。展示区能不能打、声望范围，按回答时的局面算 */
          kind: "playAnimal";
          remaining: number;
      };

export type KeepCardsDecision = Extract<Decision, { kind: "keepCards" }>;
export const isKeepDecision = (d: Decision): d is KeepCardsDecision => d.kind === "keepCards";

export interface BoardState {
    /** 牌库，下标 0 是最上面 */
    deck: CardId[];
    /** 弃牌堆，最后一张是最上面。背面朝上（规则书说可以这么玩，你定的），谁都看不到内容 */
    discard: CardId[];
    /** 展示区第 1~6 格（下标 0~5）。null 是空格（行动中拿走了，回合结束才补） */
    display: (CardId | null)[];
    /** 展示区翻开了没有：开局大家选完手牌才翻开 */
    displayRevealed: boolean;
    /** 休息标记还要走几格到终点 */
    breakRemaining: number;
    /** 谁把休息标记推到了终点（叫休息）。这个回合结束后休息，休息完回到 null */
    breakCalledBy: Seat | null;
    /** 协会板下方的基础保护项目 */
    baseProjects: CardId[];
    /** 剩下的终局计分卡 */
    finalScoringDeck: FinalScoringId[];
}

export interface GameState {
    contractVersion: number;
    /** 每执行一条指令 +1 */
    version: number;
    options: SetupOptions;
    /** 随机数生成器的内部状态 */
    rng: number;
    phase: Phase;
    /** 座次：先手在前 */
    turnOrder: Seat[];
    /** 现在轮到谁（开局选牌时是 null） */
    turn: Seat | null;
    /** 这一回合的主行动做了没有（做了才能结束回合） */
    acted: boolean;
    pending: Decision[];
    /** 待决定的编号从这里取，用一个加一个（不能用模块里的计数器，重放时要一模一样） */
    decisionSeq: number;
    board: BoardState;
    /** 下标 = 座位号 */
    players: PlayerState[];
}

// ---------- 指令 ----------

/** 造一个建筑：什么、占哪几格（顺序不要紧，引擎认形状，转过、翻过的都认） */
export interface BuildSpec {
    building: BuildingType;
    hexes: HexId[];
    /** 造爬行馆、鸟禽馆时，把已经在标准饲养区里的这几只动物搬进去（规则书第 12 页，只有造的这一次能搬） */
    moveIn?: CardId[];
}

/** 打一只动物：哪张、从哪来（手牌，或者展示区第几格，0 起）、放进哪个饲养区（那个建筑的任意一格） */
export interface AnimalPlay {
    card: CardId;
    from: "hand" | number;
    at: HexId;
}

export type Move =
    | { t: "keepCards"; keep: CardId[] }
    /** 建造行动：强度 = 建造卡所在的位置 + 花的 X 标记数。造哪几个（建造 I 只能 1 个），按顺序一个个造 */
    | { t: "build"; x: number; builds: BuildSpec[] }
    /**
     * 卡牌行动：强度 = 卡牌卡所在的位置 + X 标记数。先推休息轨 2 格，然后：
     *  - snap：精选，从展示区第 snap 格（0 起）拿 1 张，不看声望。I 面强度 ≥ 5、II 面强度 ≥ 3 才行
     *  - 不精选：I 面从牌库抽，抽完要弃的排成决定；II 面可以先带一批 draw（牌库几张 + 展示区哪几格），
     *    没抽完的排成"继续抽"的决定
     */
    | { t: "cards"; x: number; snap?: number; draw?: DrawBatch }
    /**
     * 动物行动：强度 = 动物卡所在的位置 + X 标记数。play 是第一只（不能一只都不打）；
     * 能打两只的，第二只排成决定，打完第一只再选。reputation：II 面强度 ≥ 5 时先 +1 声望（行动一开始，声望范围马上变大）
     */
    | { t: "animals"; x: number; play: AnimalPlay; reputation?: boolean }
    /** X 标记行动：这张行动卡挪到 1 号位，拿 1 个 X 标记 */
    | { t: "xToken"; card: ActionType }
    /** 回答一个待决定。choice 的样子看决定的种类 */
    | { t: "decide"; id: string; choice: DecisionChoice }
    | { t: "endTurn" };

/** 卡牌 II 抽一批：从牌库抽 deck 张，再从展示区拿 slots 这几格（0 起，要在声望范围内） */
export interface DrawBatch {
    deck: number;
    slots: number[];
}

export type DecisionChoice =
    /** 从展示区第 slot 格（0 起）拿；null 是不拿（只有一张都拿不到时才行） */
    | { kind: "takeFromDisplay"; slot: number | null }
    /** 卡牌 II 继续抽一批 */
    | ({ kind: "drawCards" } & DrawBatch)
    /** 弃哪几张手牌 */
    | { kind: "discardCards"; cards: CardId[] }
    /** 再打一只动物；null 是不打了 */
    | { kind: "playAnimal"; play: AnimalPlay | null };

// ---------- 事件（给日志和动画用） ----------

export type GameEvent =
    | { type: "setup"; startSeat: Seat }
    | {
          type: "keptCards";
          seat: Seat;
          /** 留下了哪几张：只有本人看得到，别人的视图里换成 HIDDEN */
          cards: CardId[];
          /** 弃了哪几张（背面朝上进弃牌堆）：同样只有本人看得到 */
          discarded: CardId[];
          /** 只有这个座位看得到 cards（视图过滤用） */
          privateTo: Seat;
      }
    | { type: "displayRevealed"; cards: CardId[] }
    | { type: "phase"; phase: Phase; turn: Seat | null }
    /** 用了一张行动卡：强度多少、花了几个 X 标记 */
    | { type: "action"; seat: Seat; card: ActionType; strength: number; x: number }
    | { type: "built"; seat: Seat; building: BuildingType; hexes: HexId[]; cost: number }
    | { type: "gain"; seat: Seat; what: "money" | "appeal" | "reputation" | "xToken" | "worker" | "conservation"; amount: number; why: string }
    /** 从展示区拿了一张（拿的是哪张大家都看得到）。snap 是精选 */
    | { type: "tookFromDisplay"; seat: Seat; slot: number; card: CardId; snap?: boolean }
    /** 从牌库抽了牌：只有本人看得到是哪几张，别人看到张数 */
    | { type: "drewCards"; seat: Seat; cards: CardId[]; privateTo: Seat }
    /** 弃了手牌（背面朝上进弃牌堆）：只有本人看得到是哪几张 */
    | { type: "discardedCards"; seat: Seat; cards: CardId[]; privateTo: Seat }
    /** 牌库抽完了，弃牌堆洗成新牌库 */
    | { type: "deckReshuffled"; count: number }
    /** 休息标记往前走了 steps 格，还剩 remaining 格 */
    | { type: "breakAdvanced"; seat: Seat; steps: number; remaining: number }
    /** 走到终点：叫休息（这个回合结束后休息） */
    | { type: "breakCalled"; seat: Seat }
    /** 打出一只动物：从哪来、付了多少钱、住进哪里（at 是那个建筑的一格） */
    | { type: "animalPlayed"; seat: Seat; card: CardId; from: "hand" | number; cost: number; housing: Housing; at: HexId }
    /** 造爬行馆、鸟禽馆时搬进去一只动物；flipped 是翻回空的那个标准饲养区（没有就是 null） */
    | { type: "animalMoved"; seat: Seat; card: CardId; housing: Housing; flipped: HexId[] | null }
    /** 休息。displayDiscarded：展示区第 1、2 格弃掉的牌（本来就翻开着，大家都看过） */
    | { type: "break"; calledBy: Seat; displayDiscarded: CardId[] }
    | { type: "displayRefilled"; cards: (CardId | null)[] }
    | { type: "xTokenAction"; seat: Seat; card: ActionType }
    | { type: "turn"; seat: Seat };

export interface Applied {
    state: GameState;
    events: GameEvent[];
}

// ---------- 规则错误（英文 id，中文提示归前端） ----------

export type RuleError =
    | "game-over"
    | "wrong-phase"
    | "not-your-turn"
    | "no-such-decision"
    | "wrong-count"
    | "not-in-options"
    | "duplicate-card"
    | "already-acted"
    | "not-acted"
    | "decision-pending"
    | "too-many-x"
    | "x-full"
    | "nothing-to-do"
    | "too-many-buildings"
    | "same-building-twice"
    | "too-big"
    | "not-enough-money"
    | "needs-build-ii"
    | "unique-building"
    | "bad-shape"
    | "off-map"
    | "not-land"
    | "covered"
    | "build-ii-space"
    | "not-adjacent"
    | "not-on-border"
    | "kiosk-too-close"
    | "wrong-choice"
    | "out-of-range"
    | "empty-slot"
    | "snap-too-weak"
    | "not-upgraded"
    | "wrong-draw-count"
    | "not-in-hand"
    | "not-an-animal"
    | "condition-not-met"
    | "wrong-enclosure"
    | "enclosure-occupied"
    | "enclosure-too-small"
    | "enclosure-full"
    | "needs-rock"
    | "needs-water"
    | "cannot-move-animal";

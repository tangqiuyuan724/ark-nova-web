// 引擎的类型：局面、指令、事件、规则错误。
// 前后端之间的"合同"以这个文件为准；改这里要在《接口约定》记一条、CONTRACT_VERSION 加 1。

export const CONTRACT_VERSION = 1;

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
    /** 加入推广牌（水豚等），默认不加 */
    promo?: boolean;
}

export type Phase =
    | "setup" // 开局：大家同时选留哪 4 张
    | "actions" // 正常轮流
    | "ended";

/** 行动卡：哪一种、是 I 面还是 II 面。五个位置从左到右是强度 1~5 */
export interface ActionCardState {
    type: ActionType;
    upgraded: boolean;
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
      };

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
    pending: Decision[];
    board: BoardState;
    /** 下标 = 座位号 */
    players: PlayerState[];
}

// ---------- 指令 ----------

export type Move = { t: "keepCards"; keep: CardId[] };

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
    | { type: "phase"; phase: Phase; turn: Seat | null };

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
    | "duplicate-card";

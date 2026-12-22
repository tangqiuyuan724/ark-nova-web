// 引擎的类型：局面、指令、事件、规则错误。
// 前后端之间的"合同"以这个文件为准；改这里要在《接口约定》记一条、CONTRACT_VERSION 加 1。

import type { BuildingType } from "./buildings.js";
import type { ContinentTag } from "./content/types.js";
import type { HexId } from "./hex.js";
import type { MapBonus } from "./content/maps/index.js";

export const CONTRACT_VERSION = 36;

/** 座位号：0 起，等于 GameState.players 的下标 */
export type Seat = number;
export type PlayerCount = 2 | 3 | 4;

/** 卡牌编号：动物、赞助商、保护项目共用一套编号（content/data 里的 id），终局计分卡另一套 */
export type CardId = string;
export type FinalScoringId = string;

/** 视图里藏起来的牌用这个代替：长度不变，内容看不到 */
export const HIDDEN = "?";

export type ActionType = "animals" | "cards" | "build" | "association" | "sponsors";

/** 协会板上的四项任务（规则书第 14~15 页） */
export type AssociationTaskType = "reputation" | "partnerZoo" | "university" | "project";

/**
 * 奖励板块（基础版 9 块，你 12-17 确认的）。开局随机 4 块翻开放在保护点轨 5、8 格旁边，各 2 块。
 * 走到 5、8 格可以拿 5 元或者旁边的一块（拿走的板块移出游戏）
 */
export type BonusTile =
    | "reputation2" // 声望 +2
    | "xToken3" // 3 个 X 标记
    | "enclosure3" // 免费造一个 3 格标准饲养区
    | "draw3" // 拿 3 张：每张从牌库抽，或者从声望范围内的展示区拿
    | "money10" // 10 元
    | "multiplier" // 倍数标记放在一张行动卡上（下次用这张卡做两次，M4-4；休息时拿掉）
    | "university" // 拿一所协会板上有的大学
    | "partnerZoo" // 拿一个协会板上有的伙伴动物园（第 3 个要协会 II）
    | "sponsorMoney" // 从手牌打一张赞助商牌，付和等级一样多的钱（条件照查）。海洋世界：拿了留着，自己回合随时用（M7-4）
    // ---------- 海洋世界的 6 块（M7-4，E神 ProjectBonuses.ts） ----------
    | "adapt3" // 适应 3：抽 3 张终局计分卡，再弃 3 张
    | "posture3" // 姿态 3：免费放 3 个贩售亭 / 休憩亭（随便搭配）
    | "snapHand" // 马上精选 1 张（展示区任意一格）；以后手牌上限 +1
    | "ignore3" // 留着：打一只动物时最多少 3 个条件（用一次）
    | "baseIcon" // 留着：支持基础保护项目时当 1 个任意图标（用一次）
    | "overtime"; // 留着：自己回合随时从协会板收回 1 个工人（用一次）

/** 拿了留在面前、以后用的奖励板块（海洋世界，M7-4） */
export type KeptTile = "sponsorMoney" | "ignore3" | "baseIcon" | "overtime";

/**
 * 大学（协会板图）：手牌上限 5 + 1 声望；2 个科研图标；1 个科研图标 + 2 声望。
 * 海洋世界的新大学（M7-4）：板上一所泛用大学，拿的时候从旁边 6 所里挑一种动物（食肉、食草、鸟、爬行、灵长、海洋），
 * 每所给 1 个研究图标 + 1 个那种动物图标
 */
export type UniversityId =
    | "handLimit"
    | "science2"
    | "science1reputation2"
    | "marinePredator"
    | "marineHerbivore"
    | "marineBird"
    | "marineReptile"
    | "marinePrimate"
    | "marineSeaAnimal";

/** 一张保护项目和上面的标记。tokens 下标 0~2 是从左到右三档；"blocked" 是 2 人局挡住的 */
export interface ProjectState {
    card: CardId;
    tokens: (Seat | "blocked" | null)[];
}

/** 开局设置 */
export interface SetupOptions {
    playerCount: PlayerCount;
    /**
     * 开局分地图（M5-6，12-17 23:55 定的三种）：
     *  - map：都用同一张（不写就是地图 A）
     *  - maps：每人自己选，下标 = 座位，可以重复
     *  - randomMaps：随机发，每人一张不重复（不够了再重复），从 RANDOM_MAP_POOL 里抽，用对局的种子（重放一样）
     * 三个只写一个；maps、randomMaps 优先
     */
    map?: string;
    maps?: string[];
    randomMaps?: boolean;
    /**
     * 每人开局后自己选（12-18 11:39）：先每人排一个"选地图"的决定，都选完了才发 8 张（发的牌和不选地图时一样）。
     * 写了它，map、maps、randomMaps 都不看
     */
    chooseMaps?: boolean;
    /** 加入推广牌（水豚等），默认不加 */
    promo?: boolean;
    /** 海洋世界扩展（M7），默认不加 */
    marine?: boolean;
    /** 变体行动卡（M7-5）：开局轮抽，每人换掉两张基础行动卡。默认不加 */
    variantCards?: boolean;
}

/** 变体行动卡（M7-5）："种类_几号"，比如 animals_3（动物 -2 元）。每种 4 张 */
export type VariantCardId = string;

/** 开局轮抽变体行动卡（M7-5）：进行到第几轮、每人留下的、还没发的；轮抽完才排选地图 / 留牌（deferred） */
export interface DraftState {
    round: 1 | 2 | 3;
    kept: VariantCardId[][];
    /** 这一轮每人挑剩的（下一轮传给左边的人） */
    passing: VariantCardId[][];
    pool: VariantCardId[];
    deferred: Decision[];
}

export type Phase =
    | "setup" // 开局：大家同时选留哪 4 张
    | "actions" // 正常轮流
    | "break" // 休息：有要选的（弃到手牌上限、收入里要选的）大家同时选，都选完才轮到下一个人
    | "finalScoring" // 终局计分：没人到过保护点 10 的先弃一张终局计分卡，再各自填终局计分卡和带终局图标的牌给的分（先手动）
    | "ended";

/**
 * 游戏进入结束（规则书第 19 页）：有人的吸引力和保护点标记到了同一段或者交叉了。
 *  - 在他回合结束时：别人（不含他）各再走一回合，再轮到他时改成终局计分
 *  - 在休息里：所有人（含他）各再走一回合
 */
export interface EndGameState {
    /** 谁触发的 */
    triggeredBy: Seat;
    during: "turn" | "break";
    /** 还要走最后一回合的人，按轮到的先后。走完一个划掉一个，划完了就终局计分 */
    lastTurns: Seat[];
}

/** 终局每个人的成绩 */
export interface PlayerResult {
    seat: Seat;
    appeal: number;
    conservation: number;
    /** 目标数：保护点那一段里最小的吸引力 */
    target: number;
    /** 胜利分 = 吸引力 − 目标数 */
    victoryPoints: number;
    /** 支持过几次保护项目（地图左边拿走了几个标记），平分时比这个 */
    supports: number;
    /** 名次，1 起；胜利分和支持次数都一样的并列 */
    rank: number;
    /** 终局加的每一项（M5-5）：终局计分卡、赞助商的终局效果 */
    breakdown: FinalScoreItem[];
}

/**
 * 终局加分的一项（M5-5）。source：终局计分卡（"003"）或赞助商牌（"201"）；
 * count：数到几（研究图标几个、孤立的格子几个……）；checks：建筑动物园（004）四条各满足没有
 */
export interface FinalScoreItem {
    source: CardId;
    kind: "final" | "sponsor";
    count: number;
    checks?: boolean[];
    conservation: number;
    appeal: number;
}

export interface GameResult {
    /** 按名次排 */
    players: PlayerResult[];
    /** 第 1 名（可能好几个人并列） */
    winners: Seat[];
}

/** 地图上的一个建筑 */
export interface PlacedBuilding {
    type: BuildingType;
    hexes: HexId[];
    /** 标准饲养区里有没有动物（翻到"有动物"那面） */
    occupied?: boolean;
    /** 用山水建（变体建造 4，M7-5-2）盖了 1 格岩石或水域 */
    terrain?: true;
}

/** 行动卡：哪一种、是 I 面还是 II 面。五个位置从左到右是强度 1~5 */
export interface ActionCardState {
    type: ActionType;
    upgraded: boolean;
    /** 卡上放着几个倍数标记（休息第 ② 步拿掉）。下次用这张卡同样的强度做几次（M4-4） */
    multipliers?: number;
    /** 毒液标记（M4-5）：用这张卡做行动拿掉；这回合一个都没拿掉、身上还有，回合结束付 2 元。休息时拿掉 */
    venom?: boolean;
    /** 缠绕标记（M4-5）：用这张卡时强度 −2，用完拿掉。休息时拿掉 */
    constriction?: boolean;
    /** 变体行动卡（M7-5）：1～4 号；没写是基础卡 */
    variant?: number;
}

/** 动物住在哪：标准饲养区，或者特殊饲养区之一（M7-1 多了两种水族馆） */
export type Housing = "standard" | "pettingZoo" | "reptileHouse" | "largeBirdAviary" | "smallAquarium" | "largeAquarium" | "unique279";

/** 打进动物园的一只动物 */
export interface PlayedAnimal {
    card: CardId;
    housing: Housing;
    /** 在特殊饲养区里占几个玩家标记（标准饲养区是 0） */
    tokens: number;
    /** 育儿袋压在这只动物下面的牌（M4-2）：背面朝上，只有主人看得到；没有任何作用，放归野外时一起进弃牌堆 */
    under?: CardId[];
    /**
     * 群集动物和别的食草动物住一起、没翻饲养区（M4-3）。不记住在哪个饲养区，只记"没翻"：
     * 标准饲养区里的动物数 = 翻到有动物的饲养区数 + 这种的数；放归野外时它也不翻回去
     */
    shared?: boolean;
    /**
     * 海洋世界（M7-1）：大、小水族馆都有时，一只海洋动物的标记可以拆到两个水族馆里。
     * housing / tokens 是住进去的那个，split 是放不下、挪到另一个水族馆的几个
     */
    split?: { housing: Housing; tokens: number };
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
    /** 地图左边已经拿走标记的格子（下标对着地图的 leftSide，从上到下 0~6）。拿走一个 = 支持过一次保护项目 */
    leftTaken: number[];
    /** 用的哪张地图 */
    map: string;
    buildings: PlacedBuilding[];
    /** 盖满整张地图的 +7 吸引力拿过了没有 */
    fullMapBonus: boolean;
    /** 打出的动物，按打出的先后 */
    animals: PlayedAnimal[];
    /** 打出的赞助商牌，按打出的先后 */
    sponsors: CardId[];
    /** 赞助商牌上放着的标记（M5）：全球繁育计划、育种计划 2 个，霍加狓马厩 3 个，用一个少一个 */
    sponsorTokens?: Record<CardId, number>;
    /** 压在赞助商牌下面的手牌（M5-2：澳洲专家的育儿袋），和动物下面压的一样没有作用 */
    sponsorUnder?: Record<CardId, CardId[]>;
    /** 派遣走的人物赞助商（海洋科考队 270，M7-6）：综合研究员（219）派走了，原来盖在岩石、水上的建筑还在 */
    sentAway?: CardId[];
    /** 世界动物园协会特别任务（227）标了哪种（M5-3） */
    wazaSize?: "small" | "large";
    /** 拿了留着以后用的奖励板块（海洋世界，M7-4） */
    keptTiles?: KeptTile[];
    /** 手牌上限多几张（"精选和手牌 +1"板块，M7-4） */
    handBonus?: number;
    /** 捐过几次（欧洲会议 268 终局要数，M7-3） */
    donations?: number;
    /** 园艺师（276，M7-3）：这次行动已经因为造休憩亭拿过 X 标记了 */
    gardenerUsed?: boolean;
    /** 伪装（海洋世界，M7-2）：这回合再打动物时还能少几个条件；回合结束清掉 */
    camouflage?: number;
    /** 伙伴动物园（大洲），协会行动拿（M1-5） */
    partnerZoos: ContinentTag[];
    /** 大学 */
    universities: UniversityId[];
    /** 协会板上每项任务放着自己几个工人（休息时收回） */
    workersOnTask: Record<AssociationTaskType, number>;
    /** 保护点轨上已经拿过的奖励格（2、5、8），每格只拿一次 */
    conservationBonuses: number[];
    /** 声望轨上已经拿过的奖励格（5、8、11~15），每格只拿一次 */
    reputationBonuses: number[];
}

/** 待决定的事。按 id 认，同一个人的几个决定可以自己挑先后（大创的做法） */
export type Decision =
    | {
          id: string;
          seat: Seat;
          /** 开局每人自己选地图（chooseMaps，12-18 11:39）：都选完了才发 8 张 */
          kind: "chooseMap";
          options: string[];
      }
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
          /** 世界动物园协会小型动物计划（M5-3）：只能拿小型动物 */
          smallAnimal?: boolean;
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
          /** 世界动物园协会小型动物计划（228，M5-3）：只能从手牌打小型动物，打了再从展示区拿 1 张小型动物 */
          waza?: boolean;
      }
    | {
          id: string;
          seat: Seat;
          /** 升级一张行动卡（第 2 个伙伴动物园、第 2 所大学、保护点 2 格、声望 5 格……） */
          kind: "upgradeAction";
      }
    | {
          id: string;
          seat: Seat;
          /**
           * 晚点拿的声望（12-18 11:53）：拿大学时地图上那格奖励是升级行动卡、声望又会卡在 9（卡牌行动卡还没升级），
           * 大学的声望先不加，和升级一起摆着，玩家自己选先后——先把卡牌行动卡升级了，声望就能过 9
           */
          kind: "laterReputation";
          amount: number;
          why: string;
      }
    | {
          id: string;
          seat: Seat;
          /** 免费造一个 size 格标准饲养区（地图左边的 2 格、奖励板块的 3 格）。照常的放置规则，不要钱；一个位置都没有时可以跳过 */
          kind: "freeEnclosure";
          size: number;
      }
    | {
          id: string;
          seat: Seat;
          /** 赞助商 II：还能再打几级的赞助商牌（可以不打） */
          kind: "playSponsor";
          budget: number;
          /**
           * 变体赞助商那一样先做了、马上生效（赞换赞换到的牌能接着打，12-19 00:16）：赞助商行动本身还没做，
           * 这一步打牌或者推休息（不能不做）。strength：这次行动的强度，upgraded：II 面
           */
          main?: { strength: number; upgraded: boolean };
      }
    | {
          id: string;
          seat: Seat;
          /**
           * 协会 II 一项一项做（12-17）：做完一项排这个决定，接着做别的任务（任务强度 ≤ remaining，没做过的那几种），
           * 或者捐 1 次（donated 是这次已经捐过了），或者不做了
           */
          kind: "moreAssociation";
          remaining: number;
          done: AssociationTaskType[];
          donated: boolean;
          /** 果断协 II（变体协会 4，M7-5-3）：可以拿 1 张牌（牌库或声望范围内）代替捐赠 */
          canTakeCard?: boolean;
      }
    | {
          id: string;
          seat: Seat;
          /** 保护点 2 格：升级一张行动卡，或者唤醒一个工人 */
          kind: "conservation2";
      }
    | {
          id: string;
          seat: Seat;
          /** 保护点 5、8 格：拿 5 元，或者旁边的一块奖励板块 */
          kind: "conservationTile";
          space: 5 | 8;
      }
    | {
          id: string;
          seat: Seat;
          /** 声望 15 格（海洋世界，M7-4）：在 15 格上又要加声望，拿那块奖励板块，或者 +1 吸引力 */
          kind: "reputationTile";
      }
    | {
          id: string;
          seat: Seat;
          /** 开局轮抽变体行动卡（M7-5）：第 1、2 轮从 options 里留 1 张；第 3 轮从 3 张里留 2 张（要不同种） */
          kind: "draftPick";
          round: 1 | 2 | 3;
          options: VariantCardId[];
      }
    | {
          id: string;
          seat: Seat;
          /** 奖励板块：倍数标记放在哪张行动卡上 */
          kind: "placeMultiplier";
      }
    | {
          id: string;
          seat: Seat;
          /** 奖励板块：拿一所大学 / 一个伙伴动物园（板上没有能拿的就跳过） */
          kind: "takeUniversity" | "takePartnerZoo";
      }
    | {
          id: string;
          seat: Seat;
          /** 奖励板块：从手牌打一张赞助商牌，付等级那么多钱（可以不打） */
          kind: "sponsorForMoney";
          /** 霍加狓马厩（M5-2）：打了就拿掉这张牌上的 1 个标记；没有是奖励板块 */
          token?: CardId;
          /** 地图上的「X 叠在 @ 上」（M5-6）：日志里写哪来的 */
          why?: string;
      }
    | {
          id: string;
          seat: Seat;
          /**
           * 变体赞助商卡（M7-5-3）"行动之外还可以"的那一样，行动里没做就排这个，做完以后再做（可以不做）。
           * 选项现算（sponsorExtraOptions）；breakMoney：这次选的是休息那一边（换赞 II 只有这时能做）
           */
          kind: "sponsorExtra";
          breakMoney: boolean;
      }
    | {
          id: string;
          seat: Seat;
          /** 刨挖牌（变体卡牌 2，12-18 20:32）：刨挖做完以后，接着做这次卡牌行动：精选还是抽牌。strength、upgraded 是这次行动的 */
          kind: "cardsChoice";
          strength: number;
          upgraded: boolean;
      }
    | {
          id: string;
          seat: Seat;
          /** 弃一张终局计分卡（第一次有人到保护点 10 时，所有人都弃；背面朝上放到剩下那叠的底下） */
          kind: "discardFinalScoring";
      }
    | {
          id: string;
          seat: Seat;
          /**
           * 手动结算：这张牌的效果引擎还不会自动做（总计划：效果先手动，M4、M5 逐张变自动）。
           * 主人用工具箱（manual 指令）一步步改，改完回答"结算完了"
           */
          kind: "manual";
          card: CardId;
          /** 动物牌上还要手动做的能力（关键词，M4 起：有效果文件的自动做了，这里只剩没做的）；赞助商牌没有这一项 */
          abilities?: string[];
      }
    | {
          id: string;
          seat: Seat;
          /**
           * 刚造好爬行馆、鸟禽馆（以后还有水族馆）：可以把标准饲养区里能住这里的动物搬进去（规则书第 12 页，只有这一次）。
           * 建造、炫耀、工具箱放的都排这个；没有能搬的就不排
           */
          kind: "moveIn";
          building: BuildingType;
          /** 那个建筑占的格子（认是哪一个） */
          hexes: HexId[];
      }
    | {
          id: string;
          seat: Seat;
          /** 考古学家（221，M5-3）：再拿 1 个地图上没盖住的放置奖励，options 是能拿的几种（可以不拿） */
          kind: "archaeologist";
          options: MapBonus[];
      }
    | {
          id: string;
          seat: Seat;
          /** 世界动物园协会特别任务（227，M5-3）：标小型还是大型 */
          kind: "wazaSize";
      }
    | {
          id: string;
          seat: Seat;
          /** 刚打出的动物还没结算的几样（12-18 00:53）：点一样结算一样；ownAppeal 是它已经加的吸引力 */
          kind: "animalEffects";
          card: CardId;
          items: string[];
          ownAppeal: number;
      }
    | {
          id: string;
          seat: Seat;
          /**
           * 休息收入里有好几样（12-18 12:18）：玩家点一样结算一样。
           * "money"：吸引力 + 贩售亭 + 地图的钱；"left:3"：地图左边第 4 格（紫色）；"sponsor:231"：带收入的赞助商（自动的）
           */
          kind: "incomeEffects";
          items: string[];
      }
    | {
          id: string;
          seat: Seat;
          /** 刚打出的赞助商还没结算的几样（12-18 13:10）：点一样结算一样 */
          kind: "sponsorEffects";
          card: CardId;
          items: string[];
      }
    | {
          id: string;
          seat: Seat;
          /** 刚支持的保护项目还没拿的几样（12-18 14:31）：点一样拿一样 */
          kind: "projectEffects";
          card: CardId;
          slot: number;
          token: number;
          items: string[];
      }
    // ---------- 动物能力排出来的决定（M4-2）。card、keyword、value：哪只动物的哪个能力（日志、面板标题用） ----------
    | (AbilitySource & {
          id: string;
          seat: Seat;
          /**
           * 海洋世界的能力（M7-2）要选的：标示、交易、鲨鱼攻击、滑翔、额外换班、砍伐、共生。
           * options 是这一次能选的（"slot:2"、"card:401"、"task:project"、"hex:3,2"、"ab:529:0"、"x2money"……），选 null 是不做了 / 到此为止；
           * remaining 还能选几次（鲨鱼攻击、滑翔）；acc 攒的数（鲨鱼攻击弃掉的吸引力、滑翔弃掉的海洋类图标）；step 滑翔的第二步"拿什么"
           */
          kind: "marine";
          options: string[];
          remaining?: number;
          acc?: number;
          step?: "reward";
          /**
           * 行动做完以后才做（变体动物卡，M7-5-2：动物狩猎"手里没动物就狩猎"、动物标记的标示）：
           * 和机灵、推动一样排在"做完以后"那一层（waits.ts），这次行动带出来的都做完才做
           */
          after?: true;
      })
    | (AbilitySource & {
          id: string;
          seat: Seat;
          /**
           * 从几张里留几张：狩猎（翻开牌库顶，留 1 张动物）、食腐（弃牌堆随机抽，留 1）、洞察力（牌库抽 4 留 2）、
           * 抵抗（抽 2 张终局计分卡留 1）。这几张这时不在任何地方，只在这个决定里；没留的进弃牌堆（终局计分卡放回那叠底下）
           */
          kind: "chooseCards";
          options: CardId[];
          keep: number;
          /** 只能留动物牌（狩猎） */
          animalsOnly?: boolean;
          /** 只能留赞助商牌（潜水，海洋世界） */
          sponsorsOnly?: boolean;
          /** options 是终局计分卡（抵抗） */
          finalScoring?: boolean;
          /** 大家都看得到 options（狩猎是"展示"）；不然只有本人看得到 */
          shown?: boolean;
      })
    | (AbilitySource & {
          id: string;
          seat: Seat;
          /** 日光浴：卖最多 max 张手牌，每张 4 元（可以不卖） */
          kind: "sellCards";
          max: number;
      })
    | (AbilitySource & {
          id: string;
          seat: Seat;
          /** 育儿袋：最多 max 张手牌压到这只动物下面，每张 +2 吸引力（可以不压） */
          kind: "tuckCards";
          max: number;
      })
    | (AbilitySource & {
          id: string;
          seat: Seat;
          /** 刨挖：还能挖几次。每次二选一：弃展示区一张、补展示区；或者弃一张手牌、从牌库抽一张。可以提前停 */
          kind: "digging";
          remaining: number;
      })
    | (AbilitySource & {
          id: string;
          seat: Seat;
          /** 捕捉：从展示区任意一格拿 1 张（不看声望范围）。remaining 还要拿几次；canRefill：两次之间可以先补展示区 */
          kind: "snapCard";
          remaining: number;
          canRefill: boolean;
      })
    | (AbilitySource & {
          id: string;
          seat: Seat;
          /**
           * 免费放建筑（M4-3）：姿态（贩售亭或休憩亭，最多 X 个，一个一个放）、炫耀（鸟禽馆，不用建造 II）。
           * 照常的放置规则，有放置奖励；可以不放
           */
          kind: "placeBuilding";
          buildings: BuildingType[];
          remaining: number;
          /** 炫耀：鸟禽馆不用建造 II（建造 II 才能盖的格子照样要） */
          ignoreBuildII?: boolean;
          /**
           * 澳洲会议（269，M7-3）：不是新放，是把一个标准饲养区扩大 1 格——放的 N 格饲养区要盖住一个 N−1 格的饲养区，
           * 多盖的那一格照常拿放置奖励；那个饲养区里有动物 +2 吸引力
           */
          grow?: boolean;
          /** 改建（280，M7-3）：不是新放，是把这一格所在的建筑挪到别处（不拿放置奖励）；movesLeft：挪完还能再挪几个 */
          moveFrom?: HexId;
          movesLeft?: number;
      })
    | (AbilitySource & {
          id: string;
          seat: Seat;
          /**
           * 机灵、推动（M4-4，"当前行动做完以后"）：cards 里挑一张挪到 to 里的哪个位置。
           * 机灵：任意一张 → 1 号位；推动：牌上写的那张 → 1 号位或 5 号位。可以不挪
           */
          kind: "moveActionCard";
          cards: ActionType[];
          to: (1 | 5)[];
          /** 挪要付几元（机灵牌 I，变体卡牌 4，M7-5-2）；不写是不要钱 */
          cost?: number;
      })
    | {
          id: string;
          seat: Seat;
          /**
           * 再做一个行动（M4-4）：回答它就是照常发一条行动指令（用 cards 里的一张卡），或者"不做了"。
           *  - 倍数标记（remaining 有值）：同一张卡同样的强度再做 remaining 次；X 标记只能加在其中一次上（xUsed：已经加过了）。
           *    卡做完最后一次才挪到 1 号位；不做了也挪
           *  - 行动 / 果断（from 有值，"当前行动做完以后"）：照常的强度、照常能花 X 标记，做完那张挪到 1 号位。
           *    xToken：能不能改成拿 X 标记（只有果断能）
           */
          kind: "extraAction";
          cards: ActionType[];
          xToken: boolean;
          remaining?: number;
          xUsed?: boolean;
          from?: AbilitySource;
      }
    | (AbilitySource & {
          id: string;
          seat: Seat;
          /**
           * 偷窃、催眠挑对象（M4-5）：吸引力（偷窃 2 的第二次是保护点）最高的几个人并列，你挑一个；挑了自己就没效果。
           * purpose：挑出来做什么（偷窃、催眠）
           */
          kind: "pickPlayer";
          options: Seat[];
          purpose: "pilfer" | "hypnosis";
      })
    | (AbilitySource & {
          id: string;
          seat: Seat;
          /**
           * 催眠 X（M4-5，"当前行动做完以后"）：用 target 的 1 ~ slots 号位上一张卡做一个行动（照常发行动指令，带 hypnosis），
           * 或者不做。用你的 X 标记、他那张卡的那一面、他那张卡上的毒液缠绕；不能用倍数标记；做完他那张卡挪到他的 1 号位
           */
          kind: "hypnosis";
          target: Seat;
          slots: number;
      })
    | {
          id: string;
          /** 被偷的人：他在别人的回合里做这个决定 */
          seat: Seat;
          /** 偷窃（M4-5）：给 thief 5 元，还是让他从你手牌里随机抽 1 张 */
          kind: "pilfer";
          thief: Seat;
          from: AbilitySource;
      }
    | (AbilitySource & {
          id: string;
          seat: Seat;
          /** 执着：从没翻开的基础保护项目里挑 1 张拿进手牌（可以不拿）。拿了哪张只有自己知道 */
          kind: "takeBaseProject";
          /** 那一叠里有哪几张（排这个决定时照抄，只有本人看得到；那一叠在视图里是背面） */
          options: CardId[];
      });

/** 动物能力排出来的决定从哪来：哪只动物、哪个能力、牌上印的数 */
export interface AbilitySource {
    card: CardId;
    keyword: string;
    value?: number | string;
}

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
    /** 协会板下方的基础保护项目（开局翻开的，一局都不动、不补） */
    baseProjects: ProjectState[];
    /** 协会板上方打出来的保护项目，下标 0 是最左边（最新的） */
    projects: ProjectState[];
    /** 协会板上现在还能拿的伙伴动物园、大学（休息时补齐） */
    partnerZoos: ContinentTag[];
    universities: UniversityId[];
    /** 一共捐过几次（决定下一次多少钱） */
    donations: number;
    /** 保护点轨 5、8 格旁边还剩的奖励板块 */
    bonusTiles: { 5: BonusTile[]; 8: BonusTile[] };
    /** 声望 15 格上的那块奖励板块（海洋世界，M7-4）；有人拿走了就没了 */
    reputationTile?: BonusTile;
    /** 有人到过保护点 10 了没有（第一次到时所有人弃一张终局计分卡） */
    conservation10: boolean;
    /** 休息进行到哪一步：discard = ① 弃到手牌上限；income = ⑤ 收入里要选的。不在休息时是 null */
    breakStage: "discard" | "income" | null;
    /** 休息完轮到谁 */
    breakNextTurn: Seat | null;
    /** 休息收入里"从展示区任意拿 1 张"的人，按叫休息的人起顺时针一个个来，每拿完一个补展示区 */
    breakDisplayQueue: Seat[];
    /**
     * 标示（海洋世界，M7-2）：展示区里哪张动物牌上放着谁的标记。这张被弃掉时进那个人的手牌；
     * 被谁拿走、打出时那个人拿 2 元（move.ts 每一步做完查）
     */
    marks?: { card: CardId; seat: Seat }[];
    /** 休息收入里"从牌库或声望范围拿 1 张"的（科学实验室 201），也一个个来（M5-1） */
    breakDrawQueue: Seat[];
    /** 剩下的终局计分卡 */
    finalScoringDeck: FinalScoringId[];
    /** 没翻开的基础保护项目（M4-1）：背面朝上一叠，谁都看不到。支配、执着从这里拿（执着挑的时候自己看得到，在决定里） */
    baseProjectPile: CardId[];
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
    /** 这一回合拿掉过毒液标记没有（M4-5：拿掉过就不用付 2 元）；换人时清掉 */
    venomCleared?: boolean;
    /** 这一回合用过商业港口没有（地图 4，M5-6：每回合 1 次）；换人时清掉 */
    harborUsed?: boolean;
    /** 这次动物行动打了哪几只（世界动物园协会小型动物计划要看是不是都是小型，M5-3）；不在动物行动里是 undefined */
    actionAnimals?: CardId[];
    pending: Decision[];
    /** 待决定的编号从这里取，用一个加一个（不能用模块里的计数器，重放时要一模一样） */
    decisionSeq: number;
    board: BoardState;
    /** 下标 = 座位号 */
    players: PlayerState[];
    /** 游戏进入结束了没有（没有是 null） */
    endGame: EndGameState | null;
    /** 打完的成绩（打完之前是 null） */
    result: GameResult | null;
    /** 开局轮抽变体行动卡（M7-5）；不轮抽、轮抽完了是 undefined */
    draft?: DraftState;
    /** 正在用变体行动卡做的行动（M7-5-2）：行动开始时记下，回合结束清掉；用的是基础卡时没有 */
    variantAction?: VariantAction;
}

/** 正在用的变体行动卡（M7-5-2）。行动里排出来的决定（再打一只动物、接着抽……）也要知道是哪张变体 */
export interface VariantAction {
    seat: Seat;
    card: ActionType;
    variant: number;
    upgraded: boolean;
    strength: number;
    /** 这次行动里用过的（动物减条件用掉了、第一只动物减过钱……） */
    used?: string[];
}

// ---------- 指令 ----------

/**
 * 造一个建筑：什么、占哪几格（顺序不要紧，引擎认形状，转过、翻过的都认）。
 * （造好爬行馆、鸟禽馆时把动物搬进去，M4-3-1 起是造完以后排的"搬动物"决定，不写在这里）
 */
export interface BuildSpec {
    building: BuildingType;
    hexes: HexId[];
}

/** 协会行动里的一项任务 */
export type AssociationTask = (
    | { task: "reputation" }
    | { task: "partnerZoo"; continent: ContinentTag }
    | { task: "university"; university: UniversityId }
    | { task: "project"; support: ProjectSupport }
    /** 生人协 I（变体协会 2，M7-5-3）：做保护项目那一项（强度 5，工人放在保护项目上），不支持项目、改成雇 1 个新工人 */
    | { task: "hire" }
) & {
    /** 生人协 II（变体协会 2）：多放几个工人，每多 1 个任务强度要求 −2 */
    extra?: number;
};

/**
 * 支持一个保护项目：
 *  - card：哪张项目牌。from："board" 是已经在场上的（协会板上方或下方），"hand" 是从手牌新打出来，数字是展示区第几格（协会 II）
 *  - slot：支持哪一档（0~2，从左到右）
 *  - token：拿地图左边哪一格的标记（0~6，从上到下）
 *  - release：放归野外的项目，放走哪只动物
 */
export interface ProjectSupport {
    card: CardId;
    from: "board" | "hand" | number;
    slot: number;
    token: number;
    release?: CardId;
    /**
     * 放走的动物住标准饲养区时，翻哪个饲养区回空的那面（那个建筑的任意一格，12-18 02:33 由玩家选）；
     * 不写就按勘误自动挑（能选的只有一个时也一样）
     */
    enclosure?: HexId;
    /** 那一档的奖励、地图左边标记的奖励按什么顺序拿："bonus:0" | "bonus:1" | "token"（12-17 22:46） */
    order?: string[];
    /** 支持基础项目时拿掉哪张赞助商牌（全球繁育计划 215 / 育种计划 218）上的 1 个标记，当任一图标（M5-3） */
    wildcard?: CardId;
    /**
     * 先拿哪一样（12-18 14:31：点一样马上拿一样），剩下的排成"接着拿哪一样"的决定；和 order 二选一。
     * 写了它，打出放归野外项目的 +声望（"play"）、迁徙记录的 +1 保护点（"migration"）也在这一排里
     */
    first?: string;
}

/** 打一张赞助商牌：哪张、从哪来（手牌 / 展示区第几格）；带独特建筑的写上放哪几格 */
export interface SponsorPlay {
    card: CardId;
    from: "hand" | number;
    building?: HexId[];
    /** 吸引力、保护点、声望按什么顺序拿："appeal" | "conservation" | "reputation"（12-17 22:46） */
    order?: string[];
    /** 先结算哪一样（12-18 13:10：点一样马上结算一样），剩下的排成"接着结算哪一样"的决定；和 order 二选一 */
    first?: string;
}

/**
 * 手动结算工具箱的一步（总计划第 5 节）。都在自己回合里用；每一步进日志，大家都看得到（抽到什么只有自己看得到）
 */
export type ManualOp =
    /** 加减钱、吸引力、保护点、声望、X 标记（负数是减） */
    | { op: "money" | "appeal" | "conservation" | "reputation" | "xTokens"; delta: number }
    /** 从牌库抽几张 */
    | { op: "draw"; count: number }
    /** 从展示区第几格拿 1 张（回合结束才补） */
    | { op: "takeDisplay"; slot: number }
    /** 弃 1 张手牌（背面朝上） */
    | { op: "discard"; card: CardId }
    /** 推（正数）/ 退（负数）休息标记 */
    | { op: "break"; delta: number }
    /** 放 1 个建筑，照常的放置规则，不要钱 */
    | { op: "build"; building: BuildingType; hexes: HexId[] }
    /** 升级一张行动卡 */
    | { op: "upgrade"; card: ActionType }
    /** 唤醒一个工人 */
    | { op: "activateWorker" };

/**
 * 打一只动物：哪张、从哪来（手牌，或者展示区第几格，0 起），住哪。住哪二选一：
 *  - at：放进哪个饲养区（那个建筑的任意一格）
 *  - share：群集动物和动物园里哪只食草动物住一起（不翻饲养区，M4-3-1：点动物牌，不点饲养区）
 */
export interface AnimalPlay {
    card: CardId;
    from: "hand" | number;
    at?: HexId;
    share?: CardId;
    /**
     * 吸引力、保护点、声望、牌上的能力按什么顺序结算（12-17 22:46，自己挑）：
     * "appeal" | "conservation" | "reputation" | "ability:0"（牌上第几个能力）。没写的按默认顺序排在后面
     */
    order?: string[];
    /**
     * 一样一样点着结算（12-18 00:53）：先结算这一样，剩下的排成 animalEffects 决定，
     * 玩家再一个个点（点一个马上结算；只剩一样自动结算）。和 order 不能一起写
     */
    first?: string;
    /** 动物 -2C II（变体动物 3，M7-5-2）：多付 2 元，+1 吸引力 */
    boost?: boolean;
    /** 用掉"忽略 3 个条件"板块（M7-4）：条件别的办法都补不上、要靠它才能打时，玩家自己决定用不用（12-18 20:26） */
    useTile?: boolean;
}

/** 行动指令带 hypnosis：是回答催眠，用催眠对象的那张卡（M4-5） */
export type Move =
    | { t: "keepCards"; keep: CardId[] }
    /** 建造行动：强度 = 建造卡所在的位置 + 花的 X 标记数。造哪几个（建造 I 只能 1 个），按顺序一个个造 */
    | { t: "build"; x: number; builds: BuildSpec[]; hypnosis?: boolean }
    /**
     * 卡牌行动：强度 = 卡牌卡所在的位置 + X 标记数。先推休息轨 2 格，然后：
     *  - snap：精选，从展示区第 snap 格（0 起）拿 1 张，不看声望。I 面强度 ≥ 5、II 面强度 ≥ 3 才行
     *  - 不精选：I 面从牌库抽，抽完要弃的排成决定；II 面可以先带一批 draw（牌库几张 + 展示区哪几格），
     *    没抽完的排成"继续抽"的决定
     */
    /** snapAlso：精选牌 II 强度 5 精选第 2 张（变体卡牌 3，M7-5-2），两张之间不补展示区 */
    | { t: "cards"; x: number; snap?: number; snapAlso?: number; draw?: DrawBatch; hypnosis?: boolean }
    /**
     * 动物行动：强度 = 动物卡所在的位置 + X 标记数。play 是第一只（不能一只都不打）；
     * 能打两只的，第二只排成决定，打完第一只再选。reputation：II 面强度 ≥ 5 时先 +1 声望（行动一开始，声望范围马上变大）
     */
    /**
     * play 不写：先开始动物行动（动物 II 强度 ≥ 5 的 +1 声望马上拿），要打的动物排成"打一只动物"的决定，
     * 打几只就是这次行动能打几只（12-18 02:08：声望先加上，再按新的声望范围挑展示区的动物）
     */
    | { t: "animals"; x: number; play?: AnimalPlay; reputation?: boolean; hypnosis?: boolean }
    /**
     * 协会行动：强度 = 协会卡所在的位置 + X 标记数。I 面做 1 项任务；II 面做几项不同的任务（任务强度加起来 ≤ 行动强度），
     * 还可以捐 1 次（这次至少做了 1 项任务）。按写的顺序一项项做
     */
    /** pass：果断协 I 强度 5（变体协会 4，M7-5-3）什么都不做，卡挪到 1 号位，再做一个行动（tasks 是空的） */
    | { t: "association"; x: number; tasks: AssociationTask[]; donate?: boolean; pass?: boolean; hypnosis?: boolean }
    /**
     * 赞助商行动：强度 = 赞助商卡的位置 + X 标记数。二选一：
     *  - play：打一张赞助商牌（I 面等级 ≤ 强度、只从手牌；II 面还能从声望范围内的展示区打，
     *    能打好几张，等级加起来 ≤ 强度 + 1，第二张起排成决定）
     *  - breakMoney：推休息标记"强度"那么多格，拿"强度"那么多钱（II 面拿两倍）
     */
    /** extra：变体赞助商卡（M7-5-3）在打牌 / 休息之前做的那一样（交易、卖牌、换牌……，sponsorVariants.ts 的选项） */
    | { t: "sponsors"; x: number; play?: SponsorPlay; breakMoney?: boolean; extra?: string; hypnosis?: boolean }
    /** 手动结算的一步（自己回合里随时能用） */
    | { t: "manual"; op: ManualOp }
    /** X 标记行动：这张行动卡挪到 1 号位，拿 1 个 X 标记 */
    | { t: "xToken"; card: ActionType }
    /** 商业港口（地图 4，M5-6）：港口连上以后，自己回合里随时弃 1 张手牌换 3 元，每回合 1 次 */
    | { t: "harbor"; card: CardId }
    /**
     * 用一块留着的奖励板块（海洋世界，M7-4），自己回合里随时用：
     *  - overtime 加班：task 那项任务上收回 1 个工人
     *  - sponsorMoney 付钱打赞助商：排一个"付钱打赞助商"
     */
    | { t: "tile"; tile: "overtime" | "sponsorMoney"; task?: AssociationTaskType }
    /** 回答一个待决定。choice 的样子看决定的种类 */
    /** 动物 -2C II：对刚打出的动物立即付 2 元换 1 吸引力（每只最多一次） */
    | { t: "boostAnimal" }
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
    | { kind: "playAnimal"; play: AnimalPlay | null }
    /** 升级哪张行动卡 */
    | { kind: "upgradeAction"; card: ActionType }
    /** 拿晚点拿的声望（只有这一个选择） */
    | { kind: "laterReputation" }
    /** 免费的 2 格饲养区放哪；null 是放不下、跳过 */
    | { kind: "freeEnclosure"; hexes: HexId[] | null }
    /** 再打一张赞助商牌；null 是不打了 */
    | { kind: "playSponsor"; play: SponsorPlay | null; breakMoney?: boolean }
    /** 协会 II 接着做：task 是再做一项；task 是 null 时 donate 是捐 1 次（捐完就结束），都没有是不做了 */
    /** takeCard：果断协 II 拿 1 张牌代替捐赠（M7-5-3），拿完就结束 */
    | { kind: "moreAssociation"; task: AssociationTask | null; donate?: boolean; takeCard?: boolean }
    /** 手动结算完了 */
    | { kind: "manualDone" }
    /** 保护点 2 格：upgrade 写升级哪张；不写就是唤醒工人 */
    | { kind: "conservation2"; upgrade?: ActionType }
    /** 保护点 5、8 格：拿第几块板块（0 起）；null 是拿 5 元 */
    | { kind: "conservationTile"; tile: number | null }
    | { kind: "reputationTile"; take: boolean }
    | { kind: "draftPick"; cards: VariantCardId[] }
    | { kind: "placeMultiplier"; card: ActionType }
    | { kind: "takeUniversity"; university: UniversityId | null }
    | { kind: "takePartnerZoo"; continent: ContinentTag | null }
    | { kind: "sponsorForMoney"; play: SponsorPlay | null }
    | { kind: "sponsorExtra"; option: string | null }
    /** 刨挖牌挖完：snap 写精选哪格（0 起），不写是抽牌 */
    | { kind: "cardsChoice"; snap?: number }
    | { kind: "discardFinalScoring"; card: FinalScoringId }
    /** 开局选哪张地图（12-18 11:39） */
    | { kind: "chooseMap"; map: string }
    /**
     * 终局计分：scoringCards 是终局计分卡给的保护点（每张 0~4）；conservation、appeal 是带终局图标的牌给的。
     * 都加到轨道上，不拿轨道上的奖励
     */
    /** 从几张里留哪几张（张数正好是决定里的 keep；能留的不够 keep 张时引擎已经替你留了，不会排这个决定） */
    | { kind: "chooseCards"; cards: CardId[] }
    /** 海洋世界的能力要选的（M7-2）：选哪一样，null 是不做了 / 到此为止 */
    | { kind: "marine"; option: string | null }
    /** 日光浴卖哪几张、育儿袋压哪几张（0 ~ max 张手牌） */
    | { kind: "sellCards"; cards: CardId[] }
    | { kind: "tuckCards"; cards: CardId[] }
    /** 刨挖一次：slot 是弃展示区第几格（0 起）；discard 是弃哪张手牌（再抽一张）；都不写是不挖了 */
    | { kind: "digging"; slot?: number; discard?: CardId }
    /** 捕捉：slot 是拿展示区第几格（0 起）；refill 是先补展示区（canRefill 时）；都不写是展示区空了、不拿 */
    | { kind: "snapCard"; slot?: number; refill?: boolean }
    /**
     * 搬哪几只动物进刚造好的特殊饲养区（0 只就是不搬）。
     * from[i]：cards[i] 搬走后翻哪个标准饲养区回空的那面（那个饲养区的任意一格）；不写、null 是自动挑（12-18 10:50：能翻的不止一个时玩家挑）
     */
    | { kind: "moveIn"; cards: CardId[]; from?: (HexId | null)[] }
    /** 考古学家拿哪种放置奖励；null 是不拿（M5-3） */
    | { kind: "archaeologist"; bonus: MapBonus | null }
    /** 世界动物园协会特别任务标哪种（M5-3） */
    | { kind: "wazaSize"; size: "small" | "large" }
    /** 刚打出的动物接着结算哪一样（12-18 00:53） */
    | { kind: "animalEffect"; item: string }
    /** 休息收入先结算哪一样 */
    | { kind: "incomeEffect"; item: string }
    /** 刚打出的赞助商接着结算哪一样 */
    | { kind: "sponsorEffect"; item: string }
    /** 刚支持的保护项目接着拿哪一样 */
    | { kind: "projectEffect"; item: string }
    /** 姿态、炫耀：放哪种、哪几格；都不写是不放了 */
    | { kind: "placeBuilding"; building?: BuildingType; hexes?: HexId[] }
    /** 执着：拿哪张基础保护项目；null 是不拿 */
    | { kind: "takeBaseProject"; project: CardId | null }
    /** 机灵、推动：哪张卡挪到几号位；card 是 null 是不挪 */
    | { kind: "moveActionCard"; card: ActionType | null; to?: 1 | 5 }
    /** 再做一个行动：不做了（要做就直接发行动指令） */
    | { kind: "extraAction" }
    /** 偷窃、催眠挑谁 */
    | { kind: "pickPlayer"; seat: Seat }
    /** 催眠：不做了（要做就发带 hypnosis 的行动指令） */
    | { kind: "hypnosis" }
    /** 被偷：给钱还是给牌 */
    | { kind: "pilfer"; give: "money" | "card" };

// ---------- 事件（给日志和动画用） ----------

export type GameEvent =
    | { type: "setup"; startSeat: Seat }
    /** 开局选了哪张地图（chooseMaps，12-18 11:39） */
    | { type: "mapChosen"; seat: Seat; map: string }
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
    /** 打出一只动物：从哪来、付了多少钱、住进哪里（at 是那个建筑的一格）；sharedWith：群集动物和这只食草动物住一起，没翻饲养区 */
    | { type: "animalPlayed"; seat: Seat; card: CardId; from: "hand" | number; cost: number; housing: Housing; at?: HexId; sharedWith?: CardId }
    /** 造爬行馆、鸟禽馆时搬进去一只动物；flipped 是翻回空的那个标准饲养区（没有就是 null） */
    | { type: "animalMoved"; seat: Seat; card: CardId; housing: Housing; flipped: HexId[] | null }
    /** 协会任务：放了几个工人 */
    | { type: "associationTask"; seat: Seat; task: AssociationTaskType; workers: number }
    | { type: "partnerZoo"; seat: Seat; continent: ContinentTag }
    | { type: "university"; seat: Seat; university: UniversityId }
    /** 打出一张保护项目牌（放到协会板上方最左边）；discarded 是被挤掉的最右边那张 */
    | { type: "projectPlayed"; seat: Seat; card: CardId; from: "hand" | number; cost: number; discarded: CardId | null }
    /** 支持保护项目：哪一档、拿了左边哪一格的标记 */
    | { type: "projectSupported"; seat: Seat; card: CardId; slot: number; token: number }
    /** 放归野外：放走的动物、吸引力退了多少 */
    | { type: "released"; seat: Seat; card: CardId; appeal: number }
    | { type: "donated"; seat: Seat; cost: number }
    | { type: "upgraded"; seat: Seat; card: ActionType }
    /** 休息时收回工人、补协会板 */
    | { type: "associationReset"; partnerZoos: ContinentTag[]; universities: UniversityId[] }
    | { type: "sponsorPlayed"; seat: Seat; card: CardId; from: "hand" | number; cost: number; building: HexId[] | null }
    /** 赞助商行动推休息标记拿钱 */
    | { type: "sponsorBreak"; seat: Seat; steps: number; money: number }
    /** 动物能力（M4）：哪张牌的哪个能力开始结算了，后面跟着它带来的事件（加吸引力、抽牌……） */
    | { type: "ability"; seat: Seat; card: CardId; keyword: string; value?: number | string; reef?: boolean }
    /** 海洋世界的能力（M7-2）：标示、标示的牌离开展示区、交易、额外换班、砍伐 */
    | { type: "marked"; seat: Seat; card: CardId }
    | { type: "markResolved"; seat: Seat; card: CardId; how: "hand" | "money" | "self"; by?: Seat }
    | { type: "traded"; seat: Seat; dir: "x2money" | "money2x" }
    | { type: "workerReturned"; seat: Seat; task: AssociationTaskType }
    | { type: "buildingRemoved"; seat: Seat; building: BuildingType; hexes: HexId[] }
    /** 海洋科考队（270，M7-3）：派遣（弃掉）动物园里的一张人物赞助商 */
    | { type: "sponsorSentAway"; seat: Seat; card: CardId; by: CardId }
    /** 澳洲会议（269）扩大饲养区；改建（280）挪建筑（M7-3） */
    | { type: "enclosureGrown"; seat: Seat; building: BuildingType; hexes: HexId[]; added: HexId[] }
    | { type: "buildingMoved"; seat: Seat; building: BuildingType; from: HexId[]; hexes: HexId[] }
    /**
     * 从没翻开的基础保护项目里拿了一张进手牌：支配拿的是「灵长类」，大家都知道；执着拿的哪张只有本人看得到（privateTo）
     */
    | { type: "tookBaseProject"; seat: Seat; card: CardId; privateTo?: Seat }
    /**
     * 能力翻开、抽出几张来挑（M4-2）：狩猎翻牌库顶（大家都看得到，privateTo 是 null）；洞察力抽牌库、食腐抽弃牌堆、
     * 抵抗抽终局计分卡（只有本人看得到）
     */
    /** until：从牌库顶一张张翻到要的那张为止（好莱坞山、推销团队、世界动物园协会特别任务）：找到的是最后一张、进手牌，别的进弃牌堆 */
    | { type: "lookedAtCards"; seat: Seat; card: CardId; keyword: string; cards: CardId[]; from: "deck" | "discard" | "finalScoring"; privateTo: Seat | null; until?: { found: boolean; bottom?: boolean; publicFound?: boolean } }
    /** 从翻开、抽出的几张里留了哪几张，别的弃了（终局计分卡放回那叠底下）。privateTo 同上 */
    | { type: "choseCards"; seat: Seat; card: CardId; keyword: string; kept: CardId[]; discarded: CardId[]; finalScoring?: boolean; privateTo: Seat | null }
    /** 日光浴卖了几张手牌（进弃牌堆，只有本人看得到是哪几张；钱在 gain 事件里） */
    | { type: "soldCards"; seat: Seat; cards: CardId[]; privateTo: Seat }
    /** 育儿袋压了几张手牌到这只动物下面（只有本人看得到是哪几张） */
    | { type: "tuckedCards"; seat: Seat; card: CardId; cards: CardId[]; privateTo: Seat }
    /** 世界动物园协会特别任务标了哪种（M5-3） */
    | { type: "wazaMarked"; seat: Seat; size: "small" | "large" }
    /** 用掉赞助商牌上的 1 个标记（全球繁育计划、育种计划当任一图标，M5-3） */
    | { type: "sponsorTokenUsed"; seat: Seat; card: CardId }
    /** 刨挖：弃了展示区第几格的牌（本来就翻开着） */
    | { type: "displayDiscarded"; seat: Seat; slot: number; card: CardId }
    /** 手动结算的一步（抽牌的具体牌在 drewCards 事件里，只有本人看得到） */
    | { type: "manual"; seat: Seat; op: ManualOp }
    /** 拿了一块奖励板块 */
    | { type: "bonusTile"; seat: Seat; tile: BonusTile; space: 5 | 8 | 15 }
    /** 开局轮抽（M7-5）：自己留了哪张（只有自己看得到）；都抽完了每人换上的两张（大家都看得到） */
    | { type: "draftPicked"; seat: Seat; round: number; cards: VariantCardId[]; privateTo: Seat }
    | { type: "draftDone"; variants: VariantCardId[][] }
    /** 用掉留着的奖励板块（海洋世界，M7-4） */
    | { type: "tileUsed"; seat: Seat; tile: KeptTile }
    /** 第一次有人到保护点 10：所有人要弃一张终局计分卡 */
    | { type: "conservation10"; seat: Seat }
    /** 弃了一张终局计分卡：只有本人看得到是哪张 */
    | { type: "finalScoringDiscarded"; seat: Seat; card: FinalScoringId; privateTo: Seat }
    /** 休息收入：吸引力那份、贩售亭那份 */
    /** map：地图带来的收入（主题餐厅、冰淇淋甜品店，M5-7），没有就不写 */
    | { type: "income"; seat: Seat; appeal: number; kiosks: number; map?: number }
    /** 休息进到下一步 / 结束 */
    | { type: "breakStage"; stage: "discard" | "income" | "done" }
    /** 休息。displayDiscarded：展示区第 1、2 格弃掉的牌（本来就翻开着，大家都看过） */
    | { type: "break"; calledBy: Seat; displayDiscarded: CardId[] }
    | { type: "displayRefilled"; cards: (CardId | null)[] }
    /** 补展示区翻出带波浪的牌，展示区最下面那张弃掉（海洋世界，M7-1） */
    | { type: "waveDiscarded"; card: CardId }
    | { type: "xTokenAction"; seat: Seat; card: ActionType }
    /** 机灵、推动挪了一张行动卡（M4-4） */
    | { type: "actionCardMoved"; seat: Seat; card: ActionType; to: 1 | 5; why: string }
    /** 毒液、缠绕：seat 的这几张卡上放了标记（M4-5） */
    | { type: "tokensPlaced"; seat: Seat; kind: "venom" | "constriction"; cards: ActionType[]; why: string }
    /** 回合结束付毒液的 2 元（M4-5） */
    | { type: "venomPaid"; seat: Seat; amount: number }
    /** 被偷了（M4-5）：钱，或者一张牌（只有两个人看得到是哪张） */
    | { type: "pilfered"; from: Seat; to: Seat; money?: number; card?: CardId; why: string }
    /** 催眠：用了 target 的这张卡（M4-5） */
    | { type: "hypnotized"; seat: Seat; target: Seat; card: ActionType }
    /** 双重：一张行动卡上放了倍数标记（M4-4；奖励板块给的也写这个） */
    | { type: "multiplierPlaced"; seat: Seat; card: ActionType; why: string }
    /** 游戏进入结束：seat 的两个标记到了同一段或者交叉了。lastTurns 是还要走最后一回合的人 */
    | { type: "gameEndTriggered"; seat: Seat; during: "turn" | "break"; lastTurns: Seat[] }
    /** 终局计分（M5-5 自动算）：每一项、一共加了几个保护点、几个吸引力 */
    | { type: "finalScore"; seat: Seat; items: FinalScoreItem[]; conservation: number; appeal: number }
    /** 打完了 */
    | { type: "gameEnded"; result: GameResult }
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
    | "harbor-not-connected"
    | "harbor-used"
    | "not-an-animal"
    | "not-water"
    | "not-a-sponsor"
    | "condition-not-met"
    | "wrong-enclosure"
    | "enclosure-occupied"
    | "enclosure-too-small"
    | "enclosure-full"
    | "needs-rock"
    | "needs-water"
    | "cannot-move-animal"
    | "cannot-share"
    | "same-task-twice"
    | "too-many-tasks"
    | "task-too-strong"
    | "no-workers"
    | "task-full"
    | "not-available"
    | "already-have"
    | "too-many-partner-zoos"
    | "too-many-universities"
    | "needs-association-ii"
    | "not-a-project"
    | "slot-taken"
    | "already-supported"
    | "condition-not-met-project"
    | "token-taken"
    | "no-donation-without-task"
    | "already-upgraded"
    | "wrong-building"
    | "not-a-sponsor"
    | "level-too-high"
    | "wrong-amount"
    | "not-your-decision"
    // 撤销（M3-1，validateUndo）
    | "nothing-to-undo"
    | "not-your-step"
    | "reveals-info"
    /** 倍数标记做好几次：X 标记只能加在其中一次上（M4-4） */
    | "x-once"
    /** 毒液要付 2 元，钱不够：撤销换一个行动（M4-5） */
    | "venom-unpaid"
    /** 缠绕让强度不到 1：多花 X 标记（M4-5） */
    | "too-weak"
    /** 弃了终局计分卡，不能反悔（12-17 22:13） */
    | "irreversible";

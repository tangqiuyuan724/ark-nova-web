// 规则里的固定数字。出处写在每一项后面（规则书 = rules/Arche_Nova_Rules_EN_Low_2022_01.pdf）。
import type { ActionType, PlayerCount } from "./types.js";

/** 每人起始的钱（规则书第 5 页 D） */
export const START_MONEY = 25;
/** 开局发几张、留几张（规则书第 5 页 F） */
export const START_DEAL = 8;
export const START_KEEP = 4;
/** 开局发几张终局计分卡（规则书第 5 页 E），终局前两张里弃一张 */
export const FINAL_SCORING_DEAL = 2;
/** 展示区几格（规则书第 4 页 3） */
export const DISPLAY_SIZE = 6;
/** 协会工人：一共 4 个，开局 1 个能用（规则书第 5 页 C3） */
export const WORKERS_TOTAL = 4;
export const WORKERS_ACTIVE_AT_START = 1;
/** X 标记最多几个（规则书第 8、18 页） */
export const MAX_X_TOKENS = 5;
/** 声望轨的起点、不升级卡牌时的上限、终点（规则书第 9 页） */
export const REPUTATION_START = 1;
export const REPUTATION_CAP_WITHOUT_CARDS_II = 9;
export const REPUTATION_MAX = 15;
/** 保护点起点 */
export const CONSERVATION_START = 0;

/** 休息标记从起点到终点要走几格（规则书第 4~5 页的版图图上数的） */
export const BREAK_TRACK_LENGTH: Record<PlayerCount, number> = { 2: 9, 3: 12, 4: 15 };

/** 协会板下方翻开几张基础保护项目（规则书第 4 页 5b） */
export const BASE_PROJECTS_SHOWN: Record<PlayerCount, number> = { 2: 3, 3: 3, 4: 4 };

/** 五张行动卡。开局动物放 1 号位，其余四张随机（规则书第 4 页 B） */
export const ACTION_TYPES: readonly ActionType[] = ["animals", "cards", "build", "association", "sponsors"];
export const FIRST_SLOT_ACTION: ActionType = "animals";

/** 吸引力按座次的起点：先手 0，第二位 1……（规则书第 5 页 C1） */
export const START_APPEAL_BY_ORDER = [0, 1, 2, 3] as const;

/** 卡牌行动：强度 1~5（5 以上按 5）抽几张、弃几张（基础行动卡的图） */
export const CARDS_I_DRAW = [1, 1, 2, 2, 3] as const;
export const CARDS_I_DISCARD = [1, 0, 1, 0, 1] as const;
export const CARDS_II_DRAW = [1, 2, 2, 3, 4] as const;
export const CARDS_II_DISCARD = [0, 1, 0, 1, 1] as const;
/** 精选要多少强度：I 面 5，II 面 3（规则书第 9 页） */
export const SNAP_MIN_I = 5;
export const SNAP_MIN_II = 3;
/** 卡牌行动先推休息轨几格（规则书第 9 页） */
export const CARDS_BREAK_STEPS = 2;
/** 叫休息的人拿几个 X 标记（规则书第 7 页 The Break Track） */
export const BREAK_CALLER_X_TOKENS = 1;
/** 休息时展示区弃掉前几格（规则书第 18 页） */
export const BREAK_DISPLAY_DISCARD = 2;

/** 动物行动：强度 1~5（5 以上按 5）最多打几只（基础行动卡的图） */
export const ANIMALS_I_COUNT = [0, 1, 1, 1, 2] as const;
export const ANIMALS_II_COUNT = [1, 1, 2, 2, 2] as const;
/** 动物 II 强度 ≥ 5 时可以先 +1 声望（规则书第 13 页） */
export const ANIMALS_II_REPUTATION_MIN = 5;
/** 伙伴动物园：动物牌上每个同大洲图标便宜几元（规则书第 11 页、官方 FAQ） */
export const PARTNER_ZOO_DISCOUNT = 3;

/** 协会任务要多少强度（协会板图） */
export const TASK_STRENGTH = { reputation: 2, partnerZoo: 3, university: 4, project: 5 } as const;
/** 声望任务 +2 声望 */
export const REPUTATION_TASK = 2;
/** 伙伴动物园最多几个；第几个起要协会 II（第 3 个，下标 2） */
export const MAX_PARTNER_ZOOS = 4;
export const PARTNER_ZOO_NEEDS_II_FROM = 2;
/** 协会板上方最多几张保护项目（规则书第 15 页） */
export const MAX_PROJECTS_ABOVE: Record<PlayerCount, number> = { 2: 2, 3: 3, 4: 4 };
/**
 * 捐赠：一格一格从便宜的往上（协会板图），之后每次 12 元。每次 +1 保护点。
 * 2 人局挡住左边一列的 5、7、10（规则书第 4 页 5c），剩 2、5、7、10
 */
export const DONATION_COSTS: Record<PlayerCount, readonly number[]> = {
    2: [2, 5, 7, 10],
    3: [2, 5, 5, 7, 7, 10, 10],
    4: [2, 5, 5, 7, 7, 10, 10],
};
export const DONATION_AFTER = 12;
/** 放归野外的项目：打出这张牌的人 +1 声望（卡面右下角） */
export const RELEASE_PLAY_REPUTATION = 1;
/** 放归野外三档要的标准饲养区大小：≥4、=3、≤2（卡面） */
export const RELEASE_SIZE = [
    (n: number) => n >= 4,
    (n: number) => n === 3,
    (n: number) => n <= 2,
] as const;
/** 手牌上限：3，有那所大学 5（规则书第 18 页，M1-7 用） */
export const HAND_LIMIT = 3;
export const HAND_LIMIT_UNIVERSITY = 5;

/** 基础版 9 块奖励板块（你 12-17 确认的；5 元、唤醒工人、升级是轨道上固定的奖励，不是板块） */
export const BONUS_TILES = ["reputation2", "xToken3", "enclosure3", "draw3", "money10", "multiplier", "university", "partnerZoo", "sponsorMoney"] as const;
/** 海洋世界多的 6 块（M7-4）：开了海洋世界 15 块一起洗 */
export const MARINE_BONUS_TILES = ["adapt3", "posture3", "snapHand", "ignore3", "baseIcon", "overtime"] as const;

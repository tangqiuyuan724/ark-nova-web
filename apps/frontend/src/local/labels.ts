// 界面上用到的中文名字。牌名、效果用 E神的 zh-CN（i18n.ts），其余的（建筑、大洲、规则错误……）写在这里。
// 用 Record<某个类型, string> 写：引擎加了新的编号，这里会报类型错误，不会漏。
import { draftName } from "./actionArt";
import {
    animalById,
    END_GAMES,
    MAP_SOURCE_CARD,
    projectById,
    sponsorById,
    type ActionType,
    type BonusTile,
    type BuildingType,
    type ContinentTag,
    type Decision,
    type Housing,
    type MapBonus,
    type Phase,
    type RuleError,
    type Tag,
    type UniversityId,
} from "@ark/engine";

import i18n from "../i18n";

export const ACTION_LABEL: Record<ActionType, string> = {
    animals: "动物",
    cards: "卡牌",
    build: "建造",
    association: "协会",
    sponsors: "赞助商",
};

export const CONTINENT_LABEL: Record<ContinentTag, string> = {
    africa: "非洲",
    americas: "美洲",
    asia: "亚洲",
    australia: "澳洲",
    europe: "欧洲",
};

export const UNIVERSITY_LABEL: Record<UniversityId, string> = {
    handLimit: "手牌上限 5 + 1 声望的大学",
    science2: "2 个科研图标的大学",
    science1reputation2: "1 个科研图标 + 2 声望的大学",
    // 海洋世界的新大学（M7-4）
    marinePredator: "新大学（食肉）",
    marineHerbivore: "新大学（食草）",
    marineBird: "新大学（鸟）",
    marineReptile: "新大学（爬行）",
    marinePrimate: "新大学（灵长）",
    marineSeaAnimal: "新大学（海洋）",
};

export const BONUS_TILE_LABEL: Record<BonusTile, string> = {
    reputation2: "声望 +2",
    xToken3: "3 个 X 标记",
    enclosure3: "免费 3 格饲养区",
    draw3: "拿 3 张牌",
    money10: "10 元",
    multiplier: "倍数标记",
    university: "拿一所大学",
    partnerZoo: "拿一个伙伴动物园",
    sponsorMoney: "付钱打赞助商",
    adapt3: "适应 3：抽 3 张终局计分卡再弃 3 张",
    posture3: "姿态 3：免费放 3 个贩售亭 / 休憩亭",
    snapHand: "精选 1 张，手牌上限 +1",
    ignore3: "打动物时最多少 3 个条件（留着用一次）",
    baseIcon: "支持基础保护项目时当 1 个图标（留着用一次）",
    overtime: "加班：收回 1 个协会工人（留着用一次）",
};

/** 奖励板块的图（public/img/project-bonuses/） */
export const BONUS_TILE_IMG: Record<BonusTile, string> = {
    reputation2: "reputation-2",
    xToken3: "x-3",
    enclosure3: "build-size-3",
    draw3: "draw-3",
    money10: "money-10",
    multiplier: "double-token",
    university: "university",
    partnerZoo: "partner-zoo",
    sponsorMoney: "sponsor-money",
    adapt3: "adaptation-3",
    posture3: "posture-3",
    snapHand: "snap-and-hand-limit-plus-1",
    ignore3: "ignore-3-requirements",
    baseIcon: "base-project-icon-plus-1",
    overtime: "overtime",
};

/** 保护项目条件里的图标（项目牌的 tag） */
export function tagLabel(tag: Tag): string {
    const special: Record<string, string> = {
        "all-animals": "不同的动物类别",
        "all-continents": "不同的大洲",
        "animal-size-2": "≤ 2 格的动物",
        "animal-size-4": "≥ 4 格的动物",
        bird: "鸟类",
        herbivore: "食草动物",
        predator: "捕食者",
        primate: "灵长类",
        reptile: "爬行动物",
        rock: "岩石",
        science: "科研",
        seaAnimal: "海洋动物",
        water: "水",
    };
    return special[tag] ?? CONTINENT_LABEL[tag as ContinentTag] ?? tag;
}

export const MAP_BONUS_LABEL: Record<MapBonus, string> = {
    money5: "5 元",
    money10: "10 元",
    money12: "12 元",
    xToken: "1 个 X 标记",
    xToken3: "3 个 X 标记",
    reputation2: "声望 +2",
    conservation1: "+1 保护点",
    conservation2: "+2 保护点",
    worker: "唤醒一个工人",
    upgrade: "升级一张行动卡",
    cardInRange: "抽 1 张（牌库，或声望范围内的展示区）",
    displayCard: "从展示区任意拿 1 张",
    enclosure2: "免费 2 格饲养区",
    money2: "2 元",
    reputation1: "声望 +1",
    clever: "挪一张行动卡到第 1 格",
    partnerZoo: "拿一个伙伴动物园",
    university: "拿一所大学",
    multiplier: "放一个乘数标记",
    sponsorByLevel: "付等级的钱打 1 张赞助商",
    extraAction: "再做一个行动",
    specialEnclosure: "免费造爬行馆或鸟禽馆",
    clever2: "机灵两次",
    pouch2: "育儿袋 2：最多 2 张手牌压到地图下面",
};

export const HOUSING_LABEL: Record<Housing, string> = {
    standard: "标准饲养区",
    pettingZoo: "萌宠园",
    reptileHouse: "爬行馆",
    largeBirdAviary: "鸟禽馆",
    smallAquarium: "小水族馆",
    largeAquarium: "大水族馆",
    unique279: "海底隧道",
};

export const PHASE_LABEL: Record<Phase, string> = {
    setup: "开局选牌",
    actions: "行动",
    break: "休息",
    finalScoring: "终局计分",
    ended: "打完了",
};

const BASIC_BUILDING_LABEL: Record<Exclude<BuildingType, `unique${number}`>, string> = {
    kiosk: "贩售亭",
    pavilion: "休憩亭",
    enclosure1: "1 格饲养区",
    enclosure2: "2 格饲养区",
    enclosure3: "3 格饲养区",
    enclosure4: "4 格饲养区",
    enclosure5: "5 格饲养区",
    pettingZoo: "萌宠园",
    reptileHouse: "爬行馆",
    largeBirdAviary: "鸟禽馆",
    smallAquarium: "小水族馆",
    largeAquarium: "大水族馆",
};

/** 建筑的名字；独特建筑用那张赞助商牌的名字 */
export function buildingLabel(type: BuildingType): string {
    if (type.startsWith("unique")) return cardName(type.slice("unique".length));
    return BASIC_BUILDING_LABEL[type as keyof typeof BASIC_BUILDING_LABEL];
}

/** 动物、赞助商、保护项目的中文名（编号认不出就原样返回） */
export function cardName(id: string): string {
    if (id === MAP_SOURCE_CARD) return "地图奖励";
    // 变体行动卡上的能力（M7-5-2）："V:cards_2" → 刨挖牌
    if (id.startsWith("V:")) return draftName(id.slice(2));
    const card = animalById(id) ?? sponsorById(id) ?? projectById(id);
    return card ? i18n.t(card.nameKey) : id;
}

/** 终局计分卡的中文名 */
export function finalScoringName(id: string): string {
    const card = END_GAMES.find((e) => e.id === id);
    return card ? i18n.t(card.name) : id;
}

/** 要选的决定，一句话说清楚要选什么 */
export const DECISION_LABEL: Record<Decision["kind"], string> = {
    chooseMap: "选地图",
    draftPick: "挑变体行动卡",
    sponsorExtra: "赞助商卡上的另一样（可以不做）",
    cardsChoice: "刨挖完：抽牌还是精选",
    keepCards: "从发的 8 张里留 4 张",
    takeFromDisplay: "从展示区拿 1 张",
    drawCards: "抽牌（牌库或声望范围内）",
    discardCards: "弃牌",
    playAnimal: "再打一只动物",
    upgradeAction: "升级一张行动卡",
    laterReputation: "拿声望",
    freeEnclosure: "放一个免费的饲养区",
    playSponsor: "再打一张赞助商牌",
    moreAssociation: "接着做协会",
    conservation2: "保护点 2 格：升级行动卡或者唤醒工人",
    conservationTile: "保护点奖励：5 元或者一块奖励板块",
    reputationTile: "声望 15 格：拿那块奖励板块，或者 +1 吸引力",
    placeMultiplier: "把倍数标记放在一张行动卡上",
    takeUniversity: "拿一所大学",
    takePartnerZoo: "拿一个伙伴动物园",
    sponsorForMoney: "付钱打一张赞助商牌",
    discardFinalScoring: "弃一张终局计分卡",
    manual: "手动结算这张牌的效果",
    chooseCards: "从几张里留几张",
    sellCards: "日光浴：卖手牌",
    tuckCards: "育儿袋：压手牌",
    digging: "刨挖",
    snapCard: "捕捉：从展示区拿",
    takeBaseProject: "执着：拿一张基础保护项目",
    placeBuilding: "免费放建筑",
    moveIn: "把动物搬进刚造好的特殊饲养区",
    archaeologist: "考古学家：再拿一个放置奖励",
    wazaSize: "世界动物园协会特别任务：标小型还是大型",
    animalEffects: "刚打出的动物：接着结算哪一样",
    incomeEffects: "休息收入：先结算哪一样",
    sponsorEffects: "刚打出的赞助商：接着结算哪一样",
    projectEffects: "刚支持的保护项目：接着拿哪一样",
    moveActionCard: "挪一张行动卡",
    extraAction: "再做一个行动",
    pickPlayer: "挑一个人",
    hypnosis: "催眠：用别人的一张卡做行动",
    marine: "海洋世界的能力：选一样",
    pilfer: "被偷：给钱还是给牌",
};

/** 引擎拒绝一条指令的原因 */
export const RULE_ERROR_TEXT: Record<RuleError, string> = {
    "game-over": "这局已经打完了",
    "wrong-phase": "现在不是做这个的时候",
    "not-your-turn": "还没轮到你",
    "no-such-decision": "没有这个待决定",
    "wrong-count": "张数不对",
    "not-in-options": "不在可选的牌里",
    "duplicate-card": "同一张牌选了两次",
    "already-acted": "这回合已经做过主行动了",
    "not-acted": "还没做主行动，不能结束回合",
    "decision-pending": "还有没做完的决定",
    "too-many-x": "X 标记不够",
    "x-full": "X 标记已经有 5 个了",
    "nothing-to-do": "什么都没做",
    "too-many-buildings": "建造 I 只能造一个",
    "same-building-twice": "同一种建筑这次只能造一个",
    "too-big": "格数超过了行动强度",
    "not-enough-money": "钱不够",
    "needs-build-ii": "要建造 II",
    "unique-building": "这种建筑一个动物园只能有一个",
    "bad-shape": "形状不对",
    "off-map": "出了地图",
    "not-land": "不能盖在岩石、水上",
    "not-water": "只能放在水域格上",
    "covered": "那里已经有建筑了",
    "build-ii-space": "这格要建造 II 才能盖",
    "not-adjacent": "要贴着已有的建筑",
    "not-on-border": "第一个建筑要碰到地图边",
    "kiosk-too-close": "贩售亭之间至少隔 2 格",
    "wrong-choice": "这个选择不对",
    "out-of-range": "不在声望范围内",
    "empty-slot": "那一格是空的",
    "snap-too-weak": "强度不够，不能精选",
    "not-upgraded": "这张行动卡还没升级",
    "wrong-draw-count": "抽的张数不对",
    "not-in-hand": "手上没有这张",
    "not-an-animal": "这不是动物牌",
    "condition-not-met": "不满足打出条件",
    "wrong-enclosure": "这个饲养区住不了这只动物",
    "enclosure-occupied": "这个饲养区已经有动物了",
    "enclosure-too-small": "饲养区太小",
    "enclosure-full": "这个饲养区满了",
    "needs-rock": "饲养区要挨着岩石",
    "needs-water": "饲养区要挨着水",
    "cannot-move-animal": "这只动物搬不进去",
    "cannot-share": "不能和这只住一起（要群集动物，那只要是食草动物、要的饲养区够大）",
    "same-task-twice": "同一项任务这次只能做一次",
    "too-many-tasks": "协会 I 只能做一项任务",
    "task-too-strong": "任务强度超过了行动强度",
    "no-workers": "没有能用的工人",
    "task-full": "这项任务上的工人满了",
    "not-available": "板上没有这个",
    "already-have": "已经有了",
    "too-many-universities": "放大学的格子满了",
    "too-many-partner-zoos": "伙伴动物园太多了",
    "needs-association-ii": "要协会 II",
    "not-a-project": "这不是保护项目牌",
    "slot-taken": "这一档已经有人支持了",
    "already-supported": "这个项目你已经支持过了",
    "condition-not-met-project": "不满足这一档的条件",
    "token-taken": "地图左边这个标记已经拿走了",
    "no-donation-without-task": "要先做一项任务才能捐",
    "already-upgraded": "这张行动卡已经升级了",
    "wrong-building": "这里不能放这个建筑",
    "not-a-sponsor": "这不是赞助商牌",
    "level-too-high": "等级超过了行动强度",
    "wrong-amount": "数目不对",
    "not-your-decision": "这不是你的决定",
    "nothing-to-undo": "还没有能撤销的",
    "not-your-step": "最后一步不是你走的，撤销不了",
    "reveals-info": "这一步翻出了新的牌（抽牌、补展示区），撤销不了",
    irreversible: "这一步弃了终局计分卡，或者让保护点到了 10，撤销不了",
    "x-once": "倍数标记做好几次时，X 标记只能加在其中一次上",
    "venom-unpaid": "毒液要付 2 元，钱不够，撤销换一个行动",
    "too-weak": "缠绕让强度不到 1，多花 X 标记",
    "harbor-not-connected": "港口还没连上",
    "harbor-used": "这回合用过港口了",
};

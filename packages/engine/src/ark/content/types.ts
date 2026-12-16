// 卡牌数据的类型。数据本身在 data/*.json，由 tools/data/convert-ender.ts 从 E神的查卡站仓库转出来（见 data/SOURCE.md）。
// 字段名沿用 E神的写法，卡面组件（apps/frontend/src/ender）直接认这些字段。

/** 出处 */
export type CardSource = "Base" | "Marine World" | "Promo" | "Fan Made" | "Alternative" | "Beginner";

/** 动物类目 */
export type AnimalTag = "bird" | "predator" | "reptile" | "herbivore" | "primate" | "pet" | "bear" | "seaAnimal";
/** 大洲 */
export type ContinentTag = "africa" | "americas" | "asia" | "australia" | "europe";
/** 其他图标和条件（打出条件里会出现行动卡等级、声望等） */
export type OtherTag =
    | "science"
    | "rock"
    | "water"
    | "appeal"
    | "reputation"
    | "reputation_3"
    | "Partner Zoo"
    | "university"
    | "kiosk"
    | "animalsI"
    | "animalsII"
    | "buildI"
    | "buildII"
    | "cardsI"
    | "cardsII"
    | "sponsorsI"
    | "sponsorsII"
    | "associationI"
    | "associationII"
    | "workerI"
    | "workerII"
    | "upgrade"
    | "animal-size-4"
    | "animal-size-2"
    | "all-animals"
    | "all-continents";
export type Tag = AnimalTag | ContinentTag | OtherTag;

export type SpecialEnclosureType = "Petting Zoo" | "Large Bird Aviary" | "Reptile House" | "Aquarium";

export interface SpecialEnclosure {
    type: SpecialEnclosureType;
    size: number;
}

/** 能力：关键词 + 数值。keyword 是 E神 KeyWord 类上的静态属性名，比如 "SPRINT" */
export interface Ability {
    keyword: string;
    value?: string | number;
}

/** 效果文字。effectDesc 是 zh-CN 文案里的键，比如 "sponsors.s201_desc1" */
export interface Effect {
    effectType: "passive" | "immediate" | "income" | "endgame" | "conservation";
    effectDesc: string;
    /** 以下只给卡面用 */
    display?: boolean;
    fontSize?: string;
    start?: number;
    end?: number;
}

interface CardBase {
    id: string;
    /** 英文名（E神的写法，全大写） */
    name: string;
    /** 中文名去 zh-CN 文案里查这个键 */
    nameKey: string;
    source: CardSource;
}

export interface AnimalCard extends CardBase {
    /** 插画文件名，比如 A401_Cheetah（/img/animals/A401_Cheetah.jpg） */
    imageKey?: string;
    latinName?: string;
    endangeredCategory?: string;
    image?: string;
    directUseImage?: boolean;
    size: number;
    rock?: number;
    water?: number;
    electrical?: number;
    price: number;
    requirements?: Tag[];
    tags: Tag[];
    canBeInStandardEnclosure?: boolean;
    specialEnclosures?: SpecialEnclosure[];
    abilities?: Ability[];
    description?: string;
    /** 海洋世界：礁栖效果 */
    reefDwellerEffect?: Ability[];
    /** 海洋世界：波浪图标 */
    wave?: boolean;
    reputation?: number;
    appeal?: number;
    conservationPoint?: number;
}

export interface SponsorCard extends CardBase {
    imageKey?: string;
    image?: string;
    directUseImage?: boolean;
    /** 等级（打出时要的赞助行动强度） */
    strength: number;
    rock?: number;
    water?: number;
    requirements?: Tag[];
    tags: Tag[];
    effects?: Effect[];
    reputation?: number;
    appeal?: number;
    conservationPoint?: number;
    /** 人物赞助商 */
    type?: "HUMAN" | "NORMAL";
}

export interface ProjectBonus {
    bonusType: "Conservation Point" | "Reputation";
    bonusRequirement?: Tag | "release";
    bonusDesc?: string;
    bonusValue: number;
}

export interface ProjectSlot {
    position: 1 | 2 | 3;
    bonuses: ProjectBonus[];
    indicator?: number;
}

export interface ProjectCard extends CardBase {
    type: "Base" | "Normal" | "Release" | "Breed" | "Marine" | "Fan Made";
    image?: string;
    directUseImage?: boolean;
    tag: Tag;
    slots: ProjectSlot[];
    placeBonuses: ProjectBonus[];
    description: Effect;
}

export interface EndGameScore {
    requirement: number | string;
    conservationPoint: number;
}

export interface EndGameIcon {
    iconName: string;
    params?: Record<string, unknown>;
}

export interface EndGameCard {
    id: string;
    name: string;
    image: string;
    description: Effect;
    topIcon: EndGameIcon;
    bottomIcon: EndGameIcon;
    scoreArray: EndGameScore[];
    originalArray?: EndGameScore[];
    source: CardSource;
}

export interface MapBoard {
    id: string;
    /** zh-CN 文案里的键 */
    name: string;
    /** 图片文件名：/img/maps/<image>.jpg */
    image: string;
    cardSource: CardSource;
    /** 特殊规则，zh-CN 文案里的键 */
    description: string[];
}

export type ActionCategory = "animals" | "association" | "build" | "cards" | "sponsors";

/** 行动卡（一面一张图）。isBase 是基础版的五张，其余是海洋世界的变体 */
export interface ActionCard {
    id: string;
    category: ActionCategory;
    level: 1 | 2;
    variant: number;
    name: string;
    image: string;
    isBase?: boolean;
}

/** 行动卡的说明文字（文案键） */
export interface ActionCardText {
    id: string;
    category: ActionCategory;
    variant: number;
    nameKey: string;
    level1Keys: string[];
    level2Keys: string[];
}

/** 能力关键词 */
export interface KeywordInfo {
    id: string;
    /** zh-CN 文案里的键；说明文字里的 {} 换成能力的数值 */
    descriptionKey: string;
}

// 动物能力的中文名（E神 zh-CN 文案里的叫法），日志、手动结算的提示用。基础版 44 个 + 推广牌水豚的水亲和；
// 海洋世界的 M7-2 加在最后。
export const ABILITY_NAME: Record<string, string> = {
    PETTING_ZOO_ANIMAL: "萌宠动物",
    SPRINT: "疾跑",
    // 不是动物能力、借用这张表写名字的（M5-7、M5-7-1）
    HOLLYWOOD: "好莱坞山",
    PROMOTION_TEAM: "推销团队",
    PACK: "群居",
    ICONIC_ANIMAL: "标志性动物",
    INVENTIVE: "创造力",
    INVENTIVE_BEAR: "创造力",
    INVENTIVE_PRIMARY: "创造力",
    JUMPING: "跳跃",
    FULL_THROATED: "呼唤",
    SPONSOR_MAGNET: "招商",
    DOMINANCE: "支配",
    WATER_AFFINITY: "水亲和",
    SUN_BATHING: "日光浴",
    SCAVENGING: "食腐",
    HUNTER: "狩猎",
    POUCH: "育儿袋",
    DIGGING: "刨挖",
    SNAPPING_1: "捕捉 1",
    SNAPPING_2: "捕捉 2",
    PERCEPTION_4: "洞察力 4",
    RESISTANCE: "抵抗",
    ASSERTION: "执着",
    POSTURING: "姿态",
    PEACOCKING: "炫耀",
    FLOCK_ANIMAL: "群集动物",
    CLEVER: "机灵",
    BOOST_ASSOCIATION: "推动：协会",
    BOOST_BUILDING: "推动：建造",
    BOOST_CARD: "推动：卡牌",
    BOOST_SPONSORS: "推动：赞助商",
    BOOST_ANIMAL: "推动：动物",
    MULTIPLIER_ASSOCIATION: "双重：协会",
    MULTIPLIER_BUILDING: "双重：建造",
    MULTIPLIER_CARD: "双重：卡牌",
    MULTIPLIER_SPONSORS: "双重：赞助商",
    ACTION_ASSOCIATION: "行动：协会",
    ACTION_BUILDING: "行动：建造",
    ACTION_CARDS: "行动：卡牌",
    ACTION_SPONSORS: "行动：赞助商",
    DETERMINATION: "果断",
    MAP_EXTRA_ACTION: "再做一个行动", // 地图 3 左边的「↻ 行动卡」（M5-6）
    MAP_ICE_CREAM: "冰淇淋甜品店", // 地图 7：盖住印的贩售亭，免费放一个贩售亭（12-18 17:11）
    PILFERING_1: "偷窃 1",
    PILFERING_2: "偷窃 2",
    VENOM: "毒液",
    CONSTRICTION: "缠绕",
    HYPNOSIS: "催眠",
    // 赞助商牌被动效果借用能力的那套决定（M5-2）时的叫法
    PERCEPTION_2: "洞察力 2",
    FREE_KIOSK: "免费建贩售亭",
    FREE_ENCLOSURE_1: "免费建 1 格饲养区",
    FREE_PAVILION: "免费建休憩亭",
    OKAPI: "付钱打赞助商",
    NEW_ICONS: "新图标",
    FREE_ENCLOSURE_5: "免费放 5 格饲养区",
    WAZA: "世界动物园协会特别任务",
    // 海洋世界（M7-2）：动物能力
    MARK: "标示",
    TRADE: "交易",
    SYMBIOSIS: "共生",
    HELPFUL: "助益",
    GLIDE: "滑翔",
    SHARK_ATTACK: "鲨鱼袭击",
    CAMOUFLAGE: "伪装",
    SCUBA_DIVE: "蛙潜",
    MARKETING: "营销",
    ADAPT: "适应",
    MONKEY_GANG: "猴子帮",
    SEA_ANIMAL_MAGNET: "海洋魅力",
    EXTRA_SHIFT: "加班",
    CUT_DOWN: "削减",
    // 珊瑚礁效果里不是动物能力的
    APPEAL: "吸引力",
    REPUTATION: "声望",
    CONSERVATION_POINT: "保护点",
    REEF_MONEY: "钱",
    TAKE_CARD_IN_RANGE: "声望范围内拿 1 张",
    // 海洋世界的赞助商借用这套决定的（M7-3）
    EXPEDITION: "考察或蛙潜 3",
    DONATE: "捐赠",
    HORSE_WHISPERER: "从弃牌堆找萌宠",
    ENLARGE: "扩大饲养区",
    RECONSTRUCT: "挪建筑",
    GARDENER: "免费放休憩亭",
    FREE_ENCLOSURE_3: "免费放 3 格饲养区",
};

/** 一个能力的中文名，带上牌上印的数（"疾跑 3"、"标志性动物：欧洲"）；不认识的关键词原样返回 */
export function abilityLabel(keyword: string, value?: number | string): string {
    const name = ABILITY_NAME[keyword] ?? keyword;
    if (value === undefined || value === "") return name;
    if (typeof value === "number") return /\d$/.test(name) ? name : `${name} ${value}`;
    return `${name}：${CONTINENT_NAME[value.toLowerCase()] ?? value}`;
}

const CONTINENT_NAME: Record<string, string> = { africa: "非洲", americas: "美洲", asia: "亚洲", australia: "大洋洲", europe: "欧洲" };

// 改规则的赞助商（M5-3）：这些牌不在某个时机"做"什么，而是改了别处的规则。规则写在各自的地方（association.ts、
// build.ts、zoo.ts、animals.ts、projects.ts、interaction.ts……），这里放共用的判断和数字，方便查是哪张牌。
//  203 兽医：协会做保护项目只要强度 4
//  215 全球繁育计划、218 育种计划：牌上的标记，支持基础保护项目时拿掉 1 个当任一图标（一次 1 个）
//  217 工程师：建造时可以多造 1 个和这次造的某个一样的建筑（特殊饲养区除外），照常付钱，不占强度
//  219 综合研究员：能盖水域、岩石格；忽略水域、岩石的要求
//  221 考古学家：盖到地图边上格子的放置奖励时，再拿 1 个别的没盖住的放置奖励
//  224 迁徙记录：支持放归野外 +1 保护点；放归野外项目能支持好几次
//  225 检疫实验室：毒液、缠绕、催眠、偷窃对你无效
//  227 世界动物园协会特别任务：标了小型就不能打大型，标了大型就不能打小型；打标的那种 +2 / +4 吸引力
//  228 世界动物园协会小型动物计划：一次动物行动只打了小型动物，可以从手牌再打 1 只小型动物，然后从展示区拿 1 张小型动物
//  229 小型动物专家：小型动物便宜 3 元；230 大型动物专家：大型动物便宜 4 元
//  241 水文学家 / 242 地质学家：每盖 1 格挨着水域 / 岩石的格子 1 元
//  262 探险家：每拿到一种动物园里还没有的大洲、类目图标 +1 吸引力、2 元
//  263 世界动物园协会大型动物计划：打大型动物时可以忽略 1 个条件
import type { AnimalCard } from "../../content/index.js";
import type { PlayerState } from "../../types.js";

export const owns = (p: PlayerState, id: string) => p.sponsors.includes(id);

/** 小型 / 大型动物（规则书：≤ 2 格是小型，≥ 4 格是大型） */
export const isSmall = (a: AnimalCard) => a.size <= 2;
export const isLarge = (a: AnimalCard) => a.size >= 4;

/** 兽医：做保护项目要的强度 */
export const VETERINARIAN_PROJECT_STRENGTH = 4;
/** 小型 / 大型动物专家便宜多少 */
export const SMALL_ANIMAL_DISCOUNT = 3;
export const LARGE_ANIMAL_DISCOUNT = 4;
/** 迁徙记录：支持放归野外多拿几个保护点 */
export const MIGRATION_CP = 1;
/** 世界动物园协会特别任务：打标的那种多拿几点吸引力 */
export const WAZA_APPEAL = { small: 2, large: 4 } as const;
/** 全球繁育计划、育种计划：能当任一图标用的标记 */
export const WILDCARD_SPONSORS = ["215", "218"] as const;

/** 打这只动物能少几个条件：世界动物园协会大型动物计划（大型）1 个 */
export function conditionSkips(p: PlayerState, a: AnimalCard): number {
    return owns(p, "263") && isLarge(a) ? 1 : 0;
}

/** 世界动物园协会特别任务标了以后，这只动物能不能打 */
export function wazaAllows(p: PlayerState, a: AnimalCard): boolean {
    if (p.wazaSize === "small") return !isLarge(a);
    if (p.wazaSize === "large") return !isSmall(a);
    return true;
}

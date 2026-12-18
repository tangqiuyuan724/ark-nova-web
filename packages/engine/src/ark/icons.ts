// 动物园里的图标（规则书第 7、15 页）：打出条件、保护项目、很多卡牌效果都要数。
// 数：打出的动物牌、赞助商牌上边那一行的图标（岩石、水也算，规则书第 15、17 页）、伙伴动物园（各一个大洲图标）、
// 大学的科研图标。左边的打出条件不算图标。
import { isAquarium, UNIQUE_BUILDING_OF } from "./buildings.js";
import { animalById, sponsorById, type Tag } from "./content/index.js";
import type { PlayerState, UniversityId } from "./types.js";
import { marineUniversityIcons } from "./marineBoard.js";

export const UNIVERSITY_SCIENCE_ICONS: Record<UniversityId, number> = {
    handLimit: 0,
    science2: 2,
    science1reputation2: 1,
    // 海洋世界的新大学（M7-4）：各 1 个研究图标（还有 1 个动物图标，见 iconCount）
    marinePredator: 1,
    marineHerbivore: 1,
    marineBird: 1,
    marineReptile: 1,
    marinePrimate: 1,
    marineSeaAnimal: 1,
};

// 海洋类（M7）也算一种：没开海洋世界时没人有海洋类图标，数"有几种"不受影响（被替换的牌换成"各种动物类目包括海洋类"的图标）
export const ANIMAL_CATEGORIES: readonly Tag[] = ["bird", "predator", "reptile", "herbivore", "primate", "pet", "bear", "seaAnimal"];
export const CONTINENT_TAGS: readonly Tag[] = ["africa", "americas", "asia", "australia", "europe"];

export function iconCount(p: PlayerState, tag: Tag): number {
    let n = 0;
    for (const a of p.animals) {
        const card = animalById(a.card)!;
        n += card.tags.filter((t) => t === tag).length;
        if (tag === "water") n += card.water ?? 0;
        if (tag === "rock") n += card.rock ?? 0;
    }
    for (const id of p.sponsors) {
        const card = sponsorById(id)!;
        n += card.tags.filter((t) => t === tag).length;
        // 独特建筑卡面左上角（等级旁边）印的岩石、水要求也算图标（规则书第 17 页）。
        // 水文学家、地质学家的数据里也有 rock / water，但卡面只在右上角印了一个图标（已经在 tags 里），不能再数一次
        if (UNIQUE_BUILDING_OF[id] !== undefined) {
            if (tag === "water") n += card.water ?? 0;
            if (tag === "rock") n += card.rock ?? 0;
        }
    }
    n += p.partnerZoos.filter((c) => c === tag).length;
    // 水族馆上印的水域图标算动物园里的水域图标（海洋世界，M7-1）
    if (tag === "water") n += p.buildings.filter((b) => isAquarium(b.type)).length;
    if (tag === "science") n += p.universities.reduce((s, u) => s + UNIVERSITY_SCIENCE_ICONS[u], 0);
    n += marineUniversityIcons(p, tag);
    return n;
}

/**
 * 保护项目要数的东西：
 *  - all-animals：有几种不同的动物类别图标（熊、宠物也算类别，规则书第 13 页）
 *  - all-continents：有几种不同的大洲图标
 *  - animal-size-2 / animal-size-4：有几只小动物（≤ 2 格）/ 大动物（≥ 4 格）
 *  - 其他：那个图标有几个
 */
export function projectIconCount(p: PlayerState, tag: Tag): number {
    if (tag === "all-animals") return ANIMAL_CATEGORIES.filter((t) => iconCount(p, t) > 0).length;
    if (tag === "all-continents") return CONTINENT_TAGS.filter((t) => iconCount(p, t) > 0).length;
    if (tag === "animal-size-2") return p.animals.filter((a) => animalById(a.card)!.size <= 2).length;
    if (tag === "animal-size-4") return p.animals.filter((a) => animalById(a.card)!.size >= 4).length;
    return iconCount(p, tag);
}

// 这一局用哪些牌。基础版的牌堆 212 张 = 动物 128 + 赞助商 64 + 不是"基础"类的保护项目 20（规则书第 2 页的配件表）。
// 基础保护项目 12 张不进牌堆，单独洗混放协会板下方。终局计分卡 11 张。
import { ANIMALS, END_GAMES, PROJECTS, SPONSORS, type CardSource } from "./content/index.js";
import type { CardId, FinalScoringId, SetupOptions } from "./types.js";

function sourcesFor(options: SetupOptions): Set<CardSource> {
    const s = new Set<CardSource>(["Base"]);
    if (options.promo === true) s.add("Promo");
    return s;
}

/** 洗之前的牌堆（编号从小到大） */
export function zooDeckCards(options: SetupOptions): CardId[] {
    const sources = sourcesFor(options);
    return [
        ...ANIMALS.filter((a) => sources.has(a.source)).map((a) => a.id),
        ...SPONSORS.filter((s) => sources.has(s.source)).map((s) => s.id),
        ...PROJECTS.filter((p) => sources.has(p.source) && p.type !== "Base").map((p) => p.id),
    ];
}

/** 基础保护项目 12 张 */
export function baseProjectCards(): CardId[] {
    return PROJECTS.filter((p) => p.type === "Base").map((p) => p.id);
}

/** 终局计分卡 11 张 */
export function finalScoringCards(): FinalScoringId[] {
    return END_GAMES.filter((e) => e.source === "Base").map((e) => e.id);
}

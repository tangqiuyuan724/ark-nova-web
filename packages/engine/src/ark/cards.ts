// 这一局用哪些牌。基础版的牌堆 212 张 = 动物 128 + 赞助商 64 + 不是"基础"类的保护项目 20（规则书第 2 页的配件表）。
// 基础保护项目 12 张不进牌堆，单独洗混放协会板下方。终局计分卡 11 张。
import { ANIMALS, END_GAMES, PROJECTS, SPONSORS, type CardSource } from "./content/index.js";
import type { CardId, FinalScoringId, SetupOptions } from "./types.js";

function sourcesFor(options: SetupOptions): Set<CardSource> {
    const s = new Set<CardSource>(["Base"]);
    if (options.promo === true) s.add("Promo");
    // 海洋世界（M7）：海洋动物、赞助商、保护项目、终局计分卡都加进去
    if (options.marine === true) s.add("Marine World");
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

/** 基础保护项目 12 张；开了海洋世界 13 张（多 133 海洋动物） */
export function baseProjectCards(options: SetupOptions): CardId[] {
    const sources = sourcesFor(options);
    return PROJECTS.filter((p) => p.type === "Base" && sources.has(p.source)).map((p) => p.id);
}

/** 终局计分卡 11 张；开了海洋世界 17 张 */
export function finalScoringCards(options: SetupOptions): FinalScoringId[] {
    const sources = sourcesFor(options);
    return END_GAMES.filter((e) => sources.has(e.source)).map((e) => e.id);
}

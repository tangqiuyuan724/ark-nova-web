// 动物园里的图标（规则书第 7、15 页）：打出条件、保护项目、很多卡牌效果都要数。
// 现在数：打出的动物牌上边那一行的图标、伙伴动物园（各一个大洲图标）。
// 赞助商牌（M1-6）、大学的科研图标（M1-5）以后加进来。左边的打出条件不算图标。
import { animalById, type Tag } from "./content/index.js";
import type { PlayerState } from "./types.js";

export function iconCount(p: PlayerState, tag: Tag): number {
    let n = 0;
    for (const a of p.animals) n += animalById(a.card)!.tags.filter((t) => t === tag).length;
    n += p.partnerZoos.filter((c) => c === tag).length;
    return n;
}

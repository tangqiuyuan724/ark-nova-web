// 群集动物 X（说明册）：你的动物园里已经有另一只食草动物，它要的饲养区不比 X 小，就可以打这只动物而不翻饲养区
// （和它住一起）。那只食草动物也可以是群集动物；同一只可以给好几只群集动物用，一个饲养区住几只不限。
// 不记每只动物住在哪个饲养区（12-17 20:43 你定的）：打的时候选和哪只食草动物住一起（点动物牌，12-17 21:02），不翻饲养区；
// 也可以照常住一个空的。这个能力在打出时没有要做的事，规则在 animals.ts 的 validateAnimalPlay、playAnimal 里
import { animalById, type AnimalCard } from "../../content/index.js";
import type { PlayerState } from "../../types.js";
import type { AbilityEffect } from "./types.js";

export const FLOCK = "FLOCK_ANIMAL";

/** 这只群集动物的 X；不是群集动物是 null */
export function flockSize(card: AnimalCard): number | null {
    const a = (card.abilities ?? []).find((x) => x.keyword === FLOCK);
    if (a === undefined) return null;
    return typeof a.value === "number" ? a.value : card.size;
}

/** 这只群集动物能和动物园里哪几只食草动物住一起（它们要的饲养区不比 X 小）；不是群集动物就没有 */
export function shareTargets(p: PlayerState, card: AnimalCard): string[] {
    const x = flockSize(card);
    if (x === null) return [];
    return p.animals
        .filter((a) => {
            const other = animalById(a.card);
            return other !== undefined && other.tags.includes("herbivore") && other.size >= x;
        })
        .map((a) => a.card);
}

export const flockAnimal: AbilityEffect = {
    keyword: FLOCK,
    play() {
        // 打出时没有要做的事（见上）
    },
};

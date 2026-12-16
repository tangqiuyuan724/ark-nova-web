// 我们的卡牌数据（@ark/engine 里的 JSON）→ E神卡面组件要的样子。
// 两边字段名一样；不一样的只有两处：能力和特殊围栏在 E神那边是类的实例（组件里用 instanceof、=== 比较），这里 new 出来。
import type {
    Ability as AbilityJson,
    AnimalCard as AnimalJson,
    EndGameCard as EndGameJson,
    ProjectCard as ProjectJson,
    SponsorCard as SponsorJson,
} from "@ark/engine";
import type { AnimalCard } from "@ender/types/AnimalCard";
import type { EndGameCard } from "@ender/types/EndGameCard";
import { Ability, KeyWord } from "@ender/types/KeyWords";
import type { ProjectCard } from "@ender/types/ProjectCard";
import { SpecialEnclosure, type SpecialEnclosureType } from "@ender/types/SpecialEnclosure";
import type { SponsorCard } from "@ender/types/SponsorCard";

const keywords = KeyWord as unknown as Record<string, KeyWord | undefined>;

function toAbility(a: AbilityJson): Ability {
    const keyword = keywords[a.keyword];
    if (keyword === undefined) throw new Error(`卡面不认识的能力关键词：${a.keyword}`);
    return new Ability(keyword, a.value ?? "");
}

const animalCache = new Map<string, AnimalCard>();

export function toEnderAnimal(a: AnimalJson): AnimalCard {
    let card = animalCache.get(a.id);
    if (card === undefined) {
        card = {
            ...a,
            abilities: a.abilities?.map(toAbility),
            reefDwellerEffect: a.reefDwellerEffect?.map(toAbility),
            specialEnclosures: a.specialEnclosures?.map((e) => new SpecialEnclosure(e.type as SpecialEnclosureType, e.size)),
        } as unknown as AnimalCard;
        animalCache.set(a.id, card);
    }
    return card;
}

export const toEnderSponsor = (s: SponsorJson) => s as unknown as SponsorCard;
export const toEnderProject = (p: ProjectJson) => p as unknown as ProjectCard;
export const toEnderEndGame = (e: EndGameJson) => e as unknown as EndGameCard;

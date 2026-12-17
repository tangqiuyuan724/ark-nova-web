// 一张牌的卡面。图鉴、手牌、展示区、打出的牌都用它；里面用的是 E神的卡面组件（src/ender）。
// 以后要换卡面，只换这个文件。
import { animalById, END_GAMES, projectById, sponsorById } from "@ark/engine";
import { BaseAnimalCard } from "@ender/components/cards/animal_cards/BaseAnimalCard";
import { BaseEndGameCard } from "@ender/components/cards/endgame_cards/BaseEndGameCard";
import { ProjectCard } from "@ender/components/cards/project_cards/ProjectCard";
import { BaseSponsorCard } from "@ender/components/cards/sponsor_cards/BaseSponsorCard";
import { memo } from "react";

import { toEnderAnimal, toEnderEndGame, toEnderProject, toEnderSponsor } from "./adapter";

/** 动物、赞助商、保护项目按编号认（三类编号不重复）；终局计分卡另有一套编号，用 kind 区分 */
/** current：终局计分卡按现在的动物园能拿几个保护点（写在盾牌上，M5-5） */
export const ArkCard = memo(function ArkCard({ id, kind = "zoo", current }: { id: string; kind?: "zoo" | "endgame"; current?: number }) {
    if (kind === "endgame") {
        const e = END_GAMES.find((x) => x.id === id);
        return e ? <BaseEndGameCard card={toEnderEndGame(e)} current={current} /> : <Missing id={id} />;
    }
    const animal = animalById(id);
    if (animal) return <BaseAnimalCard animal={toEnderAnimal(animal)} />;
    const sponsor = sponsorById(id);
    if (sponsor) return <BaseSponsorCard sponsor={toEnderSponsor(sponsor)} />;
    const project = projectById(id);
    if (project) return <ProjectCard project={toEnderProject(project)} />;
    return <Missing id={id} />;
});

function Missing({ id }: { id: string }) {
    return <div className="ark-card zoo-card grid place-items-center border border-dashed text-sm">没有这张牌：{id}</div>;
}

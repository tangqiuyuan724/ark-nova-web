// 卡牌数据。数据从哪来见 data/SOURCE.md。
import animalsJson from "./data/animals.json";
import sponsorsJson from "./data/sponsors.json";
import projectsJson from "./data/projects.json";
import endgamesJson from "./data/endgames.json";
import mapsJson from "./data/maps.json";
import actionCardsJson from "./data/actionCards.json";
import actionCardTextsJson from "./data/actionCardTexts.json";
import keywordsJson from "./data/keywords.json";
import type {
    ActionCard,
    ActionCardText,
    AnimalCard,
    EndGameCard,
    KeywordInfo,
    MapBoard,
    ProjectCard,
    SponsorCard,
    Tag,
} from "./types.js";

export * from "./types.js";

export const ANIMALS = animalsJson as AnimalCard[];
export const SPONSORS = sponsorsJson as SponsorCard[];
// E神数据里漏了的、卡面上印着的打出时收益（12-18 02:40 对着卡面核对，见《核对-赞助商卡面和效果》；278 亚马逊馆是 M7-3 看卡面补的）
for (const [id, fix] of Object.entries({ "256": { appeal: 4 }, "261": { appeal: 1, conservationPoint: 1 }, "278": { reputation: 1, conservationPoint: 2, appeal: 4 } } as Record<string, Partial<SponsorCard>>)) {
    const c = SPONSORS.find((x) => x.id === id);
    if (c) Object.assign(c, fix);
}
/**
 * 海洋世界的保护项目（M7-0）：E神的数据里没有，照网上找到的录（《实现计划-M7-海洋世界》2.1 节）。
 * 133 海洋动物：基础项目、收集类，和 108～112 一样，三档 5 / 4 / 2 个图标给 5 / 4 / 2 保护点
 */
const tiers = (tag: Tag, rows: [number, number][]): ProjectCard["slots"] =>
    rows.map(([need, cp], i) => ({ position: i + 1, bonuses: [{ bonusType: "Conservation Point", bonusRequirement: tag, bonusValue: cp }], indicator: need }) as ProjectCard["slots"][number]);
const MARINE_PROJECTS: ProjectCard[] = [
    {
        id: "133",
        name: "SEA ANIMALS",
        nameKey: "SEA ANIMALS",
        type: "Base",
        tag: "seaAnimal",
        slots: tiers("seaAnimal", [
            [5, 5],
            [4, 4],
            [2, 2],
        ]),
        placeBonuses: [],
        description: { effectType: "conservation", effectDesc: "project.desc_112" },
        source: "Marine World",
    } as ProjectCard,
];
export const PROJECTS = [...(projectsJson as ProjectCard[]), ...MARINE_PROJECTS];
export const END_GAMES = endgamesJson as EndGameCard[];
export const MAPS = mapsJson as MapBoard[];
export const ACTION_CARDS = actionCardsJson as ActionCard[];
export const ACTION_CARD_TEXTS = actionCardTextsJson as ActionCardText[];
export const KEYWORDS = keywordsJson as KeywordInfo[];

const byId = <T extends { id: string }>(list: T[]) => new Map(list.map((c) => [c.id, c]));
const animalsById = byId(ANIMALS);
const sponsorsById = byId(SPONSORS);
const projectsById = byId(PROJECTS);

export const animalById = (id: string) => animalsById.get(id);
export const sponsorById = (id: string) => sponsorsById.get(id);
export const projectById = (id: string) => projectsById.get(id);

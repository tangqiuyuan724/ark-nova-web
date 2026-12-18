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
} from "./types.js";

export * from "./types.js";

export const ANIMALS = animalsJson as AnimalCard[];
export const SPONSORS = sponsorsJson as SponsorCard[];
// E神数据里漏了的、卡面上印着的打出时收益（12-18 02:40 对着卡面核对，见《核对-赞助商卡面和效果》）
for (const [id, fix] of Object.entries({ "256": { appeal: 4 }, "261": { appeal: 1, conservationPoint: 1 } } as Record<string, Partial<SponsorCard>>)) {
    const c = SPONSORS.find((x) => x.id === id);
    if (c) Object.assign(c, fix);
}
export const PROJECTS = projectsJson as ProjectCard[];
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

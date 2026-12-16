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

// 开局（规则书第 4~5 页 SETUP）。M1-1 做到"发牌、大家暗选留 4 张"为止；
// 地图 A 开局放的建筑在 M1-2 加，保护点 5、8 旁边的奖励板块在 M1-7 加。
import { baseProjectCards, finalScoringCards, zooDeckCards } from "./cards.js";
import {
    BONUS_TILES,
    ACTION_TYPES,
    BASE_PROJECTS_SHOWN,
    BREAK_TRACK_LENGTH,
    CONSERVATION_START,
    DISPLAY_SIZE,
    FINAL_SCORING_DEAL,
    FIRST_SLOT_ACTION,
    REPUTATION_START,
    START_APPEAL_BY_ORDER,
    START_DEAL,
    START_KEEP,
    START_MONEY,
    WORKERS_ACTIVE_AT_START,
    WORKERS_TOTAL,
} from "./constants.js";
import { BUILDINGS } from "./buildings.js";
import { zooMap } from "./content/maps/index.js";
import { randomInt, seedFromString, shuffle } from "./rng.js";
import { CONTRACT_VERSION, type BonusTile, type Decision, type GameState, type PlayerState, type Seat, type SetupOptions } from "./types.js";

export function createGame(options: SetupOptions, seed: string): GameState {
    if (![2, 3, 4].includes(options.playerCount)) throw new Error(`人数只能是 2~4：${options.playerCount}`);
    const n = options.playerCount;
    const mapId = options.map ?? "mA";
    const startBuildings = zooMap(mapId).start.map((b) => ({
        type: b.building,
        hexes: [...b.hexes],
        ...(BUILDINGS[b.building].standard ? { occupied: false } : {}),
    }));
    let rng = seedFromString(seed);

    // 牌堆、基础项目、终局计分卡各自洗
    let deck: string[];
    [deck, rng] = shuffle(zooDeckCards(options), rng);
    let baseAll: string[];
    [baseAll, rng] = shuffle(baseProjectCards(), rng);
    let finals: string[];
    [finals, rng] = shuffle(finalScoringCards(), rng);

    // 先手随机，顺时针
    let startSeat: number;
    [startSeat, rng] = randomInt(rng, n);
    const turnOrder: Seat[] = Array.from({ length: n }, (_, i) => (startSeat + i) % n);

    // 展示区 6 张背面朝上（规则书 3），然后每人 8 张、2 张终局计分卡
    const display = deck.splice(0, DISPLAY_SIZE);
    const players: PlayerState[] = [];
    const pending: Decision[] = [];
    for (let seat = 0; seat < n; seat++) {
        let others: typeof ACTION_TYPES[number][];
        [others, rng] = shuffle(
            ACTION_TYPES.filter((t) => t !== FIRST_SLOT_ACTION),
            rng,
        );
        players.push({
            seat,
            money: START_MONEY,
            appeal: START_APPEAL_BY_ORDER[turnOrder.indexOf(seat)],
            conservation: CONSERVATION_START,
            reputation: REPUTATION_START,
            xTokens: 0,
            workers: { active: WORKERS_ACTIVE_AT_START, lying: WORKERS_TOTAL - WORKERS_ACTIVE_AT_START, onBoard: 0 },
            actionSlots: [FIRST_SLOT_ACTION, ...others].map((type) => ({ type, upgraded: false })),
            hand: [],
            finalScoring: [],
            leftTaken: [],
            map: mapId,
            // 地图 A 开局就有一个空的 3 格饲养区和一个贩售亭（地图上印的）
            buildings: startBuildings.map((b) => ({ ...b, hexes: [...b.hexes] })),
            fullMapBonus: false,
            animals: [],
            sponsors: [],
            partnerZoos: [],
            universities: [],
            workersOnTask: { reputation: 0, partnerZoo: 0, university: 0, project: 0 },
            conservationBonuses: [],
            reputationBonuses: [],
        });
    }
    for (const seat of turnOrder) {
        const dealt = deck.splice(0, START_DEAL);
        pending.push({ id: `keep-${seat}`, seat, kind: "keepCards", options: dealt, keep: START_KEEP });
        players[seat].finalScoring = finals.splice(0, FINAL_SCORING_DEAL);
    }

    // 奖励板块：9 块洗混，4 块翻开放在保护点 5、8 格旁边，各 2 块（规则书第 4 页 2）。放在最后洗，前面的发牌不受影响
    let tiles: BonusTile[];
    [tiles, rng] = shuffle([...BONUS_TILES], rng);

    return {
        contractVersion: CONTRACT_VERSION,
        version: 0,
        options: { ...options },
        rng,
        phase: "setup",
        turnOrder,
        turn: null,
        acted: false,
        pending,
        decisionSeq: 0,
        board: {
            deck,
            discard: [],
            display,
            displayRevealed: false,
            breakRemaining: BREAK_TRACK_LENGTH[n],
            breakCalledBy: null,
            // 2 人局：左边那张挡最左一档，中间那张挡中间一档，右边那张挡最右一档（规则书第 4 页 5c）
            baseProjects: baseAll.slice(0, BASE_PROJECTS_SHOWN[n]).map((card, i) => ({
                card,
                tokens: [0, 1, 2].map((slot) => (n === 2 && slot === i ? ("blocked" as const) : null)),
            })),
            projects: [],
            partnerZoos: ["africa", "americas", "asia", "australia", "europe"],
            universities: ["handLimit", "science2", "science1reputation2"],
            donations: 0,
            bonusTiles: { 5: tiles.slice(0, 2), 8: tiles.slice(2, 4) },
            conservation10: false,
            breakStage: null,
            breakNextTurn: null,
            breakDisplayQueue: [],
            breakDrawQueue: [],
            finalScoringDeck: finals,
            // 没翻开的基础保护项目留成一叠（M4-1：支配、执着要从里面拿）
            baseProjectPile: baseAll.slice(BASE_PROJECTS_SHOWN[n]),
        },
        players,
        endGame: null,
        result: null,
    };
}

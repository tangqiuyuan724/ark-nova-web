// 开局（规则书第 4~5 页 SETUP）。M1-1 做到"发牌、大家暗选留 4 张"为止；
// 地图 A 开局放的建筑在 M1-2 加，保护点 5、8 旁边的奖励板块在 M1-7 加。
import { baseProjectCards, finalScoringCards, zooDeckCards } from "./cards.js";
import {
    BONUS_TILES,
    MARINE_BONUS_TILES,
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
import { MAP_IDS, ZOO_MAPS, zooMap } from "./content/maps/index.js";
import { randomInt, seedFromString, shuffle } from "./rng.js";
import { startDraft } from "./draft.js";
import { ALL_BASE_UNIVERSITIES, MARINE_UNIVERSITIES } from "./marineBoard.js";
import { CONTRACT_VERSION, type BonusTile, type Decision, type GameState, type PlayerState, type Seat, type SetupOptions } from "./types.js";

/** 用这张地图：地图 A 开局就有一个空的 3 格饲养区和一个贩售亭（地图上印的） */
export function setMap(p: PlayerState, id: string) {
    p.map = id;
    p.buildings = zooMap(id).start.map((b) => ({ type: b.building, hexes: [...b.hexes], ...(BUILDINGS[b.building].standard ? { occupied: false } : {}) }));
}

/** 每人自己选的地图都选完了：照先手起的顺序每人发 8 张，排"留 4 张"（和不选地图时发的一样） */
export function dealStartingHands(state: GameState) {
    for (const seat of state.turnOrder) {
        state.pending.push({ id: `keep-${seat}`, seat, kind: "keepCards", options: state.board.deck.splice(0, START_DEAL), keep: START_KEEP });
    }
}

/** 随机发地图的池子：进阶地图 1~8 和替换版 1a~8a（地图 A、0 是新手用的，不发） */
export const RANDOM_MAP_POOL: readonly string[] = ["m1", "m2", "m3", "m4", "m5", "m6", "m7", "m8", "m1a", "m2a", "m3a", "m4a", "m5a", "m6a", "m7a", "m8a"];

/** 每人一张，不重复；池子不够了再从头洗一遍接着发 */
function dealRandomMaps(n: number, rng: number): [string[], number] {
    const out: string[] = [];
    while (out.length < n) {
        let batch: string[];
        [batch, rng] = shuffle([...RANDOM_MAP_POOL], rng);
        out.push(...batch.slice(0, n - out.length));
    }
    return [out, rng];
}

export function createGame(options: SetupOptions, seed: string): GameState {
    if (![2, 3, 4].includes(options.playerCount)) throw new Error(`人数只能是 2~4：${options.playerCount}`);
    const n = options.playerCount;
    if (options.maps !== undefined && options.maps.length !== n) throw new Error(`每人一张地图，要 ${n} 张：${options.maps.length}`);
    for (const id of [options.map, ...(options.maps ?? [])]) if (id !== undefined && ZOO_MAPS[id] === undefined) throw new Error(`没有这张地图：${id}`);
    let rng = seedFromString(seed);

    // 牌堆、基础项目、终局计分卡各自洗
    let deck: string[];
    [deck, rng] = shuffle(zooDeckCards(options), rng);
    let baseAll: string[];
    [baseAll, rng] = shuffle(baseProjectCards(options), rng);
    let finals: string[];
    [finals, rng] = shuffle(finalScoringCards(options), rng);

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
            map: "mA", // 下面按选项分完再填
            buildings: [],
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
        // 每人自己选地图（12-18 11:39）：先选地图，都选完了再发 8 张（dealStartingHands）；牌库这中间没人动，发到的一样
        if (options.chooseMaps) pending.push({ id: `map-${seat}`, seat, kind: "chooseMap", options: [...MAP_IDS] });
        else pending.push({ id: `keep-${seat}`, seat, kind: "keepCards", options: deck.splice(0, START_DEAL), keep: START_KEEP });
        players[seat].finalScoring = finals.splice(0, FINAL_SCORING_DEAL);
    }

    // 奖励板块：9 块洗混，4 块翻开放在保护点 5、8 格旁边，各 2 块（规则书第 4 页 2）。放在最后洗，前面的发牌不受影响
    let tiles: BonusTile[];
    // 海洋世界（M7-4）：15 块一起洗，第 5 块放在声望 15 格
    [tiles, rng] = shuffle(options.marine ? [...BONUS_TILES, ...MARINE_BONUS_TILES] : [...BONUS_TILES], rng);

    // 地图（M5-6）：随机发的也放在最后抽，前面的发牌不受影响。地图 A 开局就有一个空的 3 格饲养区和一个贩售亭（地图上印的）
    let maps: string[];
    if (options.chooseMaps) maps = [];
    else if (options.randomMaps) [maps, rng] = dealRandomMaps(n, rng);
    else maps = options.maps ?? Array.from({ length: n }, () => options.map ?? "mA");
    players.forEach((p, seat) => {
        if (maps[seat] !== undefined) setMap(p, maps[seat]);
    });

    const state: GameState = {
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
            universities: options.marine ? [...ALL_BASE_UNIVERSITIES, ...MARINE_UNIVERSITIES] : [...ALL_BASE_UNIVERSITIES],
            donations: 0,
            bonusTiles: { 5: tiles.slice(0, 2), 8: tiles.slice(2, 4) },
            ...(options.marine ? { reputationTile: tiles[4] } : {}),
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
    // 变体行动卡（M7-5）：开了自己选地图就先选地图，都选完再轮抽；不然直接轮抽，抽完才留牌。放在最后洗，前面的发牌不受影响
    if (options.variantCards && !options.chooseMaps) startDraft(state);
    return state;
}

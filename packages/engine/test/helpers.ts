// 测试共用的小工具：开局、挪行动卡、发指定的牌、直接往动物园里放动物。
// 直接改局面的工具只给测试搭场景用，都保证牌数不变、过不变量。
import {
    applyMove,
    BUILDINGS,
    createGame,
    decisionWait,
    getLegalMoves,
    isKeepDecision,
    mapHexes,
    nextRandom,
    previewIncomeItem,
    seatsToAct,
    type ActionType,
    type BuildingType,
    type GameState,
    type HexId,
    type Housing,
    type PlayerCount,
    type SetupOptions,
} from "../src/ark/index.js";

/**
 * 随机走、随机打完整局的测试平时只跑一小份（12-17 你说测试太慢）：每种人数 1 个种子、1 局。
 * 要跑全的（每种人数几个种子、每种人数打 4 局），设 ARK_LONG_TESTS=1：npm run test:long
 */
export const LONG_TESTS = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.ARK_LONG_TESTS === "1";
/** 随机走用几个种子 */
export const walkSeeds = (all: number[]): number[] => (LONG_TESTS ? all : all.slice(0, 1));

export function seeded(seed: number) {
    let s = seed;
    return () => {
        let r: number;
        [r, s] = nextRandom(s);
        return r;
    };
}

/** 开好一局、大家留完牌，轮到先手 */
export function started(n: PlayerCount = 2, seed = "test", opts: Omit<SetupOptions, "playerCount"> = {}): GameState {
    let s = createGame({ playerCount: n, ...opts }, seed);
    while (s.phase === "setup") {
        // 轮抽变体行动卡（M7-5）：挑第一个能挑的
        const dp = s.pending.find((x) => x.kind === "draftPick");
        if (dp !== undefined) {
            s = applyMove(s, dp.seat, getLegalMoves(s, dp.seat)[0]).state;
            continue;
        }
        const d = s.pending.filter(isKeepDecision)[0];
        s = applyMove(s, d.seat, { t: "keepCards", keep: d.options.slice(0, 4) }).state;
    }
    return s;
}

/** 把某张行动卡挪到某个位置（0 起，强度 = 位置 + 1），可以顺手升级 */
export function putCard(s: GameState, seat: number, card: ActionType, slot: number, upgraded = false) {
    const slots = s.players[seat].actionSlots;
    const i = slots.findIndex((c) => c.type === card);
    const [c] = slots.splice(i, 1);
    c.upgraded = upgraded;
    slots.splice(slot, 0, c);
}

/** 从牌库、弃牌堆、展示区或别人手里拿走这张牌（空出来的位置用牌库顶补上），牌数不变 */
export function takeOut(s: GameState, id: string) {
    const b = s.board;
    if (b.deck.includes(id)) b.deck.splice(b.deck.indexOf(id), 1);
    else if (b.discard.includes(id)) b.discard.splice(b.discard.indexOf(id), 1);
    else if (b.display.includes(id)) b.display[b.display.indexOf(id)] = b.deck.shift()!;
    else {
        const owner = s.players.find((p) => p.hand.includes(id));
        if (owner === undefined) throw new Error(`找不到牌 ${id}`);
        owner.hand[owner.hand.indexOf(id)] = b.deck.shift()!;
    }
}

export function give(s: GameState, seat: number, id: string) {
    takeOut(s, id);
    s.players[seat].hand.push(id);
}

/** 把一张牌放到展示区第 slot 格（原来那张放回牌库顶） */
export function toDisplay(s: GameState, slot: number, id: string) {
    const old = s.board.display[slot]!;
    takeOut(s, id);
    s.board.display[slot] = id;
    s.board.deck.unshift(old);
}

/** 地图上还空着的能盖的格子 */
function freeLand(s: GameState, seat: number): HexId[] {
    const p = s.players[seat];
    const covered = new Set(p.buildings.flatMap((b) => b.hexes));
    return [...mapHexes(p).entries()].filter(([id, h]) => h.terrain === "land" && !covered.has(id) && !h.buildII).map(([id]) => id);
}

/** 直接放一个建筑（只管占格子，不管形状和相邻，给测试搭场景用） */
export function addBuilding(s: GameState, seat: number, type: BuildingType, occupied?: boolean): HexId[] {
    const hexes = freeLand(s, seat).slice(0, BUILDINGS[type].size);
    s.players[seat].buildings.push({ type, hexes, ...(BUILDINGS[type].standard ? { occupied: occupied ?? false } : {}) });
    return hexes;
}

/** 直接往动物园里放一只动物（标准饲养区会顺手放一个够大的、翻到有动物） */
export function addAnimal(s: GameState, seat: number, id: string, size: number, housing: Housing = "standard", tokens = 0) {
    takeOut(s, id);
    if (housing === "standard") addBuilding(s, seat, `enclosure${Math.max(1, size)}` as BuildingType, true);
    s.players[seat].animals.push({ card: id, housing, tokens });
}

/**
 * 把待决定都答掉（每个都挑第一种合法的回答），休息也会一路走完。
 * 只给"不关心这些选择"的测试用；seat 给了就只答这个人的
 */
export function settle(s: GameState, seat?: number): GameState {
    for (let guard = 0; guard < 200; guard++) {
        const who = seat ?? seatsToAct(s).find((x) => s.pending.some((d) => d.seat === x));
        if (who === undefined) return s;
        const d = s.pending.find((x) => x.seat === who);
        if (d === undefined) return s;
        // 协会 II 的"接着做"：答"不做了"（别的待决定照旧挑第一个能走的）
        const decides = getLegalMoves(s, who).filter((m) => m.t === "decide");
        const move = decides.find((m) => m.t === "decide" && m.choice.kind === "moreAssociation" && m.choice.task === null && m.choice.donate !== true) ?? decides[0];
        if (move === undefined) throw new Error(`答不了 ${d.kind}`);
        s = applyMove(s, who, move).state;
    }
    throw new Error("待决定答不完");
}

/**
 * 协会板下方翻开的基础保护项目换成这几张（给测试搭场景用）。原来翻开的和这几张一起算，没翻开的放回那一叠，牌数不变（M4-1）
 */
export function showBaseProjects(s: GameState, cards: string[]) {
    const b = s.board;
    const all = [...b.baseProjectPile, ...b.baseProjects.map((x) => x.card)];
    b.baseProjects = cards.map((card) => ({ card, tokens: [null, null, null] }));
    b.baseProjectPile = all.filter((c) => !cards.includes(c));
}

/** 休息收入有好几样时排成了"先结算哪一样"的决定（M5-7-1）：都按默认顺序一样样点掉 */
export function settleIncome(s: GameState): GameState {
    // 带出决定的（免费饲养区这些）放最后结算：带出来的要先做完才能接着点（12-18 13:23）
    for (let d = s.pending.find((x) => x.kind === "incomeEffects" && decisionWait(s, x) === null); d !== undefined && d.kind === "incomeEffects"; d = s.pending.find((x) => x.kind === "incomeEffects" && decisionWait(s, x) === null)) {
        const cur = s;
        const item = d.items.find((i) => previewIncomeItem(cur, d!.seat, i).decisions.length === 0) ?? d.items[0];
        s = applyMove(s, d.seat, { t: "decide", id: d.id, choice: { kind: "incomeEffect", item } }).state;
    }
    return s;
}

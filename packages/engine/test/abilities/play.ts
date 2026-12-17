// 动物能力测试共用的：搭一个能打这只动物的场面，打出去（M4）。
//  - 牌发到手上、钱给够、动物卡放到强度 2（I 面打 1 只；牌要"动物 II"的就翻到 II 面）
//  - 住处：宠物造萌宠园；别的造一个够大的空标准饲养区，要岩石、水的挑一个挨着够多岩石、水的放法
//  - 打出条件（要几个什么图标）由各个测试自己先摆好
import {
    adjacentTerrain,
    animalById,
    applyMove,
    candidatePlacements,
    checkInvariants,
    validateMove,
    type Applied,
    type BuildingType,
    type GameState,
    type HexId,
    type Move,
    type Seat,
} from "../../src/ark/index.js";
import { give, putCard, takeOut } from "../helpers.js";

/** 给 seat 造一个建筑：要挨着几格岩石、水的话挑能满足的放法；不管和别的建筑挨不挨着（只给测试搭场景） */
export function placeBuilding(s: GameState, seat: Seat, type: BuildingType, need: { rock?: number; water?: number } = {}, occupied?: boolean): HexId[] {
    const p = s.players[seat];
    const spot = candidatePlacements(p, type).find((hexes) => {
        const t = adjacentTerrain(p, hexes);
        return t.rock >= (need.rock ?? 0) && t.water >= (need.water ?? 0);
    });
    if (spot === undefined) throw new Error(`地图上放不下 ${type}（岩石 ${need.rock ?? 0}、水 ${need.water ?? 0}）`);
    const standard = type.startsWith("enclosure");
    p.buildings.push({ type, hexes: [...spot], ...(standard ? { occupied: occupied ?? false } : {}) });
    return spot;
}

/** 打这只动物的那条指令（顺手把场面搭好） */
export function animalMove(s: GameState, id: string): Move {
    const seat = s.turn!;
    const card = animalById(id)!;
    const p = s.players[seat];
    if (!p.hand.includes(id)) give(s, seat, id);
    p.money = Math.max(p.money, 200);
    putCard(s, seat, "animals", 1, (card.requirements ?? []).includes("animalsII"));
    const need = { rock: card.rock ?? 0, water: card.water ?? 0 };
    let at: HexId;
    if (card.canBeInStandardEnclosure === false) {
        const zoo = p.buildings.find((b) => b.type === "pettingZoo");
        at = zoo ? zoo.hexes[0] : placeBuilding(s, seat, "pettingZoo", need)[0];
    } else {
        at = placeBuilding(s, seat, `enclosure${Math.max(1, card.size)}` as BuildingType, need)[0];
    }
    return { t: "animals", x: 0, play: { card: id, from: "hand", at } };
}

/** 打出这只动物；打不了直接报错（说明测试的场面没搭对）。打完查一遍不变量 */
export function playAnimal(s: GameState, id: string): Applied {
    const seat = s.turn!;
    const move = animalMove(s, id);
    const err = validateMove(s, seat, move);
    if (err !== null) throw new Error(`打不了 ${id}：${err}`);
    const r = applyMove(s, seat, move);
    const problems = checkInvariants(r.state);
    if (problems.length > 0) throw new Error(problems.join("；"));
    return r;
}

/** 这一步里这只动物的能力带来的某种"加了多少"（按 why 的"动物 402的……"筛） */
export function gained(r: Applied, what: string, card: string): number {
    return r.events.filter((e) => e.type === "gain" && e.what === what && e.why.startsWith(`动物 ${card}的`)).reduce((n, e) => n + (e.type === "gain" ? e.amount : 0), 0);
}

/** 把这几张牌按顺序放到牌库顶（从哪拿走的用牌库补，牌数不变） */
export function deckTop(s: GameState, ids: string[]) {
    for (const id of ids) takeOut(s, id);
    s.board.deck.unshift(...ids);
}

/** 回答 seat 排在最前面的这种决定；不合规矩直接报错。走完查一遍不变量 */
export function answer(s: GameState, kind: string, choice: object, seat: Seat = s.turn!): Applied {
    const d = s.pending.find((x) => x.seat === seat && x.kind === kind);
    if (d === undefined) throw new Error(`没有 ${kind} 的决定`);
    const move = { t: "decide", id: d.id, choice } as Move;
    const err = validateMove(s, seat, move);
    if (err !== null) throw new Error(`答不了 ${kind}：${err}`);
    const r = applyMove(s, seat, move);
    const problems = checkInvariants(r.state);
    if (problems.length > 0) throw new Error(problems.join("；"));
    return r;
}

/** 这样回答行不行（返回规则错误） */
export function tryAnswer(s: GameState, kind: string, choice: object, seat: Seat = s.turn!) {
    const d = s.pending.find((x) => x.seat === seat && x.kind === kind)!;
    return validateMove(s, seat, { t: "decide", id: d.id, choice } as Move);
}

/** 对手（第一个不是 seat 的人） */
export const otherOf = (s: GameState, seat: Seat): Seat => s.turnOrder.find((x) => x !== seat)!;

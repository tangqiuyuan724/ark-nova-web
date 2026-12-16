// 建造行动（规则书第 10 页）。
//  - 建造 I：造 1 个建筑，面积 ≤ 强度
//  - 建造 II：造 1 个或多个不同的建筑，面积加起来 ≤ 强度；多了鸟禽馆、爬行馆；能盖要建造 II 的格子
//  - 每格 2 元，一个一个造、一个一个付钱；盖住放置奖励马上拿，再造下一个
//  - 休憩亭马上 +1 吸引力；盖满整张地图 +7 吸引力（一局一次）
//  - 造好爬行馆、鸟禽馆时，可以把已经在标准饲养区里、也能住那里的动物搬进去（只有这一次），见 animals.ts
import { moveAnimalIn, validateMoveIn } from "./animals.js";
import { BUILD_COST_PER_HEX, BUILDINGS, FULL_MAP_APPEAL } from "./buildings.js";
import { scratchFor } from "./clone.js";
import { takeMapBonus } from "./bonuses.js";
import { gainAppeal } from "./resources.js";
import { beginMainAction, endMainAction, isUpgraded, validateMainAction } from "./turn.js";
import type { BuildSpec, GameEvent, GameState, RuleError, Seat } from "./types.js";
import { isMapFull, mapHexes, validatePlacement } from "./zoo.js";

export function validateBuild(state: GameState, seat: Seat, x: number, builds: BuildSpec[]): RuleError | null {
    const err = validateMainAction(state, seat, x);
    if (err !== null) return err;
    // 在拷贝上真的造一遍：钱是一个一个付的，前一个盖到的奖励可能给后一个付钱。
    // 造建筑只改自己（钱、建筑、声望、X 标记、工人、动物住处）和往待决定里加东西，用轻的拷贝就够
    const copy = scratchFor(state, seat);
    const strength = beginMainAction(copy, seat, "build", x, []);
    return runBuild(copy, seat, strength, builds, []);
}

export function applyBuild(state: GameState, seat: Seat, x: number, builds: BuildSpec[]): GameEvent[] {
    const events: GameEvent[] = [];
    const strength = beginMainAction(state, seat, "build", x, events);
    const err = runBuild(state, seat, strength, builds, events);
    if (err !== null) throw new Error(`不能造：${err}`);
    endMainAction(state, seat, "build");
    return events;
}

function runBuild(state: GameState, seat: Seat, strength: number, builds: BuildSpec[], events: GameEvent[]): RuleError | null {
    if (builds.length === 0) return "nothing-to-do";
    const upgraded = isUpgraded(state, seat, "build");
    if (!upgraded && builds.length > 1) return "too-many-buildings";
    if (new Set(builds.map((b) => b.building)).size !== builds.length) return "same-building-twice";
    if (builds.reduce((s, b) => s + BUILDINGS[b.building].size, 0) > strength) return "too-big";

    const p = state.players[seat];
    for (const b of builds) {
        const info = BUILDINGS[b.building];
        if (info === undefined || info.sponsor !== undefined) return "wrong-building";
        const placeErr = validatePlacement(p, b.building, b.hexes, upgraded);
        if (placeErr !== null) return placeErr;
        const cost = info.size * BUILD_COST_PER_HEX;
        if (p.money < cost) return "not-enough-money";
        p.money -= cost;
        const placed = { type: b.building, hexes: [...b.hexes], ...(info.standard ? { occupied: false } : {}) };
        p.buildings.push(placed);
        events.push({ type: "built", seat, building: b.building, hexes: [...b.hexes], cost });
        afterBuilding(state, seat, b, events);
        const moveIn = b.moveIn ?? [];
        if (moveIn.length > 0 && b.building !== "reptileHouse" && b.building !== "largeBirdAviary") return "cannot-move-animal";
        if (new Set(moveIn).size !== moveIn.length) return "cannot-move-animal";
        for (const card of moveIn) {
            const moveErr = validateMoveIn(p, card, placed);
            if (moveErr !== null) return moveErr;
            moveAnimalIn(state, seat, card, placed, events);
        }
    }
    return null;
}

/** 造好一个建筑以后的事：休憩亭 +1 吸引力、放置奖励、盖满地图 +7。独特建筑（M1-6）、手动结算里放建筑也走这里 */
export function afterBuilding(state: GameState, seat: Seat, b: BuildSpec, events: GameEvent[]) {
    const p = state.players[seat];
    if (b.building === "pavilion") gainAppeal(state, seat, 1, "休憩亭", events);
    const map = mapHexes(p);
    for (const id of b.hexes) {
        const bonus = map.get(id)?.bonus;
        if (bonus !== undefined) takeMapBonus(state, seat, bonus, "放置奖励", events);
    }
    if (!p.fullMapBonus && isMapFull(p)) {
        p.fullMapBonus = true;
        gainAppeal(state, seat, FULL_MAP_APPEAL, "盖满整张地图", events);
    }
}

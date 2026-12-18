// 免费放建筑（姿态、炫耀……）：放一个，或者不放了。姿态还有次数、还有地方放就接着排。
// 海洋世界（M7-3）又借了两种：
//  - grow（澳洲会议 269）：放的 N 格饲养区要正好盖住自己一个 N−1 格的标准饲养区，等于把它扩大 1 格
//  - moveFrom（改建 280）：把那一格所在的建筑挪到别处；挪完还能挪就再问挑哪个
import { BUILDINGS, type BuildingType } from "../../../buildings.js";
import { afterBuilding } from "../../../build.js";
import type { HexId } from "../../../hex.js";
import { gainAppeal } from "../../../resources.js";
import { isUpgraded } from "../../../turn.js";
import type { Decision, DecisionChoice, GameEvent, GameState, PlacedBuilding, PlayerState, RuleError, Seat } from "../../../types.js";
import { candidatePlacements, validatePlacement } from "../../../zoo.js";
import { buildingAt } from "../../../animals.js";
import { requeue, type AbilityDecisionHandler } from "./types.js";
import { marineOptions } from "../marine.js";

type PlaceDecision = Extract<Decision, { kind: "placeBuilding" }>;

/** 澳洲会议：扩大的饲养区里有动物 +2 吸引力 */
export const GROW_OCCUPIED_APPEAL = 2;

/** 这种建筑免费放能放在哪（照常的放置规则；ignoreBuildII：建筑本身不要建造 II） */
export function freePlacements(state: GameState, seat: Seat, building: BuildingType, ignoreBuildII: boolean): HexId[][] {
    const p = state.players[seat];
    const upgraded = isUpgraded(state, seat, "build");
    return candidatePlacements(p, building).filter((hexes) => validatePlacement(p, building, hexes, upgraded, ignoreBuildII) === null);
}

export const canPlaceAny = (state: GameState, seat: Seat, buildings: readonly BuildingType[], ignoreBuildII: boolean) =>
    buildings.some((b) => freePlacements(state, seat, b, ignoreBuildII).length > 0);

/** 拿掉一个建筑以后的这个人（只用来查放置） */
const without = (p: PlayerState, b: PlacedBuilding): PlayerState => ({ ...p, buildings: p.buildings.filter((x) => x !== b) });

/** 扩大：盖住的那个 N−1 格标准饲养区（hexes 是新的 N 格） */
function grownFrom(p: PlayerState, building: BuildingType, hexes: readonly HexId[]): PlacedBuilding | undefined {
    const size = BUILDINGS[building].size;
    if (!BUILDINGS[building].standard) return undefined;
    return p.buildings.find((b) => BUILDINGS[b.type].standard && b.hexes.length === size - 1 && b.hexes.every((h) => hexes.includes(h)));
}

/** 这个决定里，building 放在 hexes 行不行 */
function checkPlace(state: GameState, seat: Seat, d: PlaceDecision, building: BuildingType, hexes: HexId[]): RuleError | null {
    const p = state.players[seat];
    const upgraded = isUpgraded(state, seat, "build");
    if (d.grow) {
        const old = grownFrom(p, building, hexes);
        if (old === undefined) return "wrong-building";
        const err = validatePlacement(without(p, old), building, hexes, upgraded, d.ignoreBuildII === true);
        // 盖着原来那个，用不着再挨着别的建筑
        return err === "not-adjacent" || err === "not-on-border" ? null : err;
    }
    if (d.moveFrom !== undefined) {
        const old = buildingAt(p, d.moveFrom);
        if (old === undefined || old.type !== building) return "wrong-building";
        return validatePlacement(without(p, old), building, hexes, upgraded, true);
    }
    return validatePlacement(p, building, hexes, upgraded, d.ignoreBuildII === true);
}

/** 这个决定里，building 能放的所有位置 */
function spotsFor(state: GameState, seat: Seat, d: PlaceDecision, building: BuildingType): HexId[][] {
    const p = state.players[seat];
    if (d.grow) {
        const size = BUILDINGS[building].size;
        const out: HexId[][] = [];
        for (const old of p.buildings.filter((b) => BUILDINGS[b.type].standard && b.hexes.length === size - 1)) {
            for (const hexes of candidatePlacements(without(p, old), building))
                if (old.hexes.every((h) => hexes.includes(h)) && checkPlace(state, seat, d, building, hexes) === null) out.push(hexes);
        }
        return out;
    }
    if (d.moveFrom !== undefined) {
        const old = buildingAt(p, d.moveFrom);
        if (old === undefined) return [];
        return candidatePlacements(without(p, old), building).filter((hexes) => checkPlace(state, seat, d, building, hexes) === null);
    }
    return freePlacements(state, seat, building, d.ignoreBuildII === true);
}

/** 澳洲会议：哪几种饲养区能扩大到（至少有一个能扩的地方） */
export const growTargets = (state: GameState, seat: Seat): BuildingType[] =>
    (["enclosure2", "enclosure3", "enclosure4", "enclosure5"] as BuildingType[]).filter(
        (t) => spotsFor(state, seat, { id: "", seat, kind: "placeBuilding", buildings: [t], remaining: 1, grow: true, card: "269", keyword: "ENLARGE" }, t).length > 0,
    );

/** 园艺师（276）打出时：放完那个免费的休憩亭以后，你每有一个休憩亭 +1 吸引力 */
function afterGardener(state: GameState, seat: Seat, events: GameEvent[]) {
    const n = state.players[seat].buildings.filter((b) => b.type === "pavilion").length;
    if (n > 0) gainAppeal(state, seat, n, "赞助商 276", events);
}

/** 改建（280）：挪完一个，还能挪就再问挑哪个（marine.ts 的"RECONSTRUCT"） */
function queueNextMove(state: GameState, seat: Seat, card: string, left: number) {
    const options = marineOptions(state, seat, "RECONSTRUCT");
    if (options.length > 0) state.pending.push({ id: `d${state.decisionSeq++}`, seat, card, keyword: "RECONSTRUCT", kind: "marine", options, remaining: left });
}

function applyGrow(state: GameState, seat: Seat, building: BuildingType, hexes: HexId[], events: GameEvent[]) {
    const p = state.players[seat];
    const old = grownFrom(p, building, hexes)!;
    const added = hexes.filter((h) => !old.hexes.includes(h));
    old.type = building;
    old.hexes = [...hexes];
    events.push({ type: "enclosureGrown", seat, building, hexes: [...hexes], added: [...added] });
    if (old.occupied) gainAppeal(state, seat, GROW_OCCUPIED_APPEAL, "赞助商 269", events);
    // 多盖的那一格：放置奖励、盖满地图这些照常
    afterBuilding(state, seat, { building, hexes: added }, events);
}

function applyMove(state: GameState, seat: Seat, d: PlaceDecision, hexes: HexId[], events: GameEvent[]) {
    const p = state.players[seat];
    const old = buildingAt(p, d.moveFrom!)!;
    const from = [...old.hexes];
    old.hexes = [...hexes];
    events.push({ type: "buildingMoved", seat, building: old.type, from, hexes: [...hexes] });
}

export const placeBuilding: AbilityDecisionHandler<"placeBuilding"> = {
    kind: "placeBuilding",
    validate(state, seat, d, choice) {
        if (choice.kind !== "placeBuilding") return "wrong-choice";
        if (choice.building === undefined && choice.hexes === undefined) return null; // 不放了
        if (choice.building === undefined || choice.hexes === undefined) return "wrong-choice";
        if (!d.buildings.includes(choice.building)) return "wrong-building";
        return checkPlace(state, seat, d, choice.building, choice.hexes);
    },
    apply(state, seat, d, choice, events) {
        if (choice.kind !== "placeBuilding") return;
        const placed = choice.building !== undefined && choice.hexes !== undefined;
        if (placed && d.grow) applyGrow(state, seat, choice.building!, [...choice.hexes!], events);
        else if (placed && d.moveFrom !== undefined) applyMove(state, seat, d, [...choice.hexes!], events);
        else if (placed) {
            const spec = { building: choice.building!, hexes: [...choice.hexes!] };
            // 欧洲专家放的 1 格饲养区是标准饲养区：空的那面朝上（M5-2）
            state.players[seat].buildings.push({ type: spec.building, hexes: spec.hexes, ...(BUILDINGS[spec.building].standard ? { occupied: false } : {}) });
            events.push({ type: "built", seat, building: spec.building, hexes: [...spec.hexes], cost: 0 });
            afterBuilding(state, seat, spec, events);
        }
        // 园艺师（276）打出时：放完（或者不放）休憩亭，按休憩亭数拿吸引力
        if (d.keyword === "GARDENER") afterGardener(state, seat, events);
        // 改建：这个挪完（或者不挪），还能挪就再问挑哪个
        if (d.moveFrom !== undefined) {
            if ((d.movesLeft ?? 0) > 0) queueNextMove(state, seat, d.card, d.movesLeft!);
            return;
        }
        if (placed && d.remaining > 1 && d.buildings.some((b) => spotsFor(state, seat, d, b).length > 0)) requeue(state, d, { remaining: d.remaining - 1 });
    },
    choices(state, seat, d) {
        const out: DecisionChoice[] = [{ kind: "placeBuilding" }];
        for (const building of d.buildings) for (const hexes of spotsFor(state, seat, d, building)) out.push({ kind: "placeBuilding", building, hexes });
        return out;
    },
};

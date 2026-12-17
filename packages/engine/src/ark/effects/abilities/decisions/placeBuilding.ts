// 免费放建筑（姿态、炫耀）：放一个，或者不放了。姿态还有次数、还有地方放就接着排
import { BUILDINGS, type BuildingType } from "../../../buildings.js";
import { afterBuilding } from "../../../build.js";
import type { HexId } from "../../../hex.js";
import { isUpgraded } from "../../../turn.js";
import type { DecisionChoice, GameState, Seat } from "../../../types.js";
import { candidatePlacements, validatePlacement } from "../../../zoo.js";
import { requeue, type AbilityDecisionHandler } from "./types.js";

/** 这种建筑免费放能放在哪（照常的放置规则；ignoreBuildII：建筑本身不要建造 II） */
export function freePlacements(state: GameState, seat: Seat, building: BuildingType, ignoreBuildII: boolean): HexId[][] {
    const p = state.players[seat];
    const upgraded = isUpgraded(state, seat, "build");
    return candidatePlacements(p, building).filter((hexes) => validatePlacement(p, building, hexes, upgraded, ignoreBuildII) === null);
}

export const canPlaceAny = (state: GameState, seat: Seat, buildings: readonly BuildingType[], ignoreBuildII: boolean) =>
    buildings.some((b) => freePlacements(state, seat, b, ignoreBuildII).length > 0);

export const placeBuilding: AbilityDecisionHandler<"placeBuilding"> = {
    kind: "placeBuilding",
    validate(state, seat, d, choice) {
        if (choice.kind !== "placeBuilding") return "wrong-choice";
        if (choice.building === undefined && choice.hexes === undefined) return null; // 不放了
        if (choice.building === undefined || choice.hexes === undefined) return "wrong-choice";
        if (!d.buildings.includes(choice.building)) return "wrong-building";
        return validatePlacement(state.players[seat], choice.building, choice.hexes, isUpgraded(state, seat, "build"), d.ignoreBuildII === true);
    },
    apply(state, seat, d, choice, events) {
        if (choice.kind !== "placeBuilding" || choice.building === undefined || choice.hexes === undefined) return;
        const spec = { building: choice.building, hexes: [...choice.hexes] };
        // 欧洲专家放的 1 格饲养区是标准饲养区：空的那面朝上（M5-2）
        state.players[seat].buildings.push({ type: spec.building, hexes: spec.hexes, ...(BUILDINGS[spec.building].standard ? { occupied: false } : {}) });
        events.push({ type: "built", seat, building: spec.building, hexes: [...spec.hexes], cost: 0 });
        afterBuilding(state, seat, spec, events);
        if (d.remaining > 1 && canPlaceAny(state, seat, d.buildings, d.ignoreBuildII === true)) requeue(state, d, { remaining: d.remaining - 1 });
    },
    choices(state, seat, d) {
        const out: DecisionChoice[] = [{ kind: "placeBuilding" }];
        for (const building of d.buildings) {
            for (const hexes of freePlacements(state, seat, building, d.ignoreBuildII === true)) out.push({ kind: "placeBuilding", building, hexes });
        }
        return out;
    },
};

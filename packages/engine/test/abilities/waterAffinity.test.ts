// 水亲和 2（推广牌水豚）：萌宠园挨着水 +2 吸引力；不挨着就只有萌宠动物的 +3
import { describe, expect, it } from "vitest";
import { adjacentTerrain, applyMove, candidatePlacements, createGame, isKeepDecision, type GameState } from "../../src/ark/index.js";
import { gained, placeBuilding, playAnimal } from "./play.js";

function promoGame(): GameState {
    let s = createGame({ playerCount: 2, promo: true }, "promo");
    while (s.phase === "setup") {
        const d = s.pending.filter(isKeepDecision)[0];
        s = applyMove(s, d.seat, { t: "keepCards", keep: d.options.slice(0, 4) }).state;
    }
    return s;
}

describe("水亲和", () => {
    it("萌宠园挨着水：萌宠 +3、水亲和 +2", () => {
        const s = promoGame();
        placeBuilding(s, s.turn!, "pettingZoo", { water: 1 });
        const r = playAnimal(s, "341");
        expect(gained(r, "appeal", "341")).toBe(5);
    });

    it("萌宠园不挨着水：只有萌宠 +3", () => {
        const s = promoGame();
        const seat = s.turn!;
        const p = s.players[seat];
        const dry = candidatePlacements(p, "pettingZoo").find((hexes) => adjacentTerrain(p, hexes).water === 0)!;
        p.buildings.push({ type: "pettingZoo", hexes: [...dry] });
        const r = playAnimal(s, "341");
        expect(gained(r, "appeal", "341")).toBe(3);
    });
});

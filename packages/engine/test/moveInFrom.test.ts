// 搬动物进特殊饲养区：从哪个饲养区搬由玩家挑（12-18 10:50）
import { describe, expect, it } from "vitest";
import { ANIMALS, applyMove, checkInvariants, moveInPendingChoice, validateMove, type GameState, type Move } from "../src/ark/index.js";
import { started, takeOut } from "./helpers.js";
import { placeBuilding } from "./abilities/play.js";

/** 两只能进爬行馆的爬行动物住标准饲养区，两个有动物的 3 格饲养区，刚造好爬行馆，排了"搬进去"的决定 */
function scene() {
    const s = started(2, "movein-from");
    const me = s.turn!;
    const p = s.players[me];
    const reptiles = ANIMALS.filter((a) => a.source === "Base" && (a.specialEnclosures ?? []).some((e) => e.type === "Reptile House") && a.size <= 3 && !(a.rock ?? 0) && !(a.water ?? 0)).slice(0, 2);
    for (const a of reptiles) {
        takeOut(s, a.id);
        p.animals.push({ card: a.id, housing: "standard", tokens: 0 });
    }
    p.buildings = p.buildings.filter((b) => !b.type.startsWith("enclosure"));
    const e1 = placeBuilding(s, me, "enclosure3", {}, true);
    const e2 = placeBuilding(s, me, "enclosure3", {}, true);
    const house = placeBuilding(s, me, "reptileHouse");
    s.pending.push({ id: "mi", seat: me, kind: "moveIn", building: "reptileHouse", hexes: house });
    expect(checkInvariants(s)).toEqual([]);
    return { s, me, reptiles, e1, e2 };
}
const move = (cards: string[], from?: (string | null)[]): Move => ({ t: "decide", id: "mi", choice: { kind: "moveIn", cards, ...(from ? { from } : {}) } });
const occupied = (s: GameState, me: number, hex: string) => s.players[me].buildings.find((b) => b.hexes.includes(hex))!.occupied;

describe("搬进特殊饲养区时挑从哪搬", () => {
    it("搬一只：两个都能翻，挑第二个；不写自动挑", () => {
        const { s, me, reptiles, e1, e2 } = scene();
        const b = s.players[me].buildings.find((x) => x.type === "reptileHouse")!;
        expect(moveInPendingChoice(s, me, b, [reptiles[0].id])).toMatchObject({ card: reptiles[0].id });
        expect(moveInPendingChoice(s, me, b, [reptiles[0].id], [e2[0]])).toBe(null);
        const r = applyMove(s, me, move([reptiles[0].id], [e2[0]]));
        expect(checkInvariants(r.state)).toEqual([]);
        expect([occupied(r.state, me, e1[0]), occupied(r.state, me, e2[0])]).toEqual([true, false]);
        expect(validateMove(s, me, move([reptiles[0].id]))).toBe(null);
    });

    it("搬两只：第一只挑了，第二只只剩一个能翻，不用挑", () => {
        const { s, me, reptiles, e1, e2 } = scene();
        const b = s.players[me].buildings.find((x) => x.type === "reptileHouse")!;
        const cards = reptiles.map((a) => a.id);
        expect(moveInPendingChoice(s, me, b, cards, [e1[0], null])).toBe(null);
        const r = applyMove(s, me, move(cards, [e1[0], null]));
        expect([occupied(r.state, me, e1[0]), occupied(r.state, me, e2[0])]).toEqual([false, false]);
    });

    it("挑不能翻的、张数对不上：不行", () => {
        const { s, me, reptiles, e1 } = scene();
        const house = s.players[me].buildings.find((x) => x.type === "reptileHouse")!;
        expect(validateMove(s, me, move([reptiles[0].id], [house.hexes[0]]))).toBe("wrong-enclosure");
        expect(validateMove(s, me, move([reptiles[0].id], [e1[0], null]))).toBe("wrong-choice");
    });
});

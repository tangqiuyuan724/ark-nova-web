// 炫耀：如果可以，免费放鸟禽馆，不用建造 II；别的放置规则照常；已经有了、放不下就不问
import { describe, expect, it } from "vitest";
import { candidatePlacements, freePlacements, getLegalMoves, validatePlacement } from "../../src/ark/index.js";
import { addAnimal, addBuilding, started } from "../helpers.js";
import { answer, playAnimal, tryAnswer } from "./play.js";

function emu() {
    const s = started();
    const seat = s.turn!;
    for (const [id, size] of [["447", 4], ["450", 2]] as const) addAnimal(s, seat, id, size); // 两个大洋洲图标（鸸鹋要）
    return { s, seat };
}

describe("炫耀", () => {
    it("鸸鹋：建造卡没升级也能免费放鸟禽馆", () => {
        const { s, seat } = emu();
        const r = playAnimal(s, "514");
        expect(r.state.players[seat].actionSlots.find((c) => c.type === "build")!.upgraded).toBe(false);
        expect(r.state.pending.find((d) => d.kind === "placeBuilding")).toMatchObject({ seat, card: "514", keyword: "PEACOCKING", buildings: ["largeBirdAviary"], remaining: 1, ignoreBuildII: true });
        const hexes = freePlacements(r.state, seat, "largeBirdAviary", true)[0];
        // 平时（不是炫耀）没升级放不了；炫耀也不能盖建造 II 才能盖的格子
        const p = r.state.players[seat];
        expect(validatePlacement(p, "largeBirdAviary", hexes, false)).toBe("needs-build-ii");
        const onBuildII = candidatePlacements(p, "largeBirdAviary").find((h) => validatePlacement(p, "largeBirdAviary", h, false, true) === "build-ii-space");
        expect(onBuildII).toBeDefined();
        expect(tryAnswer(r.state, "placeBuilding", { kind: "placeBuilding", building: "largeBirdAviary", hexes: onBuildII! })).toBe("build-ii-space");
        expect(tryAnswer(r.state, "placeBuilding", { kind: "placeBuilding", building: "kiosk", hexes: [hexes[0]] })).toBe("wrong-building");
        const money = r.state.players[seat].money;
        const r2 = answer(r.state, "placeBuilding", { kind: "placeBuilding", building: "largeBirdAviary", hexes });
        expect(r2.state.players[seat].buildings.at(-1)).toEqual({ type: "largeBirdAviary", hexes });
        expect(r2.state.players[seat].money).toBe(money);
        expect(r2.state.pending.some((d) => d.kind === "placeBuilding")).toBe(false);
    });

    it("放好鸟禽馆以后，标准饲养区里能住鸟禽馆的鸟可以搬进去（和建造一样，M4-3-1）", () => {
        const { s, seat } = emu();
        addAnimal(s, seat, "496", 3); // 秃鹳：住标准饲养区，也能住鸟禽馆
        const r = playAnimal(s, "514");
        const hexes = freePlacements(r.state, seat, "largeBirdAviary", true)[0];
        const r2 = answer(r.state, "placeBuilding", { kind: "placeBuilding", building: "largeBirdAviary", hexes });
        expect(r2.state.pending.find((d) => d.kind === "moveIn")).toMatchObject({ seat, building: "largeBirdAviary", hexes });
        const r3 = answer(r2.state, "moveIn", { kind: "moveIn", cards: ["496"] });
        expect(r3.state.players[seat].animals.find((a) => a.card === "496")).toMatchObject({ housing: "largeBirdAviary", tokens: 1 });
    });

    it("可以不放；已经有鸟禽馆就不问", () => {
        const { s, seat } = emu();
        const r = playAnimal(s, "514");
        const legal = getLegalMoves(r.state, seat).filter((m) => m.t === "decide" && m.choice.kind === "placeBuilding");
        expect(legal).toContainEqual(expect.objectContaining({ choice: { kind: "placeBuilding" } }));
        answer(r.state, "placeBuilding", { kind: "placeBuilding" });

        const t = emu();
        addBuilding(t.s, t.seat, "largeBirdAviary");
        const r2 = playAnimal(t.s, "514");
        expect(r2.state.pending.some((d) => d.kind === "placeBuilding")).toBe(false);
    });
});

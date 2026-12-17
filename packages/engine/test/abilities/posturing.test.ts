// 姿态 X：最多 X 次，每次免费放 1 个贩售亭或休憩亭；照常的放置规则，有放置奖励；一个一个放，可以提前停
import { describe, expect, it } from "vitest";
import { candidatePlacements, freePlacements, getLegalMoves, validatePlacement, type GameState } from "../../src/ark/index.js";
import { started } from "../helpers.js";
import { answer, playAnimal, tryAnswer } from "./play.js";

/** 一个能放这种建筑的位置（挑最后一个） */
function spot(s: GameState, building: "pavilion"): string[] {
    const all = freePlacements(s, s.turn!, building, false);
    return all[all.length - 1];
}

describe("姿态", () => {
    it("小红鹳（姿态 1）：免费放一个休憩亭 → +1 吸引力，不花钱；放完就没了", () => {
        const s = started();
        const seat = s.turn!;
        const r = playAnimal(s, "497");
        expect(r.state.pending.find((d) => d.kind === "placeBuilding")).toMatchObject({ seat, card: "497", keyword: "POSTURING", buildings: ["kiosk", "pavilion"], remaining: 1 });
        const money = r.state.players[seat].money;
        const appeal = r.state.players[seat].appeal;
        const hexes = spot(r.state, "pavilion");
        const r2 = answer(r.state, "placeBuilding", { kind: "placeBuilding", building: "pavilion", hexes });
        const p = r2.state.players[seat];
        expect(p.buildings.at(-1)).toEqual({ type: "pavilion", hexes });
        expect(p.money).toBe(money);
        expect(p.appeal).toBeGreaterThanOrEqual(appeal + 1);
        expect(r2.events).toContainEqual({ type: "built", seat, building: "pavilion", hexes, cost: 0 });
        expect(r2.state.pending.some((d) => d.kind === "placeBuilding")).toBe(false);
    });

    it("金刚鹦鹉（姿态 3）：放一个还能接着放；可以提前停", () => {
        const s = started();
        const seat = s.turn!;
        s.players[seat].partnerZoos.push("americas");
        let st = playAnimal(s, "508").state;
        st = answer(st, "placeBuilding", { kind: "placeBuilding", building: "pavilion", hexes: spot(st, "pavilion") }).state;
        expect(st.pending.find((d) => d.kind === "placeBuilding")).toMatchObject({ remaining: 2 });
        st = answer(st, "placeBuilding", { kind: "placeBuilding" }).state;
        expect(st.pending.some((d) => d.kind === "placeBuilding")).toBe(false);
    });

    it("照常的放置规则：贩售亭之间要隔开；只能放贩售亭、休憩亭", () => {
        const s = started();
        const seat = s.turn!;
        s.players[seat].partnerZoos.push("americas");
        const st = playAnimal(s, "508").state;
        // 离已有的贩售亭太近的格子不能放贩售亭
        const p = st.players[seat];
        const tooClose = candidatePlacements(p, "kiosk").find((h) => validatePlacement(p, "kiosk", h, false) === "kiosk-too-close")!;
        expect(tryAnswer(st, "placeBuilding", { kind: "placeBuilding", building: "kiosk", hexes: tooClose })).toBe("kiosk-too-close");
        expect(tryAnswer(st, "placeBuilding", { kind: "placeBuilding", building: "enclosure1", hexes: spot(st, "pavilion") })).toBe("wrong-building");
        expect(tryAnswer(st, "placeBuilding", { kind: "placeBuilding", building: "kiosk" })).toBe("wrong-choice");
        // 合法走法：不放了 + 每种能放的位置
        const legal = getLegalMoves(st, seat).filter((m) => m.t === "decide" && m.choice.kind === "placeBuilding");
        expect(legal).toHaveLength(1 + freePlacements(st, seat, "kiosk", false).length + freePlacements(st, seat, "pavilion", false).length);
    });
});

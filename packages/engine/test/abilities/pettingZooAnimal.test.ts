// 萌宠动物（说明册）：第 1 只 +3、第 2 只 +6、第 3 只 +9 吸引力。M1 漏了，M4-1 补上
import { describe, expect, it } from "vitest";
import { started } from "../helpers.js";
import { gained, playAnimal } from "./play.js";

describe("萌宠动物", () => {
    it("家山羊、绵羊、马：分别 +3、+6、+9 吸引力，不弹手动结算", () => {
        let s = started();
        const seat = s.turn!;
        const got: number[] = [];
        for (const id of ["519", "520", "521"]) {
            s.acted = false;
            const before = s.players[seat].appeal;
            const r = playAnimal(s, id);
            got.push(r.state.players[seat].appeal - before);
            expect(gained(r, "appeal", id)).toBe(got.at(-1));
            expect(r.state.pending.filter((d) => d.kind === "manual")).toEqual([]);
            expect(r.events.some((e) => e.type === "ability" && e.keyword === "PETTING_ZOO_ANIMAL" && e.card === id)).toBe(true);
            s = r.state;
        }
        expect(got).toEqual([3, 6, 9]);
    });
});

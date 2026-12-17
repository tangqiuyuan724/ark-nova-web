// 群居：你的动物园里每个食肉图标 +1 吸引力（算上这只），别人的不算
import { describe, expect, it } from "vitest";
import { addAnimal, started } from "../helpers.js";
import { gained, playAnimal } from "./play.js";

describe("群居", () => {
    it("狼：自己已经有耳廓狐、狞猫（2 个食肉图标），加上狼自己 = 3 个，+3；别人的食肉动物不算", () => {
        const s = started();
        const seat = s.turn!;
        const other = s.turnOrder.find((x) => x !== seat)!;
        addAnimal(s, seat, "405", 1); // 耳廓狐：1 个食肉
        addAnimal(s, seat, "404", 2); // 狞猫：1 个食肉
        addAnimal(s, other, "401", 5); // 别人的猎豹：不算
        const r = playAnimal(s, "417");
        expect(gained(r, "appeal", "417")).toBe(3);
    });
});

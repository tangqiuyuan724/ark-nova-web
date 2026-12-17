// 呼唤：唤醒 1 个工人；都唤醒了就没效果
import { describe, expect, it } from "vitest";
import { started } from "../helpers.js";
import { playAnimal } from "./play.js";

describe("呼唤", () => {
    it("新澳海狗：躺着的工人少 1 个、能用的多 1 个；都唤醒了就什么都不变", () => {
        const s = started();
        const seat = s.turn!;
        const w = { ...s.players[seat].workers };
        const r = playAnimal(s, "421");
        expect(r.state.players[seat].workers).toMatchObject({ lying: w.lying - 1, active: w.active + 1 });

        const s2 = started();
        const me2 = s2.turn!;
        const w2 = s2.players[me2].workers;
        w2.active += w2.lying;
        w2.lying = 0;
        const r2 = playAnimal(s2, "421");
        expect(r2.state.players[me2].workers).toMatchObject({ lying: 0, active: w2.active });
    });
});

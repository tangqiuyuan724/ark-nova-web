// 跳跃 X：休息标记推 X 格，拿 X 元；推到终点叫休息、拿 1 个 X 标记；推过头的格数不算，钱照样 X
import { describe, expect, it } from "vitest";
import { animalById } from "../../src/ark/index.js";
import { started } from "../helpers.js";
import { gained, playAnimal } from "./play.js";

describe("跳跃", () => {
    it("美洲狮（跳跃 3）：休息标记推 3 格，拿 3 元", () => {
        const s = started();
        const seat = s.turn!;
        const before = s.board.breakRemaining;
        const r = playAnimal(s, "413");
        expect(r.state.board.breakRemaining).toBe(before - 3);
        expect(gained(r, "money", "413")).toBe(3);
        expect(r.state.players[seat].money).toBe(200 - animalById("413")!.price + 3);
    });

    it("只差 2 格：推到终点、叫休息、拿 1 个 X 标记；钱照样拿 3", () => {
        const s = started();
        const seat = s.turn!;
        s.board.breakRemaining = 2;
        const r = playAnimal(s, "413");
        expect(r.state.board.breakRemaining).toBe(0);
        expect(r.state.board.breakCalledBy).toBe(seat);
        expect(r.state.players[seat].xTokens).toBe(1);
        expect(gained(r, "money", "413")).toBe(3);
    });
});

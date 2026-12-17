// 招商：展示区里所有赞助商牌拿进手牌，不看声望范围；拿空的格子回合结束才补
import { describe, expect, it } from "vitest";
import { applyMove, sponsorById } from "../../src/ark/index.js";
import { addAnimal, started, toDisplay } from "../helpers.js";
import { playAnimal } from "./play.js";

describe("招商", () => {
    it("麝牛：展示区第 1 格、第 6 格的赞助商都拿走（第 6 格在声望范围外也拿），别的不动", () => {
        const s = started();
        const seat = s.turn!;
        addAnimal(s, seat, "438", 3); // 驯鹿：美洲（麝牛要 1 个美洲）
        // 展示区先清成没有赞助商，再放两张
        const sponsors = ["201", "205"];
        s.board.display.forEach((c, i) => {
            if (c !== null && sponsorById(c) !== undefined) toDisplay(s, i, ["405", "404", "406", "407", "408", "409"][i]);
        });
        toDisplay(s, 0, sponsors[0]);
        toDisplay(s, 5, sponsors[1]);
        const others = s.board.display.filter((c, i) => i !== 0 && i !== 5);
        const r = playAnimal(s, "437");
        const p = r.state.players[seat];
        expect(p.hand).toEqual(expect.arrayContaining(sponsors));
        expect(r.state.board.display[0]).toBeNull();
        expect(r.state.board.display[5]).toBeNull();
        expect(r.state.board.display.filter((c, i) => i !== 0 && i !== 5)).toEqual(others);
        // 回合结束补上
        const after = applyMove(r.state, seat, { t: "endTurn" }).state;
        expect(after.board.display.every((c) => c !== null)).toBe(true);
    });
});

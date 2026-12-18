// 创造力的三种：拿 1 个 X 标记；熊（所有人的动物园，最多 3）；灵长（自己 1/3/5 个 → 1/2/3）
import { describe, expect, it } from "vitest";
import { primateXTokens } from "../../src/ark/index.js";
import { addAnimal, started, takeOut } from "../helpers.js";
import { playAnimal } from "./play.js";

describe("创造力", () => {
    it("南浣熊：拿 1 个 X 标记；手上满 5 个就不加", () => {
        const s = started();
        const seat = s.turn!;
        const r = playAnimal(s, "414");
        expect(r.state.players[seat].xTokens).toBe(1);
        const s2 = started();
        s2.players[s2.turn!].xTokens = 5;
        expect(playAnimal(s2, "414").state.players[s2.turn!].xTokens).toBe(5);
    });

    it("灰棕熊：所有人的动物园里的熊图标（算上它自己），最多 3 个 X 标记；还唤醒 1 个工人（呼唤）", () => {
        const s = started();
        const seat = s.turn!;
        const other = s.turnOrder.find((x) => x !== seat)!;
        addAnimal(s, seat, "401", 5); // 猎豹：2 个食肉，灰棕熊要 2 个食肉
        addAnimal(s, other, "415", 1); // 别人的北美浣熊：熊
        const lying = s.players[seat].workers.lying;
        const r = playAnimal(s, "411");
        const p = r.state.players[seat];
        expect(p.xTokens).toBe(2);
        expect(p.workers.lying).toBe(lying - 1);
        // 熊多了也只拿 3 个
        const s2 = started();
        const me2 = s2.turn!;
        const o2 = s2.turnOrder.find((x) => x !== me2)!;
        addAnimal(s2, me2, "401", 5);
        for (const [id, size] of [["408", 3], ["415", 1], ["416", 5]] as const) addAnimal(s2, o2, id, size);
        expect(playAnimal(s2, "411").state.players[me2].xTokens).toBe(3);
    });

    it("灵长：1 / 3 / 5 个灵长图标拿 1 / 2 / 3 个", () => {
        expect([0, 1, 2, 3, 4, 5, 9].map(primateXTokens)).toEqual([0, 1, 1, 2, 2, 3, 3]);
        const s = started();
        const seat = s.turn!;
        addAnimal(s, seat, "465", 1); // 金狮面狨：灵长（棕蜘蛛猴要 1 个灵长）
        addAnimal(s, seat, "467", 2);
        // 加上棕蜘蛛猴自己 = 3 个灵长 → 2 个
        expect(playAnimal(s, "464").state.players[seat].xTokens).toBe(2);
    });

    it("灵长：赞助商牌上的灵长图标也算（12-18 11:15）", () => {
        const s = started(2, "inv-sponsor");
        const seat = s.turn!;
        takeOut(s, "236"); // 灵长类专家：牌上 1 个灵长图标
        s.players[seat].sponsors.push("236");
        addAnimal(s, seat, "465", 1);
        // 赞助商 1 + 金狮面狨 1 + 棕蜘蛛猴自己 1 = 3 个 → 2 个
        expect(playAnimal(s, "464").state.players[seat].xTokens).toBe(2);
    });
});

// 标志性动物：所有人的动物园里每个这个大洲的图标 +1 吸引力，最多 8。伙伴动物园的大洲图标也算
import { describe, expect, it } from "vitest";
import { addAnimal, started } from "../helpers.js";
import { gained, playAnimal } from "./play.js";

describe("标志性动物", () => {
    it("猞猁（欧洲）：自己 2 个、对手 1 个欧洲图标，再加对手的欧洲伙伴动物园、猞猁自己 = 5 个，+5", () => {
        const s = started();
        const seat = s.turn!;
        const other = s.turnOrder.find((x) => x !== seat)!;
        addAnimal(s, seat, "417", 4); // 狼：欧洲
        addAnimal(s, seat, "419", 2); // 欧洲獾：欧洲（猞猁要 2 个欧洲才能打）
        addAnimal(s, other, "443", 3); // 别人的马鹿：欧洲
        s.players[other].partnerZoos.push("europe");
        s.board.partnerZoos = s.board.partnerZoos.filter((c) => c !== "europe");
        const r = playAnimal(s, "418");
        expect(gained(r, "appeal", "418")).toBe(5);
    });

    it("最多 8", () => {
        const s = started();
        const seat = s.turn!;
        const other = s.turnOrder.find((x) => x !== seat)!;
        // 欧洲野牛有 2 个欧洲图标
        for (const [id, size, who] of [["417", 4, seat], ["419", 2, seat], ["441", 5, other], ["443", 3, other], ["444", 2, other], ["445", 1, other]] as const) addAnimal(s, who, id, size);
        const r = playAnimal(s, "418");
        expect(gained(r, "appeal", "418")).toBe(8);
    });
});

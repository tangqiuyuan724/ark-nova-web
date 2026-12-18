// M7-0 海洋世界开关：牌堆、基础项目、终局计分卡按开关加；关着时和原来一样
import { describe, expect, it } from "vitest";
import { ANIMALS, applyMove, ANIMAL_CATEGORIES, baseProjectCards, checkInvariants, createGame, finalScoringCards, getLegalMoves, pickRandomMove, projectIconCount, seatsToAct, zooDeckCards } from "../../src/ark/index.js";
import { seeded, started } from "../helpers.js";

describe("海洋世界开关（M7-0）", () => {
    it("关着：牌堆 212 张、基础项目 12 张、终局计分卡 11 张，和 M5 一样", () => {
        expect(zooDeckCards({ playerCount: 2 })).toHaveLength(212);
        expect(baseProjectCards({ playerCount: 2 })).toHaveLength(12);
        expect(finalScoringCards({ playerCount: 2 })).toHaveLength(11);
    });

    it("开着：多 32 只海洋动物、16 张赞助商；基础项目多 133；终局计分卡多 6 张", () => {
        const o = { playerCount: 2 as const, marine: true };
        expect(zooDeckCards(o)).toHaveLength(212 + 32 + 16);
        expect(baseProjectCards(o)).toContain("133");
        expect(baseProjectCards(o)).toHaveLength(13);
        expect(finalScoringCards(o)).toHaveLength(17);
    });

    it("同一个种子，关着开局和原来一模一样（开关不写 = false）", () => {
        const a = createGame({ playerCount: 3 }, "m70-same");
        const b = createGame({ playerCount: 3, marine: false }, "m70-same");
        expect({ ...b, options: a.options }).toEqual(a);
    });

    it("各种动物类目算上海洋类", () => {
        expect(ANIMAL_CATEGORIES).toContain("seaAnimal");
        const s = started(2, "m70-cat");
        const p = s.players[s.turn!];
        const before = projectIconCount(p, "all-animals");
        // 只有海洋类图标的那张（海洋浮游生物这类）放进动物园，类目多 1 种
        const sea = ANIMALS.find((a) => a.source === "Marine World" && a.tags.every((t) => t === "seaAnimal"))!;
        p.animals.push({ card: sea.id, housing: "standard", tokens: 0 });
        expect(projectIconCount(p, "all-animals")).toBe(before + 1);
    });

    it("开着海洋随机打完一局，不变量一直成立", () => {
        const random = seeded(7);
        let s = createGame({ playerCount: 2, marine: true }, "m70-walk");
        for (let i = 0; i < 4000 && s.phase !== "ended"; i++) {
            const seats = seatsToAct(s);
            const seat = seats[Math.floor(random() * seats.length)];
            s = applyMove(s, seat, pickRandomMove(getLegalMoves(s, seat), random)).state;
            if (i % 5 === 0) expect(checkInvariants(s)).toEqual([]);
        }
        expect(s.phase).toBe("ended");
    }, 120_000);
});

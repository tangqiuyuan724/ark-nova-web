// 支配："灵长类"基础保护项目（108）还在没翻开的那一叠里就拿进手牌；在场上就没效果。拿到手可以用协会行动打出来
import { describe, expect, it } from "vitest";
import { applyMove, checkInvariants, eventsForViewer, toPlayerView, HIDDEN } from "../../src/ark/index.js";
import { addAnimal, putCard, settle, showBaseProjects, started } from "../helpers.js";
import { playAnimal } from "./play.js";

function withPrimates(s: ReturnType<typeof started>) {
    const seat = s.turn!;
    addAnimal(s, seat, "465", 1); // 两只灵长（长鼻猴要 2 个灵长 + 动物 II）
    addAnimal(s, seat, "467", 2);
    return seat;
}

describe("支配", () => {
    it("长鼻猴：108 在没翻开的那一叠里 → 拿进手牌，那一叠少一张；拿的是「灵长类」大家都知道，那一叠还是背面", () => {
        const s = started();
        showBaseProjects(s, ["101", "102", "103"]);
        const seat = withPrimates(s);
        const pile = s.board.baseProjectPile.length;
        const r = playAnimal(s, "451");
        expect(r.state.players[seat].hand).toContain("108");
        expect(r.state.board.baseProjectPile).not.toContain("108");
        expect(r.state.board.baseProjectPile.length).toBe(pile - 1);
        expect(r.events).toContainEqual({ type: "tookBaseProject", seat, card: "108" });
        const other = r.state.turnOrder.find((x) => x !== seat)!;
        expect(toPlayerView(r.state, other).board.baseProjectPile.every((c) => c === HIDDEN)).toBe(true);
        expect(eventsForViewer(r.events, other)).toContainEqual({ type: "tookBaseProject", seat, card: "108" });

        // 拿到手的项目用协会行动打出来：放到协会板上方（长鼻猴给的保护点走过 2 格有个奖励要先答掉）
        const s2 = settle(r.state, seat);
        s2.acted = false;
        putCard(s2, seat, "association", 4);
        const p = s2.players[seat];
        p.workers.active += p.workers.lying;
        p.workers.lying = 0;
        const support = { card: "108", from: "hand" as const, slot: 2, token: 0 };
        const r2 = applyMove(s2, seat, { t: "association", x: 0, tasks: [{ task: "project", support }] });
        expect(r2.state.board.projects[0].card).toBe("108");
        expect(checkInvariants(r2.state)).toEqual([]);
    });

    it("108 已经翻开在协会板下方：没效果", () => {
        const s = started();
        showBaseProjects(s, ["108", "102", "103"]);
        const seat = withPrimates(s);
        const hand = [...s.players[seat].hand, "451"];
        const r = playAnimal(s, "451");
        expect(r.state.players[seat].hand.sort()).toEqual(hand.filter((c) => c !== "451").sort());
    });
});

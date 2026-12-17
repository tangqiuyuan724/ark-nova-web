// 洞察力 4：从牌库抽 4 张（只有自己看得到），留 2 张进手牌，别的进弃牌堆
import { describe, expect, it } from "vitest";
import { eventsForViewer, HIDDEN, toPlayerView } from "../../src/ark/index.js";
import { started } from "../helpers.js";
import { answer, deckTop, otherOf, playAnimal, tryAnswer } from "./play.js";

describe("洞察力", () => {
    it("仓鸮：抽牌库顶 4 张，留 2 张，另外 2 张进弃牌堆；别人看不到", () => {
        const s = started();
        const seat = s.turn!;
        deckTop(s, ["401", "201", "402", "202"]);
        const r = playAnimal(s, "513");
        expect(r.state.pending.find((x) => x.kind === "chooseCards")).toMatchObject({ seat, card: "513", keyword: "PERCEPTION_4", options: ["401", "201", "402", "202"], keep: 2 });
        const other = otherOf(s, seat);
        expect(toPlayerView(r.state, other).pending.find((x) => x.kind === "chooseCards")).toMatchObject({ options: [HIDDEN, HIDDEN, HIDDEN, HIDDEN] });
        expect(eventsForViewer(r.events, other).find((e) => e.type === "lookedAtCards")).toMatchObject({ cards: [HIDDEN, HIDDEN, HIDDEN, HIDDEN] });
        // 自己那份看得到
        expect(toPlayerView(r.state, seat).pending.find((x) => x.kind === "chooseCards")).toMatchObject({ options: ["401", "201", "402", "202"] });

        expect(tryAnswer(r.state, "chooseCards", { kind: "chooseCards", cards: ["401"] })).toBe("wrong-count");
        expect(tryAnswer(r.state, "chooseCards", { kind: "chooseCards", cards: ["401", "401"] })).toBe("duplicate-card");
        const r2 = answer(r.state, "chooseCards", { kind: "chooseCards", cards: ["201", "402"] });
        expect(r2.state.players[seat].hand).toEqual(expect.arrayContaining(["201", "402"]));
        expect(r2.state.board.discard.slice(-2)).toEqual(["401", "202"]);
    });

    it("牌库加弃牌堆只剩 2 张：两张都留，不用选", () => {
        const s = started();
        const seat = s.turn!;
        const other = otherOf(s, seat);
        const b = s.board;
        // 只留 2 张，别的都塞给对手
        const keep = b.deck.splice(0, 2);
        s.players[other].hand.push(...b.deck.splice(0), ...b.discard.splice(0));
        b.deck = keep;
        const r = playAnimal(s, "513");
        expect(r.state.pending.some((x) => x.kind === "chooseCards")).toBe(false);
        expect(r.state.players[seat].hand).toEqual(expect.arrayContaining(keep));
    });
});

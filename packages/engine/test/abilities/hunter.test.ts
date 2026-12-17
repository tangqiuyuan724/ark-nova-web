// 狩猎 X：翻开牌库顶 X 张（大家都看得到），留 1 张动物，别的进弃牌堆。一张动物都没有就全弃；只有 1 张就直接留
import { describe, expect, it } from "vitest";
import { eventsForViewer, toPlayerView, validateUndo } from "../../src/ark/index.js";
import { addAnimal, started } from "../helpers.js";
import { answer, deckTop, otherOf, playAnimal, tryAnswer } from "./play.js";

describe("狩猎", () => {
    it("狞猫（狩猎 2）：翻开两张动物 → 挑一张进手牌，另一张进弃牌堆；翻开的大家都看得到", () => {
        const s = started();
        const seat = s.turn!;
        deckTop(s, ["402", "405"]);
        const r = playAnimal(s, "404");
        const d = r.state.pending.find((x) => x.kind === "chooseCards");
        expect(d).toMatchObject({ seat, card: "404", keyword: "HUNTER", value: 2, options: ["402", "405"], keep: 1, animalsOnly: true, shown: true });
        const other = otherOf(s, seat);
        expect(eventsForViewer(r.events, other)).toContainEqual({ type: "lookedAtCards", seat, card: "404", keyword: "HUNTER", cards: ["402", "405"], from: "deck", privateTo: null });
        expect(toPlayerView(r.state, other).pending.find((x) => x.kind === "chooseCards")).toMatchObject({ options: ["402", "405"] });
        // 翻开过牌：这一步撤销不了
        expect(validateUndo(r.state, seat, { seat, events: r.events })).toBe("reveals-info");

        const discard = r.state.board.discard.length;
        const r2 = answer(r.state, "chooseCards", { kind: "chooseCards", cards: ["405"] });
        expect(r2.state.players[seat].hand).toContain("405");
        expect(r2.state.board.discard.length).toBe(discard + 1);
        expect(r2.state.board.discard.at(-1)).toBe("402");
        expect(r2.events).toContainEqual({ type: "choseCards", seat, card: "404", keyword: "HUNTER", kept: ["405"], discarded: ["402"], privateTo: null });
        // 留的是哪张大家都看得到
        expect(eventsForViewer(r2.events, other).find((e) => e.type === "choseCards")).toMatchObject({ kept: ["405"] });
    });

    it("美洲豹（狩猎 4）：只能留动物；张数要正好 1 张；不能留没翻开的", () => {
        const s = started();
        addAnimal(s, s.turn!, "438", 3); // 驯鹿：美洲（美洲豹要 1 个美洲图标）
        deckTop(s, ["402", "201", "405", "202"]);
        const r = playAnimal(s, "412");
        expect(r.state.pending.find((x) => x.kind === "chooseCards")).toMatchObject({ options: ["402", "201", "405", "202"], keep: 1 });
        expect(tryAnswer(r.state, "chooseCards", { kind: "chooseCards", cards: ["201"] })).toBe("not-an-animal");
        expect(tryAnswer(r.state, "chooseCards", { kind: "chooseCards", cards: ["402", "405"] })).toBe("wrong-count");
        expect(tryAnswer(r.state, "chooseCards", { kind: "chooseCards", cards: [] })).toBe("wrong-count");
        expect(tryAnswer(r.state, "chooseCards", { kind: "chooseCards", cards: ["406"] })).toBe("not-in-options");
        const r2 = answer(r.state, "chooseCards", { kind: "chooseCards", cards: ["402"] });
        expect(r2.state.board.discard.slice(-3)).toEqual(["201", "405", "202"]);
    });

    it("翻开的只有 1 张动物：直接留它，不用选", () => {
        const s = started();
        const seat = s.turn!;
        deckTop(s, ["201", "405"]);
        const r = playAnimal(s, "404");
        expect(r.state.pending.some((x) => x.kind === "chooseCards")).toBe(false);
        expect(r.state.players[seat].hand).toContain("405");
        expect(r.state.board.discard.at(-1)).toBe("201");
    });

    it("一张动物都没有：全进弃牌堆", () => {
        const s = started();
        const seat = s.turn!;
        deckTop(s, ["201", "202"]);
        const hand = s.players[seat].hand.length;
        const r = playAnimal(s, "404");
        expect(r.state.players[seat].hand.length).toBe(hand); // 打出去 1 张（狞猫是 play.ts 发到手上的），没拿到
        expect(r.state.board.discard.slice(-2)).toEqual(["201", "202"]);
        expect(r.events).toContainEqual({ type: "choseCards", seat, card: "404", keyword: "HUNTER", kept: [], discarded: ["201", "202"], privateTo: null });
    });
});

// 日光浴 X：卖最多 X 张手牌，每张 4 元（进弃牌堆，只有自己知道卖了哪几张）。可以不卖；手里没牌不问
import { describe, expect, it } from "vitest";
import { eventsForViewer, HIDDEN, moveForViewer, validateUndo } from "../../src/ark/index.js";
import { give, started } from "../helpers.js";
import { answer, otherOf, playAnimal, tryAnswer } from "./play.js";

describe("日光浴", () => {
    it("环尾狐猴（日光浴 3）：卖 2 张 → +8 元，两张进弃牌堆；别人只知道卖了 2 张；能撤销", () => {
        const s = started();
        const seat = s.turn!;
        give(s, seat, "201");
        give(s, seat, "202");
        const r = playAnimal(s, "454");
        expect(r.state.pending.find((x) => x.kind === "sellCards")).toMatchObject({ seat, card: "454", keyword: "SUN_BATHING", value: 3, max: 3 });
        const money = r.state.players[seat].money;
        const choice = { kind: "sellCards" as const, cards: ["201", "202"] };
        const r2 = answer(r.state, "sellCards", choice);
        const p = r2.state.players[seat];
        expect(p.money).toBe(money + 8);
        expect(p.hand).not.toContain("201");
        expect(r2.state.board.discard.slice(-2)).toEqual(["201", "202"]);
        const other = otherOf(s, seat);
        expect(eventsForViewer(r2.events, other).find((e) => e.type === "soldCards")).toMatchObject({ cards: [HIDDEN, HIDDEN] });
        expect(r2.events).toContainEqual({ type: "gain", seat, what: "money", amount: 8, why: "动物 454的日光浴 3" });
        expect(moveForViewer({ t: "decide", id: "x", choice }, seat, other)).toMatchObject({ choice: { cards: [HIDDEN, HIDDEN] } });
        // 卖牌没翻出新信息：能撤销
        expect(validateUndo(r2.state, seat, { seat, events: r2.events })).toBeNull();
    });

    it("最多卖 X 张；只能卖手里的；一张都不卖也行", () => {
        const s = started();
        const seat = s.turn!;
        for (const c of ["201", "202", "203", "204"]) give(s, seat, c);
        const r = playAnimal(s, "473"); // 鬣蜥（日光浴 2）
        expect(tryAnswer(r.state, "sellCards", { kind: "sellCards", cards: ["201", "202", "203"] })).toBe("wrong-count");
        expect(tryAnswer(r.state, "sellCards", { kind: "sellCards", cards: ["209"] })).toBe("not-in-hand");
        const money = r.state.players[seat].money;
        const r2 = answer(r.state, "sellCards", { kind: "sellCards", cards: [] });
        expect(r2.state.players[seat].money).toBe(money);
        expect(r2.events).toEqual([]);
    });

    it("打出来时手里没牌：不问", () => {
        const s = started();
        const seat = s.turn!;
        s.board.discard.push(...s.players[seat].hand.splice(0));
        const r = playAnimal(s, "473");
        expect(r.state.pending.some((x) => x.kind === "sellCards")).toBe(false);
    });
});

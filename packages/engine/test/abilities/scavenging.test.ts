// 食腐 X：弃牌堆洗一下，随机抽 X 张（只有自己看得到），留 1 张，别的放回弃牌堆。不够 X 张抽完为止；空的没效果
import { describe, expect, it } from "vitest";
import { eventsForViewer, HIDDEN, moveForViewer, toPlayerView, validateUndo } from "../../src/ark/index.js";
import { started, takeOut } from "../helpers.js";
import { answer, otherOf, playAnimal } from "./play.js";

/** 弃牌堆换成这几张（从别处拿过来，牌数不变；原来弃牌堆里的放回牌库底） */
function discardPile(s: ReturnType<typeof started>, ids: string[]) {
    s.board.deck.push(...s.board.discard.splice(0));
    for (const id of ids) takeOut(s, id);
    s.board.discard.push(...ids);
}

describe("食腐", () => {
    it("砂巨蜥（食腐 2）：从弃牌堆随机抽 2 张，留 1 张，另一张放回；只有自己看得到", () => {
        const s = started();
        const seat = s.turn!;
        discardPile(s, ["401", "402", "403", "404", "405"]);
        const rng = s.rng;
        const r = playAnimal(s, "490");
        const d = r.state.pending.find((x) => x.kind === "chooseCards");
        expect(d).toMatchObject({ seat, card: "490", keyword: "SCAVENGING", keep: 1 });
        if (d?.kind !== "chooseCards") throw new Error();
        expect(d.options).toHaveLength(2);
        expect(d.shown).toBeUndefined();
        expect(r.state.rng).not.toBe(rng); // 洗过
        expect(r.state.board.discard).toHaveLength(3);
        expect([...d.options, ...r.state.board.discard].sort()).toEqual(["401", "402", "403", "404", "405"]);
        // 别人看不到抽了哪两张
        const other = otherOf(s, seat);
        expect(toPlayerView(r.state, other).pending.find((x) => x.kind === "chooseCards")).toMatchObject({ options: [HIDDEN, HIDDEN] });
        expect(eventsForViewer(r.events, other).find((e) => e.type === "lookedAtCards")).toMatchObject({ cards: [HIDDEN, HIDDEN], from: "discard" });
        expect(validateUndo(r.state, seat, { seat, events: r.events })).toBe("reveals-info");

        const [keep, back] = d.options;
        const move = { t: "decide" as const, id: d.id, choice: { kind: "chooseCards" as const, cards: [keep] } };
        const r2 = answer(r.state, "chooseCards", move.choice);
        expect(r2.state.players[seat].hand).toContain(keep);
        expect(r2.state.board.discard).toContain(back);
        expect(r2.state.board.discard).toHaveLength(4);
        expect(eventsForViewer(r2.events, other).find((e) => e.type === "choseCards")).toMatchObject({ kept: [HIDDEN], discarded: [HIDDEN] });
        expect(moveForViewer(move, seat, other)).toMatchObject({ choice: { cards: [HIDDEN] } });
    });

    it("弃牌堆只有 1 张：直接留它；空的：没效果", () => {
        const s = started();
        const seat = s.turn!;
        discardPile(s, ["401"]);
        const r = playAnimal(s, "490");
        expect(r.state.pending.some((x) => x.kind === "chooseCards")).toBe(false);
        expect(r.state.players[seat].hand).toContain("401");
        expect(r.state.board.discard).toEqual([]);

        const s2 = started();
        discardPile(s2, []);
        const r2 = playAnimal(s2, "490");
        expect(r2.state.pending.some((x) => x.kind === "chooseCards")).toBe(false);
        expect(r2.events.some((e) => e.type === "lookedAtCards")).toBe(false);
    });
});

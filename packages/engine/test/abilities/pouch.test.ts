// 育儿袋 X：最多 X 张手牌压到这只动物下面，每张 +2 吸引力。压着的牌没作用；放归野外时一起进弃牌堆，吸引力不退
import { describe, expect, it } from "vitest";
import { checkInvariants, eventsForViewer, HIDDEN, releaseAnimal, toPlayerView, type GameEvent } from "../../src/ark/index.js";
import { give, started } from "../helpers.js";
import { answer, otherOf, playAnimal, tryAnswer } from "./play.js";

describe("育儿袋", () => {
    it("袋熊（育儿袋 1）：压 1 张 → +2 吸引力，牌在袋熊下面；别人只看到压了 1 张", () => {
        const s = started();
        const seat = s.turn!;
        give(s, seat, "201");
        const r = playAnimal(s, "450");
        expect(r.state.pending.find((x) => x.kind === "tuckCards")).toMatchObject({ seat, card: "450", keyword: "POUCH", max: 1 });
        expect(tryAnswer(r.state, "tuckCards", { kind: "tuckCards", cards: ["201", r.state.players[seat].hand[0]] })).toBe("wrong-count");
        const appeal = r.state.players[seat].appeal;
        const r2 = answer(r.state, "tuckCards", { kind: "tuckCards", cards: ["201"] });
        const p = r2.state.players[seat];
        expect(p.appeal).toBe(appeal + 2);
        expect(p.hand).not.toContain("201");
        expect(p.animals.find((a) => a.card === "450")?.under).toEqual(["201"]);
        const other = otherOf(s, seat);
        expect(toPlayerView(r2.state, other).players[seat].animals.find((a) => a.card === "450")?.under).toEqual([HIDDEN]);
        expect(toPlayerView(r2.state, seat).players[seat].animals.find((a) => a.card === "450")?.under).toEqual(["201"]);
        expect(eventsForViewer(r2.events, other).find((e) => e.type === "tuckedCards")).toMatchObject({ card: "450", cards: [HIDDEN] });
    });

    it("放归野外：压着的牌一起进弃牌堆，吸引力只退动物自己的", () => {
        const s = started();
        const seat = s.turn!;
        give(s, seat, "201");
        give(s, seat, "202");
        let st = playAnimal(s, "447").state; // 红袋鼠（育儿袋 2）
        st = answer(st, "tuckCards", { kind: "tuckCards", cards: ["201", "202"] }).state;
        const appeal = st.players[seat].appeal;
        const events: GameEvent[] = [];
        releaseAnimal(st, seat, "447", events);
        expect(st.players[seat].appeal).toBe(appeal - 7);
        expect(st.board.discard.slice(-3)).toEqual(["447", "201", "202"]);
        expect(checkInvariants(st)).toEqual([]);
    });
});

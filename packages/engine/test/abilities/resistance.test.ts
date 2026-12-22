// 抵抗：抽 2 张终局计分卡进手里（只有自己看得到），再从手里所有终局计分卡中弃 1 张放回那叠底下
import { describe, expect, it } from "vitest";
import { eventsForViewer, HIDDEN, toPlayerView } from "../../src/ark/index.js";
import { started } from "../helpers.js";
import { answer, otherOf, playAnimal } from "./play.js";

describe("抵抗", () => {
    it("非洲草原象：抽那叠最上面 2 张进手里，再从手里所有终局计分卡中弃 1 张放到底下；别人看不到", () => {
        const s = started();
        const seat = s.turn!;
        const top = s.board.finalScoringDeck.slice(0, 2);
        const mine = [...s.players[seat].finalScoring];
        const r = playAnimal(s, "426");
        expect(r.state.players[seat].finalScoring).toEqual([...mine, ...top]);
        expect(r.state.pending.find((x) => x.kind === "discardFinalScoring")).toMatchObject({ seat, kind: "discardFinalScoring" });
        const other = otherOf(s, seat);
        expect(toPlayerView(r.state, other).players[seat].finalScoring).toEqual([HIDDEN, HIDDEN, HIDDEN, HIDDEN]);
        expect(eventsForViewer(r.events, other).find((e) => e.type === "lookedAtCards")).toMatchObject({ cards: [HIDDEN, HIDDEN], from: "finalScoring" });

        // 可以弃原本手里就有的那张（mine[0]）
        const r2 = answer(r.state, "discardFinalScoring", { kind: "discardFinalScoring", card: mine[0] });
        expect(r2.state.players[seat].finalScoring).toEqual([...mine.slice(1), ...top]);
        expect(r2.state.board.finalScoringDeck.at(-1)).toBe(mine[0]);
        expect(r2.state.players[seat].hand).not.toContain(top[0]);
        expect(r2.state.players[seat].hand).not.toContain(top[1]);
        expect(r2.events.find((e) => e.type === "finalScoringDiscarded")).toMatchObject({ seat, card: mine[0], privateTo: seat });
    });

    it("那叠只剩 1 张：直接留它", () => {
        const s = started();
        const seat = s.turn!;
        s.board.finalScoringDeck.splice(1);
        const last = s.board.finalScoringDeck[0];
        const r = playAnimal(s, "431");
        expect(r.state.pending.some((x) => x.kind === "discardFinalScoring")).toBe(false);
        expect(r.state.players[seat].finalScoring).toContain(last);
        expect(r.state.board.finalScoringDeck).toEqual([]);
    });
});

// 刨挖 X：最多 X 次，每次二选一：弃展示区一张、补展示区；或者弃一张手牌、从牌库抽一张。可以提前停
import { describe, expect, it } from "vitest";
import { eventsForViewer, getLegalMoves, HIDDEN, moveForViewer, validateUndo } from "../../src/ark/index.js";
import { give, started } from "../helpers.js";
import { answer, otherOf, playAnimal, tryAnswer } from "./play.js";

describe("刨挖", () => {
    it("马来貘（刨挖 3）：弃展示区第 3 格（后面的往前挪、补一张）→ 弃一张手牌换一张 → 不挖了", () => {
        const s = started();
        const seat = s.turn!;
        give(s, seat, "201");
        let r = playAnimal(s, "435");
        expect(r.state.pending.find((x) => x.kind === "digging")).toMatchObject({ seat, card: "435", keyword: "DIGGING", value: 3, remaining: 3 });

        // ① 弃展示区第 3 格
        const display = [...r.state.board.display];
        const top = r.state.board.deck[0];
        r = answer(r.state, "digging", { kind: "digging", slot: 2 });
        expect(r.state.board.display).toEqual([display[0], display[1], display[3], display[4], display[5], top]);
        expect(r.state.board.discard.at(-1)).toBe(display[2]);
        expect(r.events).toContainEqual({ type: "displayDiscarded", seat, slot: 2, card: display[2] });
        expect(validateUndo(r.state, seat, { seat, events: r.events })).toBe("reveals-info");
        expect(r.state.pending.find((x) => x.kind === "digging")).toMatchObject({ remaining: 2 });

        // ② 弃一张手牌，抽一张
        const next = r.state.board.deck[0];
        const choice = { kind: "digging" as const, discard: "201" };
        r = answer(r.state, "digging", choice);
        const p = r.state.players[seat];
        expect(p.hand).not.toContain("201");
        expect(p.hand).toContain(next);
        expect(r.state.board.discard.at(-1)).toBe("201");
        const other = otherOf(s, seat);
        expect(eventsForViewer(r.events, other).find((e) => e.type === "drewCards")).toMatchObject({ cards: [HIDDEN] });
        expect(moveForViewer({ t: "decide", id: "x", choice }, seat, other)).toMatchObject({ choice: { discard: HIDDEN } });
        expect(r.state.pending.find((x) => x.kind === "digging")).toMatchObject({ remaining: 1 });

        // ③ 不挖了
        r = answer(r.state, "digging", { kind: "digging" });
        expect(r.state.pending.some((x) => x.kind === "digging")).toBe(false);
    });

    it("最后一次挖完就没了；空格不能挖；两样一起写不行", () => {
        const s = started();
        const seat = s.turn!;
        give(s, seat, "201");
        let st = playAnimal(s, "524").state; // 曼加利察猪（刨挖 1）
        st.players[seat].hand.push(st.board.display[4]!); // 当作这回合从第 5 格拿走了一张
        st.board.display[4] = null;
        expect(tryAnswer(st, "digging", { kind: "digging", slot: 4 })).toBe("empty-slot");
        expect(tryAnswer(st, "digging", { kind: "digging", slot: 6 })).toBe("out-of-range");
        expect(tryAnswer(st, "digging", { kind: "digging", slot: 0, discard: "201" })).toBe("wrong-choice");
        expect(tryAnswer(st, "digging", { kind: "digging", discard: "999" })).toBe("not-in-hand");
        // 合法走法：不挖了 + 5 个有牌的格子 + 每张手牌
        const moves = getLegalMoves(st, seat).filter((m) => m.t === "decide");
        expect(moves).toHaveLength(1 + 5 + st.players[seat].hand.length);
        // 补展示区照常补：空格（这回合拿走的）一起补上
        st = answer(st, "digging", { kind: "digging", slot: 0 }).state;
        expect(st.board.display.every((c) => c !== null)).toBe(true);
        expect(st.pending.some((x) => x.kind === "digging")).toBe(false);
    });
});

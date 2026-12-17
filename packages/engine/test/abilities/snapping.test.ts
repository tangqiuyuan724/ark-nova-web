// 捕捉 1：展示区任意一张拿进手牌（不看声望范围），拿空的格子回合结束才补。
// 捕捉 2：拿两次，两次之间可以先补展示区
import { describe, expect, it } from "vitest";
import { applyMove, getLegalMoves, validateUndo } from "../../src/ark/index.js";
import { addAnimal, started } from "../helpers.js";
import { answer, playAnimal, tryAnswer } from "./play.js";

describe("捕捉", () => {
    it("高冠变色龙（捕捉 1）：拿第 6 格（声望范围外也行），格子空着，回合结束补上", () => {
        const s = started();
        const seat = s.turn!;
        const r = playAnimal(s, "477");
        expect(r.state.pending.find((x) => x.kind === "snapCard")).toMatchObject({ seat, card: "477", keyword: "SNAPPING_1", remaining: 1, canRefill: false });
        const card = r.state.board.display[5]!;
        expect(tryAnswer(r.state, "snapCard", { kind: "snapCard", refill: true })).toBe("wrong-choice");
        expect(tryAnswer(r.state, "snapCard", { kind: "snapCard" })).toBe("wrong-choice"); // 有牌时一定要拿
        const r2 = answer(r.state, "snapCard", { kind: "snapCard", slot: 5 });
        expect(r2.state.players[seat].hand).toContain(card);
        expect(r2.state.board.display[5]).toBeNull();
        expect(r2.state.pending.some((x) => x.kind === "snapCard")).toBe(false);
        expect(validateUndo(r2.state, seat, { seat, events: r2.events })).toBeNull();
        const end = applyMove(r2.state, seat, { t: "endTurn" }).state;
        expect(end.board.display.every((c) => c !== null)).toBe(true);
    });

    function crocodile() {
        const s = started();
        const seat = s.turn!;
        for (const [id, size] of [["472", 2], ["473", 1], ["478", 1]] as const) addAnimal(s, seat, id, size); // 三只爬行动物（尼罗鳄要 3 个爬行图标）
        return { s, seat, r: playAnimal(s, "469") };
    }

    it("尼罗鳄（捕捉 2）：拿一张 → 先补展示区 → 再拿一张", () => {
        const { seat, r } = crocodile();
        const first = r.state.board.display[0]!;
        let st = answer(r.state, "snapCard", { kind: "snapCard", slot: 0 }).state;
        expect(st.pending.find((x) => x.kind === "snapCard")).toMatchObject({ remaining: 1, canRefill: true });
        const legal = getLegalMoves(st, seat).filter((m) => m.t === "decide" && m.choice.kind === "snapCard");
        expect(legal).toHaveLength(5 + 1); // 5 个有牌的格子 + 先补展示区
        const top = st.board.deck[0];
        const r2 = answer(st, "snapCard", { kind: "snapCard", refill: true });
        st = r2.state;
        expect(st.board.display[5]).toBe(top);
        expect(st.board.display.every((c) => c !== null)).toBe(true);
        expect(validateUndo(st, seat, { seat, events: r2.events })).toBe("reveals-info");
        expect(st.pending.find((x) => x.kind === "snapCard")).toMatchObject({ remaining: 1, canRefill: false });
        st = answer(st, "snapCard", { kind: "snapCard", slot: 5 }).state;
        expect(st.players[seat].hand).toEqual(expect.arrayContaining([first, top]));
        expect(st.pending.some((x) => x.kind === "snapCard")).toBe(false);
    });

    it("尼罗鳄：不补也行，直接拿第二张", () => {
        const { seat, r } = crocodile();
        let st = answer(r.state, "snapCard", { kind: "snapCard", slot: 0 }).state;
        const second = st.board.display[3]!;
        st = answer(st, "snapCard", { kind: "snapCard", slot: 3 }).state;
        expect(st.players[seat].hand).toContain(second);
        expect(st.board.display.filter((c) => c === null)).toHaveLength(2);
    });
});

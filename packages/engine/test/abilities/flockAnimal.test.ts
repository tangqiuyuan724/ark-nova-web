// 群集动物 X：已经有一只要的饲养区不比 X 小的食草动物，就能不翻饲养区，和它住一起（选的是那只动物，12-17 21:02）。
// 不记住在哪个饲养区，只记"没翻"（12-17 20:43）
import { describe, expect, it } from "vitest";
import { applyMove, checkInvariants, getLegalMoves, releaseAnimal, validateMove, type GameEvent, type GameState, type Move } from "../../src/ark/index.js";
import { addAnimal, give, putCard, started } from "../helpers.js";
import { placeBuilding } from "./play.js";

/** 打 id：住进 at 所在的饲养区，或者和 share 那只住一起 */
function playAt(s: GameState, id: string, where: { at: string } | { share: string }): Move {
    const seat = s.turn!;
    if (!s.players[seat].hand.includes(id)) give(s, seat, id);
    s.players[seat].money = 200;
    putCard(s, seat, "animals", 1);
    return { t: "animals", x: 0, play: { card: id, from: "hand", ...where } };
}

const occupiedCount = (s: GameState, seat: number) => s.players[seat].buildings.filter((b) => b.occupied).length;

describe("群集动物", () => {
    it("美洲驼（群集 2）：已经有驯鹿（要 3 格）→ 选和驯鹿住一起，不翻饲养区", () => {
        const s = started();
        const seat = s.turn!;
        addAnimal(s, seat, "438", 3); // 驯鹿：食草，要 3 格
        const before = occupiedCount(s, seat);
        const move = playAt(s, "439", { share: "438" });
        expect(validateMove(s, seat, move)).toBeNull();
        expect(getLegalMoves(s, seat)).toContainEqual(move);
        const r = applyMove(s, seat, move);
        expect(r.state.players[seat].animals.find((a) => a.card === "439")).toEqual({ card: "439", housing: "standard", tokens: 0, shared: true });
        expect(occupiedCount(r.state, seat)).toBe(before);
        expect(r.events.find((e) => e.type === "animalPlayed")).toMatchObject({ card: "439", sharedWith: "438" });
        expect(r.state.pending.some((d) => d.kind === "manual")).toBe(false);
        expect(checkInvariants(r.state)).toEqual([]);
    });

    it("有动物的饲养区不能点（要选那只动物）；也可以照常住一个空的", () => {
        const s = started();
        const seat = s.turn!;
        addAnimal(s, seat, "438", 3);
        const occupied = s.players[seat].buildings.at(-1)!.hexes[0];
        expect(validateMove(s, seat, playAt(s, "439", { at: occupied }))).toBe("enclosure-occupied");
        const empty = placeBuilding(s, seat, "enclosure2");
        const r = applyMove(s, seat, playAt(s, "439", { at: empty[0] }));
        expect(r.state.players[seat].animals.find((a) => a.card === "439")?.shared).toBeUndefined();
        expect(r.state.players[seat].buildings.find((b) => b.hexes[0] === empty[0])!.occupied).toBe(true);
        expect(checkInvariants(r.state)).toEqual([]);
    });

    it("只能选要的饲养区够大的食草动物；不是群集动物不能选；两样一起写不行", () => {
        const s = started();
        const seat = s.turn!;
        addAnimal(s, seat, "445", 1); // 冠豪猪：食草，只要 1 格（美洲驼要 ≥ 2）
        addAnimal(s, seat, "402", 3); // 狮子：不是食草
        expect(validateMove(s, seat, playAt(s, "439", { share: "445" }))).toBe("cannot-share");
        expect(validateMove(s, seat, playAt(s, "439", { share: "402" }))).toBe("cannot-share");
        addAnimal(s, seat, "438", 3);
        expect(validateMove(s, seat, playAt(s, "444", { share: "438" }))).toBe("cannot-share"); // 羱羊（跳跃）不是群集动物
        const both: Move = { t: "animals", x: 0, play: { card: "439", from: "hand", at: s.players[seat].buildings[0].hexes[0], share: "438" } };
        expect(validateMove(s, seat, both)).toBe("wrong-enclosure");
    });

    it("住一起的那只也可以是群集动物；同一只可以给好几只用", () => {
        const s = started();
        const seat = s.turn!;
        addAnimal(s, seat, "443", 3); // 马鹿（群集 3），要 3 格
        let st = applyMove(s, seat, playAt(s, "438", { share: "443" })).state; // 驯鹿和马鹿住一起
        st.acted = false;
        st = applyMove(st, seat, playAt(st, "439", { share: "438" })).state; // 美洲驼和驯鹿（也是群集动物）住一起
        expect(st.players[seat].animals.filter((a) => a.shared).map((a) => a.card)).toEqual(["438", "439"]);
        expect(checkInvariants(st)).toEqual([]);
    });

    it("放归野外：住一起的那只不翻饲养区；自己翻过的照常翻回去", () => {
        const s = started();
        const seat = s.turn!;
        addAnimal(s, seat, "438", 3);
        const st = applyMove(s, seat, playAt(s, "439", { share: "438" })).state;
        const before = occupiedCount(st, seat);
        const events: GameEvent[] = [];
        releaseAnimal(st, seat, "439", events);
        expect(occupiedCount(st, seat)).toBe(before);
        releaseAnimal(st, seat, "438", events);
        expect(occupiedCount(st, seat)).toBe(before - 1);
        expect(checkInvariants(st)).toEqual([]);
    });
});

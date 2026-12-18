// M5-6-5（12-18 11:53）：拿第 2 所大学，地图奖励是升级行动卡、大学的声望又会卡在 9：
// 声望先不加，和升级一起摆着，玩家自己选先后
import { describe, expect, it } from "vitest";
import { applyMove, checkInvariants, gainUniversity, getLegalMoves, validateMove, type GameEvent, type GameState, type Move, type Seat } from "../../src/ark/index.js";
import { started } from "../helpers.js";

const go = (s: GameState, seat: Seat, move: Move) => {
    const err = validateMove(s, seat, move);
    if (err !== null) throw new Error(`${err}：${JSON.stringify(move)}`);
    const r = applyMove(s, seat, move);
    expect(checkInvariants(r.state)).toEqual([]);
    return r.state;
};

/** 已经有 1 所大学、声望 8，再拿"1 研究 + 2 声望"那所 */
function setup(reputation = 8) {
    const s = started(2, "m565");
    const me = s.turn!;
    const p = s.players[me];
    p.universities.push("science2");
    p.reputation = reputation;
    s.board.universities = s.board.universities.filter((u) => u !== "science2");
    if (!s.board.universities.includes("science1reputation2")) s.board.universities.push("science1reputation2");
    const events: GameEvent[] = [];
    gainUniversity(s, me, "science1reputation2", events);
    return { s, me };
}

describe("大学的声望和升级行动卡自己选先后", () => {
    it("会卡在 9：声望先不加，排成晚点拿的声望，和升级一起摆着", () => {
        const { s, me } = setup();
        expect(s.players[me].reputation).toBe(8);
        expect(s.pending.filter((d) => d.seat === me).map((d) => d.kind)).toEqual(["upgradeAction", "laterReputation"]);
        expect(getLegalMoves(s, me)).toContainEqual({ t: "decide", id: s.pending.find((d) => d.kind === "laterReputation")!.id, choice: { kind: "laterReputation" } });
    });

    it("先升级卡牌行动卡，再拿声望：8 → 10", () => {
        const { s, me } = setup();
        const up = s.pending.find((d) => d.kind === "upgradeAction")!;
        let t = go(s, me, { t: "decide", id: up.id, choice: { kind: "upgradeAction", card: "cards" } });
        const later = t.pending.find((d) => d.kind === "laterReputation")!;
        t = go(t, me, { t: "decide", id: later.id, choice: { kind: "laterReputation" } });
        expect(t.players[me].reputation).toBe(10);
    });

    it("先拿声望：卡在 9", () => {
        const { s, me } = setup();
        const later = s.pending.find((d) => d.kind === "laterReputation")!;
        const t = go(s, me, { t: "decide", id: later.id, choice: { kind: "laterReputation" } });
        expect(t.players[me].reputation).toBe(9);
        expect(t.pending.some((d) => d.kind === "upgradeAction")).toBe(true);
    });

    it("不会卡在 9 的照旧马上加", () => {
        const { s, me } = setup(3);
        expect(s.players[me].reputation).toBe(5);
        expect(s.pending.some((d) => d.kind === "laterReputation")).toBe(false);
    });
});

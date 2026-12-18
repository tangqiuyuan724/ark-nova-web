// 果断（再做一个行动）等这次行动的所有决定都做完（12-18 10:57）
import { describe, expect, it } from "vitest";
import { ACTION_TYPES, decisionWait, type Decision, type GameState } from "../src/ark/index.js";
import { started } from "./helpers.js";

const det = (seat: number): Decision => ({ id: "dx", seat, kind: "extraAction", cards: [...ACTION_TYPES], xToken: true, from: { card: "505", keyword: "DETERMINATION" } });
const find = (s: GameState) => s.pending.find((d) => d.id === "dx")!;

describe("果断最后做", () => {
    it("还有挪行动卡（机灵）没做：先挪卡；挪完了才能再做一个行动", () => {
        const s = started(2, "det-wait-1");
        const me = s.turn!;
        s.pending.push(det(me), { id: "dc", seat: me, kind: "moveActionCard", cards: [...ACTION_TYPES], to: [1], card: "214", keyword: "CLEVER" });
        expect(decisionWait(s, find(s))).toBe("actionNotDone");
        expect(decisionWait(s, s.pending.find((d) => d.id === "dc")!)).toBe(null);
        s.pending = s.pending.filter((d) => d.id !== "dc");
        expect(decisionWait(s, find(s))).toBe(null);
    });

    it("被偷的人还没选给钱还是给牌：等他选完", () => {
        const s = started(2, "det-wait-2");
        const me = s.turn!;
        const other = (me + 1) % 2;
        s.pending.push(det(me), { id: "dp", seat: other, kind: "pilfer", thief: me, from: { card: "x", keyword: "PILFERING_2" } } as Decision);
        expect(decisionWait(s, find(s))).toBe("actionNotDone");
        s.pending = s.pending.filter((d) => d.id !== "dp");
        expect(decisionWait(s, find(s))).toBe(null);
    });
});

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

describe("赞助商 II 再打一张（12-18 11:15）", () => {
    it("刚打出的赞助商带出机灵：先挪卡，再决定接着打还是结束", () => {
        const s = started(2, "ps-wait");
        const me = s.turn!;
        s.pending.push({ id: "dps", seat: me, kind: "playSponsor", budget: 2 }, { id: "dc", seat: me, kind: "moveActionCard", cards: [...ACTION_TYPES], to: [1], card: "214", keyword: "CLEVER" });
        expect(decisionWait(s, s.pending.find((d) => d.id === "dps")!)).toBe("actionNotDone");
        expect(decisionWait(s, s.pending.find((d) => d.id === "dc")!)).toBe(null);
        s.pending = s.pending.filter((d) => d.id !== "dc");
        expect(decisionWait(s, s.pending.find((d) => d.id === "dps")!)).toBe(null);
    });

    it("赞助商卡上有乘数标记：挪卡、再打一张、再做一次不会互相卡住", () => {
        const s = started(2, "ps-wait-2");
        const me = s.turn!;
        s.pending.push(
            { id: "dps", seat: me, kind: "playSponsor", budget: 2 },
            { id: "dc", seat: me, kind: "moveActionCard", cards: [...ACTION_TYPES], to: [1], card: "214", keyword: "CLEVER" },
            { id: "dm", seat: me, kind: "extraAction", cards: ["sponsors"], xToken: false, remaining: 1, xUsed: false },
        );
        const wait = (id: string) => decisionWait(s, s.pending.find((d) => d.id === id)!);
        expect([wait("dc"), wait("dps"), wait("dm")]).toEqual([null, "actionNotDone", "actionNotDone"]);
        s.pending = s.pending.filter((d) => d.id !== "dc");
        expect([wait("dps"), wait("dm")]).toEqual([null, "actionNotDone"]);
        s.pending = s.pending.filter((d) => d.id !== "dps");
        expect(wait("dm")).toBe(null);
    });

    it("双重标记再做一次：被偷的人还没选给钱还是给牌时，也要等他选完", () => {
        const s = started(2, "mult-wait-pilfer");
        const me = s.turn!;
        const other = (me + 1) % 2;
        s.pending.push(
            { id: "dm", seat: me, kind: "extraAction", cards: ["animals"], xToken: false, remaining: 1, xUsed: false },
            { id: "dp", seat: other, kind: "pilfer", thief: me, from: { card: "x", keyword: "PILFERING_2" } } as Decision,
        );
        expect(decisionWait(s, s.pending.find((d) => d.id === "dm")!)).toBe("actionNotDone");
        s.pending = s.pending.filter((d) => d.id !== "dp");
        expect(decisionWait(s, s.pending.find((d) => d.id === "dm")!)).toBe(null);
    });

    it("双重标记再做一次：做完以后的决定（挪卡、海洋变体 after、赞助商额外效果）先结算完再问", () => {
        const s = started(2, "mult-wait-followup");
        const me = s.turn!;
        const dm: Decision = { id: "dm", seat: me, kind: "extraAction", cards: ["animals"], xToken: false, remaining: 1, xUsed: false };
        const dc: Decision = { id: "dc", seat: me, kind: "moveActionCard", cards: [...ACTION_TYPES], to: [1], card: "214", keyword: "CLEVER" };
        const dh: Decision = { id: "dh", seat: me, kind: "marine", card: "V:animals_2", keyword: "HUNTER", value: 4, options: ["hunt"], after: true };
        s.pending.push(dm, dc, dh);
        const wait = (id: string) => decisionWait(s, s.pending.find((d) => d.id === id)!);
        expect([wait("dc"), wait("dh"), wait("dm")]).toEqual([null, null, "actionNotDone"]);
        s.pending = s.pending.filter((d) => d.id !== "dc");
        expect([wait("dh"), wait("dm")]).toEqual([null, "actionNotDone"]);
        s.pending = s.pending.filter((d) => d.id !== "dh");
        expect(wait("dm")).toBe(null);
    });
});

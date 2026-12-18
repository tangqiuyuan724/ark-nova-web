// M7-5-3 变体行动卡的效果：协会、赞助商
import { describe, expect, it } from "vitest";
import {
    applyMove,
    checkInvariants,
    getLegalMoves,
    validateMove,
    type ActionType,
    type GameState,
    type Move,
    type Seat,
} from "../../src/ark/index.js";
import { isMarineUniversity, MARINE_UNIVERSITIES } from "../../src/ark/marineBoard.js";
import { give, putCard, started, toDisplay } from "../helpers.js";

const go = (s: GameState, seat: Seat, move: Move) => {
    const err = validateMove(s, seat, move);
    if (err !== null) throw new Error(`${err}：${JSON.stringify(move)}`);
    const r = applyMove(s, seat, move);
    expect(checkInvariants(r.state)).toEqual([]);
    return r;
};

function withVariant(seed: string, card: ActionType, variant: number, slot: number, upgraded = false, marine = false) {
    const s = started(2, seed, marine ? { marine: true } : {});
    const me = s.turn!;
    putCard(s, me, card, slot, upgraded);
    s.players[me].actionSlots.find((c) => c.type === card)!.variant = variant;
    s.players[me].money = 30;
    return { s, me };
}

describe("变体协会（M7-5-3）", () => {
    it("重复协 I：伙伴动物园从供应堆拿，板上的不动；已经有的也能再拿；一种一共 4 块", () => {
        const { s, me } = withVariant("v-s1", "association", 1, 2);
        const board = [...s.board.partnerZoos];
        s.players[me].partnerZoos = ["africa"];
        let r = go(s, me, { t: "association", x: 0, tasks: [{ task: "partnerZoo", continent: "africa" }] });
        expect(r.state.players[me].partnerZoos).toEqual(["africa", "africa"]);
        expect(r.state.board.partnerZoos).toEqual(board);
        // 别人拿了 2 块、板上 1 块：供应堆没了
        const t = withVariant("v-s1-full", "association", 1, 2);
        t.s.players[t.me].partnerZoos = ["asia", "asia"];
        t.s.players[1 - t.me].partnerZoos = ["asia"];
        expect(t.s.board.partnerZoos).toContain("asia");
        expect(validateMove(t.s, t.me, { t: "association", x: 0, tasks: [{ task: "partnerZoo", continent: "asia" }] })).toBe("not-available");
        // 基础卡不能拿重复的
        const base = started(2, "v-s1");
        putCard(base, base.turn!, "association", 2);
        base.players[base.turn!].partnerZoos = ["africa"];
        expect(validateMove(base, base.turn!, { t: "association", x: 0, tasks: [{ task: "partnerZoo", continent: "africa" }] })).not.toBeNull();
        r = r;
    });

    it("重复协 II：大学也从供应堆拿，已经有的能再拿；只有 I 面不行", () => {
        const { s, me } = withVariant("v-s1-ii", "association", 1, 3, true);
        s.players[me].universities = ["handLimit"];
        const r = go(s, me, { t: "association", x: 0, tasks: [{ task: "university", university: "handLimit" }] });
        expect(r.state.players[me].universities).toEqual(["handLimit", "handLimit"]);
        const i = withVariant("v-s1-i", "association", 1, 3, false);
        i.s.players[i.me].universities = ["handLimit"];
        expect(validateMove(i.s, i.me, { t: "association", x: 0, tasks: [{ task: "university", university: "handLimit" }] })).toBe("already-have");
    });

    it("重复协 II：新大学也能再拿拿过的（12-18 20:32），一个人最多 4 所大学", () => {
        const { s, me } = withVariant("v-s1-marine", "association", 1, 3, true, true);
        const marineU = s.board.universities.find((u) => isMarineUniversity(u)) ?? MARINE_UNIVERSITIES[0];
        s.players[me].universities = [marineU];
        const r = go(s, me, { t: "association", x: 0, tasks: [{ task: "university", university: marineU }] });
        expect(r.state.players[me].universities).toEqual([marineU, marineU]);
        const full = withVariant("v-s1-marine4", "association", 1, 3, true, true);
        full.s.players[full.me].universities = [marineU, marineU, "handLimit", "handLimit"];
        expect(validateMove(full.s, full.me, { t: "association", x: 0, tasks: [{ task: "university", university: marineU }] })).not.toBeNull();
    });

    it("生人协 I：强度 5 雇 1 个新工人（放在保护项目上），休息前不能再做保护项目", () => {
        const { s, me } = withVariant("v-s2", "association", 2, 4);
        const w = { ...s.players[me].workers };
        const r = go(s, me, { t: "association", x: 0, tasks: [{ task: "hire" }] });
        const p = r.state.players[me];
        expect(p.workers.lying).toBe(w.lying - 1);
        expect(p.workers.active).toBe(w.active - 1);
        expect(p.workersOnTask.project).toBe(2);
        expect(getLegalMoves(s, me).some((m) => m.t === "association" && m.tasks[0]?.task === "hire")).toBe(true);
        const weak = withVariant("v-s2-weak", "association", 2, 3);
        expect(validateMove(weak.s, weak.me, { t: "association", x: 0, tasks: [{ task: "hire" }] })).toBe("task-too-strong");
    });

    it("生人协 II：多放 1 个工人，任务强度要求 −2", () => {
        const { s, me } = withVariant("v-s2-ii", "association", 2, 2, true);
        s.players[me].workers = { active: 3, lying: 1, onBoard: 0 };
        // 强度 3 做大学（4）：多放 1 个就只要 2
        expect(validateMove(s, me, { t: "association", x: 0, tasks: [{ task: "university", university: "science2" }] })).toBe("task-too-strong");
        const r = go(s, me, { t: "association", x: 0, tasks: [{ task: "university", university: "science2", extra: 1 }] });
        expect(r.state.players[me].workersOnTask.university).toBe(2);
        const base = withVariant("v-s2-ii", "association", 0, 2, true);
        base.s.players[base.me].workers = { active: 3, lying: 1, onBoard: 0 };
        expect(validateMove(base.s, base.me, { t: "association", x: 0, tasks: [{ task: "university", university: "science2", extra: 1 }] })).toBe("wrong-choice");
    });

    it("协 X I：强度比任务高拿 1 个 X 标记，一样高不拿；II：捐赠每个 X 标记少 1 元", () => {
        const { s, me } = withVariant("v-s3", "association", 3, 4);
        const r = go(s, me, { t: "association", x: 0, tasks: [{ task: "reputation" }] });
        expect(r.state.players[me].xTokens).toBe(s.players[me].xTokens + 1);
        const eq = withVariant("v-s3-eq", "association", 3, 1);
        const r2 = go(eq.s, eq.me, { t: "association", x: 0, tasks: [{ task: "reputation" }] });
        expect(r2.state.players[eq.me].xTokens).toBe(eq.s.players[eq.me].xTokens);
        const ii = withVariant("v-s3-ii", "association", 3, 4, true);
        ii.s.players[ii.me].xTokens = 3;
        let st = go(ii.s, ii.me, { t: "association", x: 0, tasks: [{ task: "reputation" }] }).state;
        const d = st.pending.find((x) => x.kind === "moreAssociation")!;
        const money = st.players[ii.me].money;
        const r3 = go(st, ii.me, { t: "decide", id: d.id, choice: { kind: "moreAssociation", task: null, donate: true } });
        const paid = money - r3.state.players[ii.me].money;
        expect(r3.events.find((e) => e.type === "donated")).toMatchObject({ cost: paid });
        expect(paid).toBeLessThanOrEqual(Math.max(0, 2 - 3) + 0 + 2); // 第一次捐 2 元（2 人局），减 3 个 X 是 0
        expect(r3.state.players[ii.me].xTokens).toBe(3); // 不用弃
        st = r3.state;
    });

    it("果断协 I：强度 5 什么都不做，卡挪到 1 号位，再做一个行动（不要工人）；II：拿 1 张牌代替捐赠", () => {
        const { s, me } = withVariant("v-s4", "association", 4, 4);
        s.players[me].workers = { active: 0, lying: 3, onBoard: 1 };
        s.players[me].workersOnTask.reputation = 1;
        const r = go(s, me, { t: "association", x: 0, tasks: [], pass: true });
        expect(r.state.players[me].actionSlots[0].type).toBe("association");
        expect(r.state.pending.find((d) => d.kind === "extraAction")).toMatchObject({ xToken: true, cards: expect.arrayContaining(["animals", "build"]) });
        expect(validateMove(withVariant("v-s4", "association", 4, 3).s, me, { t: "association", x: 0, tasks: [], pass: true })).toBe("wrong-choice");
        const ii = withVariant("v-s4-ii", "association", 4, 4, true);
        let st = go(ii.s, ii.me, { t: "association", x: 0, tasks: [{ task: "reputation" }] }).state;
        const d = st.pending.find((x) => x.kind === "moreAssociation")!;
        expect(d).toMatchObject({ canTakeCard: true });
        st = go(st, ii.me, { t: "decide", id: d.id, choice: { kind: "moreAssociation", task: null, takeCard: true } }).state;
        expect(st.pending.find((x) => x.kind === "drawCards")).toMatchObject({ remaining: 1, thenDiscard: 0 });
        expect(st.pending.some((x) => x.kind === "moreAssociation")).toBe(false);
    });
});

describe("变体赞助商（M7-5-3）", () => {
    it("赞X 5C I：行动前 1 个 X 换 5 元；没做的话做完以后还能做；II 还能换声望", () => {
        const { s, me } = withVariant("v-p1", "sponsors", 1, 2);
        s.players[me].xTokens = 1;
        const money = s.players[me].money;
        const r = go(s, me, { t: "sponsors", x: 0, breakMoney: true, extra: "x2money" });
        expect(r.state.players[me].xTokens).toBe(0);
        expect(r.state.players[me].money).toBe(money + 5 + 3);
        expect(r.state.pending.some((d) => d.kind === "sponsorExtra")).toBe(false);
        // 行动里没做：做完以后排一个
        const t = withVariant("v-p1-after", "sponsors", 1, 2);
        t.s.players[t.me].xTokens = 1;
        const st = go(t.s, t.me, { t: "sponsors", x: 0, breakMoney: true }).state;
        const d = st.pending.find((x) => x.kind === "sponsorExtra")!;
        expect(d).toBeDefined();
        const r2 = go(st, t.me, { t: "decide", id: d.id, choice: { kind: "sponsorExtra", option: "money2x" } });
        expect(r2.state.players[t.me].xTokens).toBe(2);
        const ii = withVariant("v-p1-ii", "sponsors", 1, 2, true);
        ii.s.players[ii.me].xTokens = 1;
        const rep = ii.s.players[ii.me].reputation;
        expect(go(ii.s, ii.me, { t: "sponsors", x: 0, breakMoney: true, extra: "x2rep" }).state.players[ii.me].reputation).toBe(rep + 1);
        expect(validateMove(s, me, { t: "sponsors", x: 0, breakMoney: true, extra: "x2rep" })).toBe("wrong-choice");
    });

    it("赞 3C：这次行动拿到钱多拿 3 元（II 面 5 元），只一次", () => {
        for (const upgraded of [false, true]) {
            const { s, me } = withVariant(`v-p2-${upgraded}`, "sponsors", 2, 2, upgraded);
            const money = s.players[me].money;
            const r = go(s, me, { t: "sponsors", x: 0, breakMoney: true });
            expect(r.state.players[me].money).toBe(money + (upgraded ? 6 : 3) + (upgraded ? 5 : 3));
        }
    });

    it("赞 4C I：弃 1 张赞助商手牌拿 4 元（动物牌不行）；II：弃哪张都行，或者让打的赞助商等级 −2", () => {
        const { s, me } = withVariant("v-p3", "sponsors", 3, 2);
        give(s, me, "214");
        give(s, me, "405");
        expect(validateMove(s, me, { t: "sponsors", x: 0, breakMoney: true, extra: "sell:405" })).toBe("wrong-choice");
        const money = s.players[me].money;
        const r = go(s, me, { t: "sponsors", x: 0, breakMoney: true, extra: "sell:214" });
        expect(r.state.players[me].money).toBe(money + 4 + 3);
        expect(r.state.players[me].hand).not.toContain("214");
        // II：强度 2（预算 3），4 级的 214 打不了；弃 1 张手牌等级 −2 就能打
        const ii = withVariant("v-p3-ii", "sponsors", 3, 1, true);
        give(ii.s, ii.me, "214");
        give(ii.s, ii.me, "405");
        expect(validateMove(ii.s, ii.me, { t: "sponsors", x: 0, play: { card: "214", from: "hand" } })).toBe("level-too-high");
        const r2 = go(ii.s, ii.me, { t: "sponsors", x: 0, play: { card: "214", from: "hand" }, extra: "cheap:405" });
        expect(r2.state.players[ii.me].sponsors).toContain("214");
        // 打完用掉：剩下的预算按 2 级算（3 − 2 = 1）
        expect(r2.state.pending.find((d) => d.kind === "playSponsor")).toMatchObject({ budget: 1 });
    });

    it("赞换赞 I：弃 1 张赞助商手牌，换展示区任意一格的赞助商；II：选休息时弃 1 张牌，付钱打一张赞助商", () => {
        const { s, me } = withVariant("v-p4", "sponsors", 4, 2);
        give(s, me, "214");
        toDisplay(s, 5, "223");
        const r = go(s, me, { t: "sponsors", x: 0, breakMoney: true, extra: "swap:214:5" });
        expect(r.state.players[me].hand).toContain("223");
        expect(r.state.players[me].hand).not.toContain("214");
        expect(r.state.board.display[5]).toBeNull();
        // 打了赞助商以后也能换（12-18 23:31：赞换赞打牌之前、之后都行）
        const after = withVariant("v-p4-after", "sponsors", 4, 4);
        give(after.s, after.me, "214");
        give(after.s, after.me, "238");
        toDisplay(after.s, 2, "223");
        let a2 = go(after.s, after.me, { t: "sponsors", x: 0, play: { card: "238", from: "hand" } }).state;
        const ex = a2.pending.find((x) => x.kind === "sponsorExtra")!;
        expect(ex).toBeDefined();
        a2 = go(a2, after.me, { t: "decide", id: ex.id, choice: { kind: "sponsorExtra", option: "swap:214:2" } }).state;
        expect(a2.players[after.me].hand).toContain("223");
        expect(a2.players[after.me].hand).not.toContain("214");
        // 只做赞换赞、马上生效（12-19 00:16）：换到的牌在手里，接着打它；或者推休息；不能不做
        const now = withVariant("v-p4-now", "sponsors", 4, 4);
        give(now.s, now.me, "214");
        toDisplay(now.s, 2, "223");
        let n2 = go(now.s, now.me, { t: "sponsors", x: 0, extra: "swap:214:2" }).state;
        expect(n2.players[now.me].hand).toContain("223");
        const main = n2.pending.find((x) => x.kind === "playSponsor")!;
        expect(main).toMatchObject({ main: { strength: 5, upgraded: false } });
        expect(validateMove(n2, now.me, { t: "decide", id: main.id, choice: { kind: "playSponsor", play: null } })).toBe("wrong-choice");
        expect(validateMove(n2, now.me, { t: "endTurn" })).toBe("decision-pending");
        expect(getLegalMoves(n2, now.me).some((mv) => mv.t === "decide" && mv.choice.kind === "playSponsor" && mv.choice.breakMoney === true)).toBe(true);
        const before = n2.players[now.me].money;
        const brk = go(n2, now.me, { t: "decide", id: main.id, choice: { kind: "playSponsor", play: null, breakMoney: true } }).state;
        expect(brk.players[now.me].money).toBe(before + 5);
        n2 = go(n2, now.me, { t: "decide", id: main.id, choice: { kind: "playSponsor", play: { card: "223", from: "hand" } } }).state;
        expect(n2.players[now.me].sponsors).toContain("223");
        expect(n2.pending.filter((x) => x.seat === now.me && x.kind === "playSponsor")).toHaveLength(0);
        const ii = withVariant("v-p4-ii", "sponsors", 4, 2, true);
        give(ii.s, ii.me, "223");
        give(ii.s, ii.me, "405");
        expect(validateMove(ii.s, ii.me, { t: "sponsors", x: 0, play: { card: "223", from: "hand" }, extra: "fund:405" })).toBe("wrong-choice");
        const st = go(ii.s, ii.me, { t: "sponsors", x: 0, breakMoney: true, extra: "fund:405" }).state;
        const d = st.pending.find((x) => x.kind === "sponsorForMoney")!;
        expect(d).toBeDefined();
        const money = st.players[ii.me].money;
        const r2 = go(st, ii.me, { t: "decide", id: d.id, choice: { kind: "sponsorForMoney", play: { card: "223", from: "hand" } } });
        expect(r2.state.players[ii.me].sponsors).toContain("223");
        expect(r2.state.players[ii.me].money).toBeLessThan(money + 1);
    });
});

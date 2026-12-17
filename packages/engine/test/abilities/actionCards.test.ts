// M4-4：机灵、推动、双重、行动、果断；倍数标记做两次；"再做一个行动"
import { describe, expect, it } from "vitest";
import { applyMove, checkInvariants, getLegalMoves, validateMove, type ActionType, type GameState, type Move } from "../../src/ark/index.js";
import { addAnimal, putCard, started } from "../helpers.js";
import { animalMove, answer, playAnimal, tryAnswer } from "./play.js";

const order = (s: GameState) => s.players[s.turn!].actionSlots.map((c) => c.type);
const pendingOf = (s: GameState, kind: string) => s.pending.filter((d) => d.kind === kind);
const go = (s: GameState, move: Move) => {
    const err = validateMove(s, s.turn!, move);
    if (err !== null) throw new Error(`${err}：${JSON.stringify(move)}`);
    const r = applyMove(s, s.turn!, move);
    expect(checkInvariants(r.state)).toEqual([]);
    return r.state;
};
/** 卡牌 I 直接抽（任何时候都能做的一个行动，测"再做"方便） */
const cards: Move = { t: "cards", x: 0 };

describe("机灵、推动（做完以后挪行动卡）", () => {
    it("耳廓狐（机灵）：动物行动做完以后挑一张卡挪到 1 号位，原来在它左边的往右挪；可以不挪", () => {
        const s = started();
        const r = playAnimal(s, "405");
        const before = order(r.state);
        expect(pendingOf(r.state, "moveActionCard")).toMatchObject([{ card: "405", keyword: "CLEVER", to: [1] }]);
        const card = before[3];
        const st = answer(r.state, "moveActionCard", { kind: "moveActionCard", card, to: 1 }).state;
        expect(order(st)).toEqual([card, ...before.filter((c) => c !== card)]);
        expect(validateMove(st, st.turn!, { t: "endTurn" })).toBeNull();
        // 不挪也行；机灵不能挪到 5 号位
        expect(tryAnswer(r.state, "moveActionCard", { kind: "moveActionCard", card, to: 5 })).toBe("wrong-choice");
        const skip = answer(r.state, "moveActionCard", { kind: "moveActionCard", card: null }).state;
        expect(order(skip)).toEqual(before);
    });

    it("大犀鸟（推动：建造）：建造卡挪到 5 号位时，原来在它右边的往左挪一格（FAQ）；也能挪到 1 号位；别的卡不行", () => {
        const s = started();
        const seat = s.turn!;
        const r = playAnimal(s, "502");
        putCard(r.state, seat, "build", 1);
        const before = order(r.state);
        const to5 = answer(r.state, "moveActionCard", { kind: "moveActionCard", card: "build", to: 5 }).state;
        expect(order(to5)).toEqual([...before.filter((c) => c !== "build"), "build"]);
        const to1 = answer(r.state, "moveActionCard", { kind: "moveActionCard", card: "build", to: 1 }).state;
        expect(order(to1)[0]).toBe("build");
        expect(tryAnswer(r.state, "moveActionCard", { kind: "moveActionCard", card: "cards", to: 1 })).toBe("wrong-choice");
    });

    it("做完以后：动物行动打两只时，第二只打完（或不打）才能挪", () => {
        const s = started();
        const seat = s.turn!;
        const move = animalMove(s, "405");
        putCard(s, seat, "animals", 4, true); // 动物 II 强度 5：能打两只
        const st = go(s, move);
        const mv = pendingOf(st, "moveActionCard")[0];
        expect(pendingOf(st, "playAnimal")).toHaveLength(1);
        const skipMove: Move = { t: "decide", id: mv.id, choice: { kind: "moveActionCard", card: null } };
        expect(validateMove(st, seat, skipMove)).toBe("decision-pending");
        expect(getLegalMoves(st, seat).some((m) => m.t === "decide" && m.id === mv.id)).toBe(false);
        const st2 = answer(st, "playAnimal", { kind: "playAnimal", play: null }).state;
        expect(validateMove(st2, seat, skipMove)).toBeNull();
    });
});

describe("倍数标记：同一张卡同样的强度再做一次", () => {
    it("白鹳（双重：建造）：打出来马上在建造卡上放 1 个倍数标记", () => {
        const s = started();
        const seat = s.turn!;
        addAnimal(s, seat, "419", 2); // 欧洲图标
        const r = playAnimal(s, "510");
        expect(r.state.players[seat].actionSlots.find((c) => c.type === "build")!.multipliers).toBe(1);
        expect(r.events).toContainEqual(expect.objectContaining({ type: "multiplierPlaced", card: "build" }));
    });

    it("卡牌卡上有倍数标记：做完一次卡不挪，排\"再做一次\"；同样的强度再做；X 标记只能加在一次上；做完挪到 1 号位、标记拿掉", () => {
        const s = started();
        const seat = s.turn!;
        putCard(s, seat, "cards", 2);
        const slot = s.players[seat].actionSlots.find((c) => c.type === "cards")!;
        slot.multipliers = 1;
        s.players[seat].xTokens = 2;
        const first = go(s, { t: "cards", x: 1 });
        expect(order(first)[2]).toBe("cards"); // 还没挪
        expect(first.players[seat].actionSlots[2].multipliers).toBeUndefined();
        const d = pendingOf(first, "extraAction");
        expect(d).toMatchObject([{ cards: ["cards"], remaining: 1, xUsed: true, xToken: false }]);
        // 没别的决定时能结束回合吗：不能，先做或者不做
        expect(validateMove(first, seat, { t: "endTurn" })).toBe("decision-pending");
        expect(validateMove(first, seat, { t: "cards", x: 1 })).toBe("x-once");
        expect(validateMove(first, seat, { t: "build", x: 0, builds: [] })).toBe("decision-pending");
        expect(validateMove(first, seat, { t: "xToken", card: "cards" })).toBe("wrong-choice");
        const legal = getLegalMoves(first, seat);
        expect(legal).toContainEqual({ t: "cards", x: 0 });
        expect(legal).toContainEqual({ t: "decide", id: d[0].id, choice: { kind: "extraAction" } });
        expect(legal.every((m) => m.t === "cards" || m.t === "decide")).toBe(true);
        const second = go(first, cards);
        expect(second.pending.filter((x) => x.seat === seat && x.kind === "extraAction")).toEqual([]);
        expect(order(second)[0]).toBe("cards");
    });

    it("倍数标记不再做了：卡这时才挪到 1 号位", () => {
        const s = started();
        const seat = s.turn!;
        putCard(s, seat, "cards", 3);
        s.players[seat].actionSlots[3].multipliers = 1;
        const first = go(s, cards);
        const d = pendingOf(first, "extraAction")[0];
        const done = go(first, { t: "decide", id: d.id, choice: { kind: "extraAction" } });
        expect(order(done)[0]).toBe("cards");
        expect(validateMove(done, seat, { t: "endTurn" })).toBeNull();
    });

    it("两个倍数标记做三次（FAQ）；用倍数标记拿 X 标记：一次拿 1 + 标记数个", () => {
        const s = started();
        const seat = s.turn!;
        putCard(s, seat, "cards", 1);
        s.players[seat].actionSlots[1].multipliers = 2;
        let st = go(s, cards);
        expect(pendingOf(st, "extraAction")[0]).toMatchObject({ remaining: 2 });
        st = go(st, cards);
        expect(pendingOf(st, "extraAction")[0]).toMatchObject({ remaining: 1 });
        st = go(st, cards);
        expect(pendingOf(st, "extraAction")).toEqual([]);
        expect(order(st)[0]).toBe("cards");

        const t = started();
        const who = t.turn!;
        t.players[who].xTokens = 0;
        t.players[who].actionSlots[2].multipliers = 1;
        const card = t.players[who].actionSlots[2].type;
        const x = go(t, { t: "xToken", card });
        expect(x.players[who].xTokens).toBe(2);
        expect(x.players[who].actionSlots[0]).toMatchObject({ type: card });
        expect(x.players[who].actionSlots[0].multipliers).toBeUndefined();
    });
});

describe("行动、果断：再做一个行动", () => {
    it("澳洲鹈鹕（行动：建造）：动物行动做完以后再做一个建造（照常的强度），做完建造卡挪到 1 号位；不能改成拿 X 标记；可以不做", () => {
        const s = started();
        const seat = s.turn!;
        const r = playAnimal(s, "515");
        const d = pendingOf(r.state, "extraAction");
        expect(d).toMatchObject([{ cards: ["build"], xToken: false, from: { card: "515", keyword: "ACTION_BUILDING" } }]);
        expect(validateMove(r.state, seat, { t: "xToken", card: "build" })).toBe("wrong-choice");
        expect(validateMove(r.state, seat, cards)).toBe("decision-pending");
        const builds = getLegalMoves(r.state, seat).filter((m) => m.t === "build");
        expect(builds.length).toBeGreaterThan(0);
        const st = go(r.state, builds[0]);
        expect(order(st)[0]).toBe("build");
        expect(pendingOf(st, "extraAction")).toEqual([]);
        const skip = go(r.state, { t: "decide", id: d[0].id, choice: { kind: "extraAction" } });
        expect(validateMove(skip, seat, { t: "endTurn" })).toBeNull();
    });

    it("白头海雕（果断）：再做一个行动，哪张卡都行，也能改成拿 X 标记", () => {
        const s = started();
        const seat = s.turn!;
        const r = playAnimal(s, "505");
        expect(pendingOf(r.state, "extraAction")).toMatchObject([{ xToken: true, from: { keyword: "DETERMINATION" } }]);
        r.state.players[seat].xTokens = 0;
        const x = go(r.state, { t: "xToken", card: "sponsors" });
        expect(x.players[seat].xTokens).toBe(1);
        expect(order(x)[0]).toBe("sponsors");
        const c = go(r.state, cards);
        expect(order(c)[0]).toBe("cards");
        const legal = getLegalMoves(r.state, seat);
        for (const t of ["cards", "xToken"] as const) expect(legal.some((m) => m.t === t)).toBe(true);
    });

    it("再做的那个行动也带出决定：做完才能挪行动卡（机灵等\"做完以后\"的一层）；卡上的倍数标记照常做两次", () => {
        const s = started();
        const seat = s.turn!;
        const r = playAnimal(s, "505");
        const st0 = r.state;
        const slot = st0.players[seat].actionSlots.find((c: { type: ActionType }) => c.type === "cards")!;
        slot.multipliers = 1;
        const st = go(st0, cards);
        expect(pendingOf(st, "extraAction")).toMatchObject([{ cards: ["cards"], remaining: 1 }]);
        const done = go(st, cards);
        expect(order(done)[0]).toBe("cards");
    });
});

describe("随机打整局：碰到这些能力也不卡住", () => {
    it("20 局，每步不变量都对；倍数标记、再做一个行动都出现过", async () => {
        const { createGame, pickRandomMove, seatsToAct } = await import("../../src/ark/index.js");
        let extra = 0;
        let moved = 0;
        for (let g = 0; g < 20; g++) {
            let s = createGame({ playerCount: 2 }, `m44-${g}`);
            let a = g * 7919 + 1;
            const random = () => {
                a = (a * 1103515245 + 12345) % 2147483648;
                return a / 2147483648;
            };
            for (let i = 0; i < 1500 && s.phase !== "ended"; i++) {
                const seat = seatsToAct(s)[0];
                const moves = getLegalMoves(s, seat);
                expect(moves.length, `第 ${i} 步座位 ${seat} 没有能走的`).toBeGreaterThan(0);
                const r = applyMove(s, seat, pickRandomMove(moves, random));
                extra += r.state.pending.filter((d) => d.kind === "extraAction" && !s.pending.some((x) => x.id === d.id)).length;
                moved += r.events.filter((e) => e.type === "actionCardMoved").length;
                s = r.state;
                expect(checkInvariants(s)).toEqual([]);
            }
        }
        expect(extra).toBeGreaterThan(0);
        expect(moved).toBeGreaterThan(0);
    }, 120_000);
});

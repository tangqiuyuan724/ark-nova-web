// M7-5-2 变体行动卡的效果：建造、动物、卡牌
import { describe, expect, it } from "vitest";
import {
    applyMove,
    checkInvariants,
    getLegalMoves,
    mapHexes,
    validateMove,
    type ActionType,
    type Decision,
    type GameState,
    type Move,
    type Seat,
} from "../../src/ark/index.js";
import { addBuilding, give, putCard, started, takeOut, toDisplay } from "../helpers.js";

const go = (s: GameState, seat: Seat, move: Move) => {
    const err = validateMove(s, seat, move);
    if (err !== null) throw new Error(`${err}：${JSON.stringify(move)}`);
    const r = applyMove(s, seat, move);
    expect(checkInvariants(r.state)).toEqual([]);
    return r;
};

/** 开一局，把 seat 的某张卡换成变体、放到 slot（强度 slot+1） */
function withVariant(seed: string, card: ActionType, variant: number, slot: number, upgraded = false) {
    const s = started(2, seed);
    const me = s.turn!;
    putCard(s, me, card, slot, upgraded);
    s.players[me].actionSlots.find((c) => c.type === card)!.variant = variant;
    s.players[me].money = 50;
    return { s, me };
}

const decisions = (s: GameState, kind: Decision["kind"]) => s.pending.filter((d) => d.kind === kind);

describe("变体建造（M7-5-2）", () => {
    it("粉亭建 I：强度 1 也能多造 1 个休憩亭，多付 1 元（共 3 元）；II 面不多付", () => {
        for (const upgraded of [false, true]) {
            const { s, me } = withVariant(`v-b1-${upgraded}`, "build", 1, 0, upgraded);
            const move = getLegalMoves(s, me).find((m) => m.t === "build" && m.builds.length === 2 && m.builds[1].building === "pavilion" && m.builds[0].building !== "pavilion");
            expect(move).toBeDefined();
            const first = move!.t === "build" ? move!.builds[0] : null;
            const money = s.players[me].money;
            const r = go(s, me, move!);
            const paid = money - r.state.players[me].money;
            // 盖到放置奖励可能拿钱，看 built 事件里的价钱
            const costs = r.events.filter((e) => e.type === "built").map((e) => (e.type === "built" ? e.cost : 0));
            expect(costs).toEqual([first!.hexes.length * 2, upgraded ? 2 : 3]);
            expect(paid).toBeLessThanOrEqual(costs[0] + costs[1]);
        }
    });

    it("粉亭建：照常能造就不算额外的；两个都不是休憩亭不行", () => {
        const { s, me } = withVariant("v-b1-normal", "build", 1, 1);
        const one = getLegalMoves(s, me).find((m) => m.t === "build" && m.builds.length === 1 && m.builds[0].building === "pavilion")!;
        const r = go(s, me, one);
        expect(r.events.find((e) => e.type === "built")).toMatchObject({ cost: 2 });
        // 强度 1 的 I 面：1 格饲养区 + 另一个不是休憩亭的，不行
        const { s: t, me: m2 } = withVariant("v-b1-bad", "build", 1, 0);
        const ones = getLegalMoves(t, m2).flatMap((m) => (m.t === "build" && m.builds.length === 1 && m.builds[0].building === "enclosure1" ? [m.builds[0]] : []));
        expect(ones.length).toBeGreaterThan(1);
        expect(validateMove(t, m2, { t: "build", x: 0, builds: [ones[0], ones[1]] })).not.toBeNull();
    });

    it("黑亭建：多造的是贩售亭", () => {
        const { s, me } = withVariant("v-b2", "build", 2, 0);
        const move = getLegalMoves(s, me).find((m) => m.t === "build" && m.builds.length === 2);
        expect(move).toBeDefined();
        if (move?.t === "build") expect(move.builds[1].building).toBe("kiosk");
        go(s, me, move!);
    });

    it("+1 建：强度 2 能造 3 格的；II 面能造两个一样的标准饲养区，贩售亭还是只能 1 个", () => {
        const { s, me } = withVariant("v-b3", "build", 3, 1);
        expect(getLegalMoves(s, me).some((m) => m.t === "build" && m.builds[0].building === "enclosure3")).toBe(true);
        go(s, me, getLegalMoves(s, me).find((m) => m.t === "build" && m.builds[0].building === "enclosure3")!);
        const { s: t, me: m2 } = withVariant("v-b3-ii", "build", 3, 1, true);
        const ones = getLegalMoves(t, m2).filter((m) => m.t === "build" && m.builds.length === 1 && m.builds[0].building === "enclosure1");
        // 两个 1 格饲养区：第二个挨着第一个
        let pair: Move | undefined;
        for (const a of ones) {
            for (const b of ones) {
                if (a.t !== "build" || b.t !== "build" || a === b) continue;
                const mv: Move = { t: "build", x: 0, builds: [a.builds[0], b.builds[0]] };
                if (validateMove(t, m2, mv) === null) {
                    pair = mv;
                    break;
                }
            }
            if (pair) break;
        }
        expect(pair).toBeDefined();
        go(t, m2, pair!);
        // 基础卡不行
        const base = started(2, "v-b3-ii");
        putCard(base, base.turn!, "build", 1, true);
        base.players[base.turn!].money = 50;
        expect(validateMove(base, base.turn!, pair!)).toBe("same-building-twice");
    });

    it("山水建：能盖 1 格岩石 / 水域，I 面多付 2 元，II 面拿 2 元；基础卡不行", () => {
        for (const upgraded of [false, true]) {
            const { s, me } = withVariant(`v-b4-${upgraded}`, "build", 4, 4, upgraded);
            const map = mapHexes(s.players[me]);
            const onTerrain = getLegalMoves(s, me).find((m) => m.t === "build" && m.builds.length === 1 && m.builds[0].hexes.some((h) => map.get(h)?.terrain !== "land"));
            expect(onTerrain).toBeDefined();
            const before = s.players[me].money;
            const r = go(s, me, onTerrain!);
            const built = r.events.find((e) => e.type === "built");
            const size = onTerrain!.t === "build" ? onTerrain!.builds[0].hexes.length : 0;
            expect(built).toMatchObject({ cost: size * 2 + (upgraded ? 0 : 2) });
            if (upgraded) expect(r.events.some((e) => e.type === "gain" && JSON.stringify(e).includes("山水建"))).toBe(true);
            expect(r.state.players[me].buildings.at(-1)!.terrain).toBe(true);
            expect(before).toBeGreaterThan(0);
            // 基础卡同一步不行
            const base = started(2, `v-b4-${upgraded}`);
            putCard(base, base.turn!, "build", 4, upgraded);
            base.players[base.turn!].money = 50;
            expect(validateMove(base, base.turn!, onTerrain!)).toBe("not-land");
        }
    });
});

describe("变体动物（M7-5-2）", () => {
    // 420：1 格、4 元、要 1 个欧洲图标
    const setupIgnore = (seed: string, variant: number, slot: number, upgraded = false) => {
        const { s, me } = withVariant(seed, "animals", variant, slot, upgraded);
        give(s, me, "420");
        addBuilding(s, me, "enclosure1");
        addBuilding(s, me, "enclosure1");
        return { s, me };
    };

    it("动物减条件 I：强度 5 只打这 1 只可以少 1 个条件，打了就不能再打；强度 4 不行；基础卡不行", () => {
        const { s, me } = setupIgnore("v-a1", 1, 4);
        const play = getLegalMoves(s, me).find((m) => m.t === "animals" && m.play?.card === "420");
        expect(play).toBeDefined();
        const r = go(s, me, play!);
        expect(decisions(r.state, "playAnimal")).toHaveLength(0);
        const weak = setupIgnore("v-a1", 1, 3);
        expect(getLegalMoves(weak.s, weak.me).some((m) => m.t === "animals" && m.play?.card === "420")).toBe(false);
        const base = setupIgnore("v-a1", 0, 4);
        expect(getLegalMoves(base.s, base.me).some((m) => m.t === "animals" && m.play?.card === "420")).toBe(false);
    });

    it("有「忽略 3 个条件」板块时先用减条件；板块要玩家说用才用掉（12-18 20:32）", () => {
        const { s, me } = setupIgnore("v-a1-tile", 1, 4);
        s.players[me].keptTiles = ["ignore3"];
        const play = getLegalMoves(s, me).find((m) => m.t === "animals" && m.play?.card === "420")!;
        expect(play.t === "animals" && play.play?.useTile).toBeUndefined();
        let r = go(s, me, play);
        expect(r.state.players[me].keptTiles).toEqual(["ignore3"]);
        // 基础卡：要靠板块才能打，指令里不写用板块就不行
        const base = setupIgnore("v-a1-tile", 0, 4);
        base.s.players[base.me].keptTiles = ["ignore3"];
        const move = getLegalMoves(base.s, base.me).find((m) => m.t === "animals" && m.play?.card === "420")!;
        expect(move.t === "animals" && move.play?.useTile).toBe(true);
        if (move.t !== "animals" || !move.play) throw new Error("no play");
        const { useTile: _u, ...noTile } = move.play;
        expect(validateMove(base.s, base.me, { ...move, play: noTile })).toBe("condition-not-met");
        r = go(base.s, base.me, move);
        expect(r.state.players[base.me].keptTiles).toBeUndefined();
    });

    it("动物减条件：不用的话照常能打 2 只", () => {
        const { s, me } = setupIgnore("v-a1-free", 1, 4);
        s.players[me].partnerZoos.push("europe"); // 有伙伴动物园不算图标；给一只欧洲动物当图标
        give(s, me, "405");
        const play = getLegalMoves(s, me).find((m) => m.t === "animals" && m.play?.card === "405")!;
        const r = go(s, me, play);
        expect(decisions(r.state, "playAnimal")).toHaveLength(1);
    });

    it("动物 -2C I：第一只便宜 2 元，第二只照常；II 面每只可以多付 2 元 +1 吸引力", () => {
        const { s, me } = withVariant("v-a3", "animals", 3, 4);
        give(s, me, "405");
        give(s, me, "410");
        addBuilding(s, me, "enclosure1");
        addBuilding(s, me, "enclosure1");
        const first = getLegalMoves(s, me).find((m) => m.t === "animals" && m.play?.card === "405")!;
        const r = go(s, me, first);
        expect(r.events.find((e) => e.type === "animalPlayed")).toMatchObject({ cost: 6 });
        const { s: t, me: m2 } = withVariant("v-a3-ii", "animals", 3, 1, true);
        give(t, m2, "405");
        addBuilding(t, m2, "enclosure1");
        const boost = getLegalMoves(t, m2).find((m) => m.t === "animals" && m.play?.card === "405" && m.play.boost === true)!;
        expect(boost).toBeDefined();
        const appeal = t.players[m2].appeal;
        const r2 = go(t, m2, boost);
        expect(r2.events.find((e) => e.type === "animalPlayed")).toMatchObject({ cost: 10 });
        expect(r2.state.players[m2].appeal).toBeGreaterThan(appeal);
        // 基础卡不能 boost
        const base = started(2, "v-a3-ii");
        putCard(base, base.turn!, "animals", 1, true);
        expect(validateMove(base, base.turn!, boost)).not.toBeNull();
        // 打出时不带 boost，之后也可以立即用 boostAnimal 补一次（每只限一次）
        const { s: t2, me: m3 } = withVariant("v-a3-ii-now", "animals", 3, 1, true);
        give(t2, m3, "405");
        addBuilding(t2, m3, "enclosure1");
        const normal = getLegalMoves(t2, m3).find((m) => m.t === "animals" && m.play?.card === "405" && !m.play.boost)!;
        const r3 = go(t2, m3, normal);
        const mBefore = r3.state.players[m3].money;
        const aBefore = r3.state.players[m3].appeal;
        expect(validateMove(r3.state, m3, { t: "boostAnimal" })).toBeNull();
        const r4 = go(r3.state, m3, { t: "boostAnimal" });
        expect(r4.state.players[m3].money).toBe(mBefore - 2);
        expect(r4.state.players[m3].appeal).toBe(aBefore + 1);
        expect(validateMove(r4.state, m3, { t: "boostAnimal" })).toBe("wrong-choice");
        // 已经在 play 里 boost 过的同一只不能再用 boostAnimal
        expect(validateMove(r2.state, m2, { t: "boostAnimal" })).toBe("wrong-choice");
    });

    it("动物狩猎：做完以后手里没有动物，排「狩猎」，答了翻 4 张", () => {
        const { s, me } = withVariant("v-a2", "animals", 2, 2);
        // 手里的动物都弃掉（牌数不变）
        const animalsInHand = s.players[me].hand.filter((c) => /^[45]\d\d$/.test(c));
        s.players[me].hand = s.players[me].hand.filter((c) => !animalsInHand.includes(c));
        s.board.discard.push(...animalsInHand);
        give(s, me, "405");
        addBuilding(s, me, "enclosure1");
        const play = getLegalMoves(s, me).find((m) => m.t === "animals" && m.play?.card === "405")!;
        let st = go(s, me, play).state;
        // 先把动物能力带出来的（机灵挪卡）答掉，狩猎在"做完以后"那一层
        const hunt = st.pending.find((d) => d.kind === "marine" && d.keyword === "HUNTER")!;
        expect(hunt).toBeDefined();
        for (let d = st.pending.find((x) => x.id !== hunt.id); d !== undefined; d = st.pending.find((x) => x.id !== hunt.id)) {
            const id = d.id;
            st = go(st, me, getLegalMoves(st, me).find((m) => m.t === "decide" && m.id === id)!).state;
        }
        const r = go(st, me, { t: "decide", id: hunt.id, choice: { kind: "marine", option: "hunt" } });
        expect(r.events.find((e) => e.type === "lookedAtCards")).toMatchObject({ keyword: "HUNTER" });
    });

    it("动物标记 I：做完以后标示 1 张；II：从展示区打带自己标记的 +1 声望", () => {
        const { s, me } = withVariant("v-a4", "animals", 4, 2);
        give(s, me, "405");
        addBuilding(s, me, "enclosure1");
        const play = getLegalMoves(s, me).find((m) => m.t === "animals" && m.play?.card === "405")!;
        const st = go(s, me, play).state;
        expect(st.pending.some((d) => d.kind === "marine" && d.keyword === "MARK" && d.after === true)).toBe(true);
        const { s: t, me: m2 } = withVariant("v-a4-ii", "animals", 4, 2, true);
        toDisplay(t, 0, "405");
        t.board.marks = [{ card: "405", seat: m2 }];
        t.players[m2].reputation = 5;
        addBuilding(t, m2, "enclosure1");
        const fromDisplay = getLegalMoves(t, m2).find((m) => m.t === "animals" && m.play?.card === "405" && m.play.from === 0)!;
        const rep = t.players[m2].reputation;
        const r = go(t, m2, fromDisplay);
        expect(r.events.some((e) => e.type === "gain" && JSON.stringify(e).includes("动物标记 II"))).toBe(true);
        expect(r.state.players[m2].reputation).toBeGreaterThan(rep);
    });
});

describe("变体卡牌（M7-5-2）", () => {
    it("不弃牌：强度 5 抽 3 张不用弃", () => {
        const { s, me } = withVariant("v-c1", "cards", 1, 4);
        const r = go(s, me, { t: "cards", x: 0 });
        expect(decisions(r.state, "discardCards")).toHaveLength(0);
        expect(r.events.find((e) => e.type === "drewCards")).toMatchObject({ cards: expect.any(Array) });
    });

    it("刨挖牌：点了先决定刨挖（可以不挖），挖完才选抽牌还是精选；指令里不能直接带抽的、精选的", () => {
        const { s, me } = withVariant("v-c2", "cards", 2, 2, true);
        expect(validateMove(s, me, { t: "cards", x: 0, draw: { deck: 1, slots: [] } })).toBe("wrong-choice");
        expect(validateMove(s, me, { t: "cards", x: 0, snap: 0 })).toBe("wrong-choice");
        let st = go(s, me, { t: "cards", x: 0 }).state;
        const dig = st.pending.find((d) => d.kind === "digging")!;
        const choice = st.pending.find((d) => d.kind === "cardsChoice")!;
        expect(dig).toMatchObject({ remaining: 2, card: "V:cards_2" });
        expect(validateMove(st, me, { t: "decide", id: choice.id, choice: { kind: "cardsChoice" } })).toBe("decision-pending");
        st = go(st, me, { t: "decide", id: dig.id, choice: { kind: "digging", slot: 0 } }).state;
        const dig2 = st.pending.find((d) => d.kind === "digging");
        if (dig2) st = go(st, me, { t: "decide", id: dig2.id, choice: { kind: "digging" } }).state;
        // 强度 3 的 II 面能精选
        expect(validateMove(st, me, { t: "decide", id: choice.id, choice: { kind: "cardsChoice", snap: 5 } })).toBeNull();
        st = go(st, me, { t: "decide", id: choice.id, choice: { kind: "cardsChoice" } }).state;
        expect(st.pending.find((d) => d.kind === "drawCards")).toMatchObject({ remaining: 2 });
        // I 面强度 3 不能精选；抽牌直接抽
        const i = withVariant("v-c2-i", "cards", 2, 2);
        let t = go(i.s, i.me, { t: "cards", x: 0 }).state;
        const d1 = t.pending.find((d) => d.kind === "digging")!;
        t = go(t, i.me, { t: "decide", id: d1.id, choice: { kind: "digging" } }).state;
        const c1 = t.pending.find((d) => d.kind === "cardsChoice")!;
        expect(validateMove(t, i.me, { t: "decide", id: c1.id, choice: { kind: "cardsChoice", snap: 5 } })).toBe("snap-too-weak");
        const hand = t.players[i.me].hand.length;
        t = go(t, i.me, { t: "decide", id: c1.id, choice: { kind: "cardsChoice" } }).state;
        expect(t.players[i.me].hand.length).toBe(hand + 2);
    });

    it("精选牌 I：强度 3 就能精选；II 强度 5 能精选 2 张；基础卡不行", () => {
        const { s, me } = withVariant("v-c3", "cards", 3, 2);
        expect(validateMove(s, me, { t: "cards", x: 0, snap: 5 })).toBeNull();
        const base = started(2, "v-c3");
        putCard(base, base.turn!, "cards", 2);
        expect(validateMove(base, base.turn!, { t: "cards", x: 0, snap: 5 })).toBe("snap-too-weak");
        const { s: t, me: m2 } = withVariant("v-c3-ii", "cards", 3, 4, true);
        const hand = t.players[m2].hand.length;
        const r = go(t, m2, { t: "cards", x: 0, snap: 1, snapAlso: 4 });
        expect(r.state.players[m2].hand.length).toBe(hand + 2);
        expect(validateMove(t, m2, { t: "cards", x: 0, snap: 1, snapAlso: 1 })).toBe("wrong-choice");
        const { s: u, me: m3 } = withVariant("v-c3-ii-4", "cards", 3, 3, true);
        expect(validateMove(u, m3, { t: "cards", x: 0, snap: 1, snapAlso: 4 })).toBe("wrong-choice");
    });

    it("机灵牌：做完以后挪一张卡到 1 号位，I 面付 2 元，II 面不要钱；可以不挪", () => {
        for (const upgraded of [false, true]) {
            const { s, me } = withVariant(`v-c4-${upgraded}`, "cards", 4, 2, upgraded);
            let st = go(s, me, { t: "cards", x: 0 }).state;
            const d = st.pending.find((x) => x.kind === "moveActionCard")!;
            expect(d).toMatchObject({ card: "V:cards_4", ...(upgraded ? {} : { cost: 2 }) });
            for (let other = st.pending.find((x) => x.id !== d.id); other !== undefined; other = st.pending.find((x) => x.id !== d.id)) {
                const id = other.id;
                st = go(st, me, getLegalMoves(st, me).find((m) => m.t === "decide" && m.id === id)!).state;
            }
            const money = st.players[me].money;
            const r = go(st, me, { t: "decide", id: d.id, choice: { kind: "moveActionCard", card: "build", to: 1 } });
            expect(r.state.players[me].actionSlots[0].type).toBe("build");
            expect(r.state.players[me].money).toBe(money - (upgraded ? 0 : 2));
        }
    });
});

describe("山水建和综合研究员（M7-5-3 随机局查出来的）", () => {
    it("有综合研究员时盖岩石水域不算山水建的（不多付、不记，盖 2 格也行）", () => {
        const s = started(2, "v-b4-219");
        const me = s.turn!;
        putCard(s, me, "build", 4, false);
        s.players[me].actionSlots.find((c) => c.type === "build")!.variant = 4;
        s.players[me].money = 50;
        takeOut(s, "219");
        s.players[me].sponsors.push("219");
        const map = mapHexes(s.players[me]);
        const two = getLegalMoves(s, me).find((m) => m.t === "build" && m.builds[0].hexes.filter((h) => map.get(h)?.terrain !== "land").length >= 2);
        if (two === undefined) return; // 这张地图上没有挨着的两格（种子定的，一般有）
        const r = go(s, me, two);
        expect(r.state.players[me].buildings.at(-1)!.terrain).toBeUndefined();
        expect(r.events.find((e) => e.type === "built")).toMatchObject({ cost: (two.t === "build" ? two.builds[0].hexes.length : 0) * 2 });
    });
});

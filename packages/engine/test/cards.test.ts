// M1-3：卡牌行动 I / II、精选、展示区和声望范围、休息轨、牌库洗牌。
import { describe, expect, it } from "vitest";
import {
    applyMove,
    BREAK_TRACK_LENGTH,
    checkInvariants,
    createGame,
    eventsForViewer,
    gainReputation,
    getLegalMoves,
    HIDDEN,
    isKeepDecision,
    nextRandom,
    pickRandomMove,
    seatsToAct,
    toPlayerView,
    validateMove,
    type ActionType,
    type Decision,
    type GameState,
    type Move,
    type PlayerCount,
} from "../src/ark/index.js";
import { walkSeeds } from "./helpers.js";

function seeded(seed: number) {
    let s = seed;
    return () => {
        let r: number;
        [r, s] = nextRandom(s);
        return r;
    };
}

/** 开好一局、大家留完牌，轮到先手 */
function started(n: PlayerCount = 2, seed = "cards"): GameState {
    let s = createGame({ playerCount: n }, seed);
    while (s.phase === "setup") {
        const d = s.pending.filter(isKeepDecision)[0];
        s = applyMove(s, d.seat, { t: "keepCards", keep: d.options.slice(0, 4) }).state;
    }
    return s;
}

/** 把某张行动卡挪到某个位置（0 起，强度 = 位置 + 1）、可以顺手升级 */
function putCard(s: GameState, seat: number, card: ActionType, slot: number, upgraded = false) {
    const slots = s.players[seat].actionSlots;
    const i = slots.findIndex((c) => c.type === card);
    const [c] = slots.splice(i, 1);
    c.upgraded = upgraded;
    slots.splice(slot, 0, c);
}

/** 卡牌卡放在强度 strength 的位置（strength 1~5） */
function cardsAt(strength: number, upgraded = false, n: PlayerCount = 2): GameState {
    const s = started(n);
    putCard(s, s.turn!, "cards", strength - 1, upgraded);
    return s;
}

const cards = (x = 0, extra: Partial<Extract<Move, { t: "cards" }>> = {}): Move => ({ t: "cards", x, ...extra });
const err = (s: GameState, move: Move) => validateMove(s, s.turn!, move);
const mine = (s: GameState, kind: Decision["kind"]) => s.pending.find((d) => d.seat === s.turn && d.kind === kind);

describe("卡牌 I（规则书第 9 页）", () => {
    it.each([
        [1, 1, 1],
        [2, 1, 0],
        [3, 2, 1],
        [4, 2, 0],
        [5, 3, 1],
    ])("强度 %i：从牌库抽 %i 张，弃 %i 张", (strength, draw, discard) => {
        const s = cardsAt(strength);
        const seat = s.turn!;
        const top = s.board.deck.slice(0, draw);
        const r = applyMove(s, seat, cards());
        const p = r.state.players[seat];
        expect(p.hand).toEqual([...s.players[seat].hand, ...top]);
        expect(r.state.board.display).toEqual(s.board.display); // I 面不碰展示区
        const d = mine(r.state, "discardCards");
        if (discard === 0) {
            expect(d).toBeUndefined();
            return;
        }
        expect(d).toMatchObject({ kind: "discardCards", count: discard });
        // 弃一张原来手上的
        const gone = p.hand[0];
        const r2 = applyMove(r.state, seat, { t: "decide", id: d!.id, choice: { kind: "discardCards", cards: [gone] } });
        expect(r2.state.players[seat].hand).toHaveLength(p.hand.length - 1);
        expect(r2.state.board.discard.at(-1)).toBe(gone);
        expect(checkInvariants(r2.state)).toEqual([]);
    });

    it("强度 6 以上按 5 算：抽 3 弃 1", () => {
        const s = cardsAt(5);
        s.players[s.turn!].xTokens = 2;
        const r = applyMove(s, s.turn!, cards(2));
        expect(r.events[0]).toMatchObject({ type: "action", card: "cards", strength: 7, x: 2 });
        expect(r.state.players[s.turn!].hand).toHaveLength(4 + 3);
        expect(mine(r.state, "discardCards")).toMatchObject({ count: 1 });
    });

    it("I 面不能从展示区抽", () => {
        expect(err(cardsAt(5), cards(0, { draw: { deck: 1, slots: [0] } }))).toBe("not-upgraded");
    });

    it("精选：强度 5 才行，拿展示区任意一格、不看声望，不再抽也不用弃", () => {
        expect(err(cardsAt(4), cards(0, { snap: 0 }))).toBe("snap-too-weak");
        const s = cardsAt(5);
        const seat = s.turn!;
        expect(s.players[seat].reputation).toBe(1); // 声望范围只有第 1 格
        const card = s.board.display[5]!;
        const r = applyMove(s, seat, cards(0, { snap: 5 }));
        expect(r.state.players[seat].hand).toEqual([...s.players[seat].hand, card]);
        expect(r.state.board.display[5]).toBeNull(); // 回合结束才补
        expect(r.state.board.deck).toEqual(s.board.deck);
        expect(r.state.pending).toEqual([]);
        expect(r.events).toContainEqual({ type: "tookFromDisplay", seat, slot: 5, card, snap: true });
    });

    it("精选不能和抽牌一起，空格子不能精选", () => {
        const s = cardsAt(5);
        expect(err(s, cards(0, { snap: 0, draw: { deck: 1, slots: [] } }))).toBe("wrong-choice");
        s.board.display[2] = null;
        expect(err(s, cards(0, { snap: 2 }))).toBe("empty-slot");
        expect(err(s, cards(0, { snap: 6 }))).toBe("out-of-range");
    });

    it("弃牌要弃手上有的、张数对的", () => {
        const s = cardsAt(1);
        const seat = s.turn!;
        const r = applyMove(s, seat, cards());
        const id = mine(r.state, "discardCards")!.id;
        const decide = (c: string[]): Move => ({ t: "decide", id, choice: { kind: "discardCards", cards: c } });
        const hand = r.state.players[seat].hand;
        expect(validateMove(r.state, seat, decide([]))).toBe("wrong-count");
        expect(validateMove(r.state, seat, decide([hand[0], hand[1]]))).toBe("wrong-count");
        expect(validateMove(r.state, seat, decide([r.state.board.deck[0]]))).toBe("not-in-hand");
        expect(validateMove(r.state, seat, decide([hand.at(-1)!]))).toBeNull(); // 刚抽的也能弃
        // 弃完才能结束回合
        expect(validateMove(r.state, seat, { t: "endTurn" })).toBe("decision-pending");
    });
});

describe("卡牌 II（规则书第 9 页）", () => {
    it.each([
        [1, 1, 0],
        [2, 2, 1],
        [3, 2, 0],
        [4, 3, 1],
        [5, 4, 1],
    ])("强度 %i：抽 %i 张，弃 %i 张", (strength, draw, discard) => {
        const s = cardsAt(strength, true);
        const seat = s.turn!;
        const r = applyMove(s, seat, cards(0, { draw: { deck: draw, slots: [] } }));
        expect(r.state.players[seat].hand).toHaveLength(4 + draw);
        expect(mine(r.state, "drawCards")).toBeUndefined();
        if (discard === 0) expect(mine(r.state, "discardCards")).toBeUndefined();
        else expect(mine(r.state, "discardCards")).toMatchObject({ count: discard });
    });

    it("从声望范围内的展示区拿：声望 1 只能拿第 1 格，声望 4 能拿第 1~3 格", () => {
        const s = cardsAt(4, true);
        const seat = s.turn!;
        expect(err(s, cards(0, { draw: { deck: 0, slots: [1] } }))).toBe("out-of-range");
        expect(err(s, cards(0, { draw: { deck: 0, slots: [0] } }))).toBeNull();
        s.players[seat].reputation = 4;
        expect(err(s, cards(0, { draw: { deck: 1, slots: [0, 2] } }))).toBeNull();
        expect(err(s, cards(0, { draw: { deck: 0, slots: [3] } }))).toBe("out-of-range");
    });

    it("一批最多抽到规定的张数，至少 1 张，格子不能重复", () => {
        const s = cardsAt(4, true); // 抽 3
        s.players[s.turn!].reputation = 9;
        expect(err(s, cards(0, { draw: { deck: 2, slots: [0, 1] } }))).toBe("wrong-draw-count");
        expect(err(s, cards(0, { draw: { deck: 0, slots: [] } }))).toBe("wrong-draw-count");
        expect(err(s, cards(0, { draw: { deck: 0, slots: [1, 1] } }))).toBe("wrong-choice");
    });

    it("规则书的例子：强度 5、抽 4 弃 1。先拿展示区的狮子，再从牌库抽 2，看了再拿展示区另一张，最后弃 1", () => {
        const s = cardsAt(5, true);
        const seat = s.turn!;
        s.players[seat].reputation = 9; // 声望范围到第 4 格
        const lion = s.board.display[2]!;
        const caracal = s.board.display[3]!;
        const top2 = s.board.deck.slice(0, 2);

        // 第一步：指令里带第一批（狮子）
        let r = applyMove(s, seat, cards(0, { draw: { deck: 0, slots: [2] } }));
        let d = mine(r.state, "drawCards")!;
        expect(d).toMatchObject({ remaining: 3, range: 4, thenDiscard: 1 });
        // 第二步：从牌库抽 2
        r = applyMove(r.state, seat, { t: "decide", id: d.id, choice: { kind: "drawCards", deck: 2, slots: [] } });
        d = mine(r.state, "drawCards")!;
        expect(d).toMatchObject({ remaining: 1 });
        // 拿走的狮子那格还空着（回合结束才补），不能再拿
        expect(validateMove(r.state, seat, { t: "decide", id: d.id, choice: { kind: "drawCards", deck: 0, slots: [2] } })).toBe("empty-slot");
        // 第三步：拿狞猫
        r = applyMove(r.state, seat, { t: "decide", id: d.id, choice: { kind: "drawCards", deck: 0, slots: [3] } });
        expect(mine(r.state, "drawCards")).toBeUndefined();
        expect(r.state.players[seat].hand.slice(-4)).toEqual([lion, ...top2, caracal]);
        // 第四步：弃 1
        const dd = mine(r.state, "discardCards")!;
        r = applyMove(r.state, seat, { t: "decide", id: dd.id, choice: { kind: "discardCards", cards: [top2[0]] } });
        expect(r.state.players[seat].hand).toHaveLength(4 + 3);
        expect(checkInvariants(r.state)).toEqual([]);

        // 回合结束：第 3、4 格空着，后面的往前挪，顺序不变，从牌库补 2 张
        const before = r.state.board.display;
        const deckTop = r.state.board.deck.slice(0, 2);
        r = applyMove(r.state, seat, { t: "endTurn" });
        expect(r.state.board.display).toEqual([before[0], before[1], before[4], before[5], ...deckTop]);
    });

    it("精选：强度 3 起就行（2 不行）", () => {
        expect(err(cardsAt(2, true), cards(0, { snap: 0 }))).toBe("snap-too-weak");
        expect(err(cardsAt(3, true), cards(0, { snap: 5 }))).toBeNull();
    });

    it("II 面声望能超过 9；I 面最多到 9", () => {
        const one = cardsAt(1);
        const two = cardsAt(1, true);
        for (const s of [one, two]) {
            s.players[s.turn!].reputation = 8;
            gainReputation(s, s.turn!, 3, "测试", []);
        }
        expect(one.players[one.turn!].reputation).toBe(9);
        expect(two.players[two.turn!].reputation).toBe(11);
    });
});

describe("休息轨（规则书第 7、9、18 页）", () => {
    it("卡牌行动先推休息轨 2 格，精选也推", () => {
        for (const move of [cards(), cards(0, { snap: 0 })]) {
            const s = cardsAt(5);
            const r = applyMove(s, s.turn!, move);
            expect(r.state.board.breakRemaining).toBe(s.board.breakRemaining - 2);
            expect(r.events).toContainEqual({ type: "breakAdvanced", seat: s.turn!, steps: 2, remaining: s.board.breakRemaining - 2 });
        }
    });

    it("走到终点：叫休息，拿 1 个 X 标记，多的格数不算；这个回合结束后休息", () => {
        const s = cardsAt(2);
        const seat = s.turn!;
        s.board.breakRemaining = 1;
        let r = applyMove(s, seat, cards());
        expect(r.state.board.breakRemaining).toBe(0);
        expect(r.state.board.breakCalledBy).toBe(seat);
        expect(r.state.players[seat].xTokens).toBe(1);
        expect(r.events).toContainEqual({ type: "breakAdvanced", seat, steps: 1, remaining: 0 });
        expect(r.events).toContainEqual({ type: "breakCalled", seat });
        expect(checkInvariants(r.state)).toEqual([]);

        // 结束回合：先补展示区，再休息。① 手牌超过 3 张的先弃（两个人都超了，同时弃）
        const display = r.state.board.display;
        const discardBefore = r.state.board.discard.length;
        const deckTop = r.state.board.deck.slice(0, 2);
        r = applyMove(r.state, seat, { t: "endTurn" });
        expect(r.state.phase).toBe("break");
        expect(r.state.turn).toBeNull();
        const discards = r.state.pending.filter((d) => d.kind === "discardCards");
        expect(discards.map((d) => d.seat).sort()).toEqual([0, 1]);
        expect(checkInvariants(r.state)).toEqual([]);
        let t = r.state;
        const events = [];
        for (const d of discards) {
            const hand = t.players[d.seat].hand;
            const count = (d as { count: number }).count;
            const rr = applyMove(t, d.seat, { t: "decide", id: d.id, choice: { kind: "discardCards", cards: hand.slice(0, count) } });
            events.push(...rr.events);
            t = rr.state;
        }
        // 都弃完：④ 展示区第 1、2 格弃掉，其余往前挪，补满；⑥ 休息标记回起点，轮到下一个人
        expect(t.players.every((p) => p.hand.length <= 3)).toBe(true);
        expect(t.board.display).toEqual([...display.slice(2), ...deckTop]);
        expect(t.board.discard).toHaveLength(discardBefore + 2 + discards.reduce((n, d) => n + (d as { count: number }).count, 0));
        expect(t.board.breakRemaining).toBe(BREAK_TRACK_LENGTH[2]);
        expect(t.board.breakCalledBy).toBeNull();
        expect(t.phase).toBe("actions");
        expect(t.turn).toBe((seat + 1) % 2);
        expect(events).toContainEqual({ type: "break", calledBy: seat, displayDiscarded: display.slice(0, 2) });
        expect(checkInvariants(t)).toEqual([]);
    });

    it("已经有人叫了休息，同一回合再推也不动、不再拿 X 标记", () => {
        const s = cardsAt(2);
        const seat = s.turn!;
        s.board.breakRemaining = 0;
        s.board.breakCalledBy = seat;
        const r = applyMove(s, seat, cards());
        expect(r.state.players[seat].xTokens).toBe(0);
        expect(r.events.some((e) => e.type === "breakAdvanced")).toBe(false);
    });

    it("X 标记手上 5 个、用 1 个打卡牌、叫了休息：最后 5 个", () => {
        const s = cardsAt(1);
        const seat = s.turn!;
        s.players[seat].xTokens = 5;
        s.board.breakRemaining = 2;
        const r = applyMove(s, seat, cards(1));
        expect(r.state.players[seat].xTokens).toBe(5);
    });
});

describe("牌库抽完", () => {
    it("弃牌堆洗成新牌库接着抽；牌一张不多一张不少", () => {
        const s = cardsAt(5);
        const seat = s.turn!;
        // 只留 1 张在牌库，其余挪进弃牌堆
        const rest = s.board.deck.splice(1);
        s.board.discard.push(...rest);
        const r = applyMove(s, seat, cards());
        expect(r.state.players[seat].hand).toHaveLength(4 + 3);
        expect(r.events).toContainEqual({ type: "deckReshuffled", count: s.board.discard.length });
        expect(r.state.board.discard).toEqual([]);
        expect(checkInvariants(r.state)).toEqual([]);
    });

    it("牌库和弃牌堆都空了：能抽几张抽几张，不报错", () => {
        const s = cardsAt(5);
        const seat = s.turn!;
        s.players[(seat + 1) % 2].hand.push(...s.board.deck.splice(0), ...s.board.discard.splice(0));
        const r = applyMove(s, seat, cards());
        expect(r.state.players[seat].hand).toHaveLength(4);
        expect(mine(r.state, "discardCards")).toMatchObject({ count: 1 });
    });
});

describe("看得到什么", () => {
    it("别人只知道我从牌库抽了几张、弃了几张；从展示区拿的大家都看得到", () => {
        const s = cardsAt(5, true);
        const seat = s.turn!;
        const other = (seat + 1) % 2;
        const r = applyMove(s, seat, cards(0, { draw: { deck: 2, slots: [0] } }));
        const forOther = eventsForViewer(r.events, other);
        const drew = forOther.find((e) => e.type === "drewCards");
        expect(drew).toMatchObject({ cards: [HIDDEN, HIDDEN] });
        expect(forOther.find((e) => e.type === "tookFromDisplay")).toMatchObject({ card: s.board.display[0] });
        expect(eventsForViewer(r.events, seat).find((e) => e.type === "drewCards")).toMatchObject({ cards: s.board.deck.slice(0, 2) });

        const d = mine(r.state, "drawCards")!;
        const r2 = applyMove(r.state, seat, { t: "decide", id: d.id, choice: { kind: "drawCards", deck: 1, slots: [] } });
        const dd = mine(r2.state, "discardCards")!;
        const gone = r2.state.players[seat].hand[0];
        const r3 = applyMove(r2.state, seat, { t: "decide", id: dd.id, choice: { kind: "discardCards", cards: [gone] } });
        expect(eventsForViewer(r3.events, other)).toEqual([{ type: "discardedCards", seat, cards: [HIDDEN], privateTo: seat }]);
        // 弃牌堆背面朝上：谁的视图里都看不到内容
        expect(toPlayerView(r3.state, seat).board.discard.every((c) => c === HIDDEN)).toBe(true);
    });
});

describe("随机走（加上卡牌行动）", () => {
    it.each([2, 3, 4] as PlayerCount[])("%i 人局：随机电脑走 800 步，每步都有路走、过不变量，休息过好几次", (n) => {
        for (const seed of walkSeeds([1, 2, 3])) {
            const random = seeded(seed * 1000 + n);
            let s = createGame({ playerCount: n }, `cards-walk-${n}-${seed}`);
            let breaks = 0;
            let reshuffles = 0;
            for (let step = 0; step < 800; step++) {
                if (s.phase === "ended") break; // 打完了（M1-8 起随机对局会打到终局）
                const seat = seatsToAct(s)[0];
                const moves = getLegalMoves(s, seat);
                expect(moves.length).toBeGreaterThan(0);
                for (const m of moves) expect(validateMove(s, seat, m)).toBeNull();
                const r = applyMove(s, seat, pickRandomMove(moves, random));
                breaks += r.events.filter((e) => e.type === "break").length;
                reshuffles += r.events.filter((e) => e.type === "deckReshuffled").length;
                s = r.state;
                const problems = checkInvariants(s);
                if (problems.length > 0) throw new Error(`第 ${step} 步：${problems.join("；")}`);
            }
            expect(breaks).toBeGreaterThan(2);
            void reshuffles;
        }
    });
});

// M1-1：开局、开局选牌、座位视图、不变量。
import { describe, expect, it } from "vitest";
import {
    applyMove,
    BREAK_TRACK_LENGTH,
    checkInvariants,
    createGame,
    eventsForViewer,
    getLegalMoves,
    HIDDEN,
    nextRandom,
    pickRandomMove,
    seatsToAct,
    toPlayerView,
    isKeepDecision,
    type GameState,
    type PlayerCount,
} from "../src/ark/index.js";

/** 开局选牌的待决定 */
const keeps = (s: GameState) => s.pending.filter(isKeepDecision);

const COUNTS: PlayerCount[] = [2, 3, 4];

/** 带种子的 () => [0,1)，给随机电脑用 */
function seeded(seed: number) {
    let s = seed;
    return () => {
        let r: number;
        [r, s] = nextRandom(s);
        return r;
    };
}

/** 每个人随机留 4 张，走到行动阶段 */
function finishSetup(state: GameState, seed = 1): GameState {
    const random = seeded(seed);
    while (state.phase === "setup") {
        const seat = seatsToAct(state)[0];
        state = applyMove(state, seat, pickRandomMove(getLegalMoves(state, seat), random)).state;
        expect(checkInvariants(state)).toEqual([]);
    }
    return state;
}

describe("开局", () => {
    it("同一个种子开局两次一模一样，换个种子就不一样", () => {
        const a = createGame({ playerCount: 3 }, "seed-a");
        expect(createGame({ playerCount: 3 }, "seed-a")).toEqual(a);
        expect(createGame({ playerCount: 3 }, "seed-b").board.deck).not.toEqual(a.board.deck);
    });

    it.each(COUNTS)("%i 人局：牌堆 212 张、展示区 6 张、每人发 8 张和 2 张终局卡、基础项目几张、休息轨几格", (n) => {
        const s = createGame({ playerCount: n }, `count-${n}`);
        expect(checkInvariants(s)).toEqual([]);
        expect(s.board.deck.length + 6 + 8 * n).toBe(212);
        expect(s.board.display).toHaveLength(6);
        expect(s.board.displayRevealed).toBe(false);
        expect(s.pending).toHaveLength(n);
        for (const d of keeps(s)) expect(d.options).toHaveLength(8);
        for (const p of s.players) expect(p.finalScoring).toHaveLength(2);
        expect(s.board.finalScoringDeck).toHaveLength(11 - 2 * n);
        expect(s.board.baseProjects).toHaveLength(n === 4 ? 4 : 3);
        expect(s.board.breakRemaining).toBe(BREAK_TRACK_LENGTH[n]);
        expect(s.phase).toBe("setup");
        expect(s.turn).toBeNull();
    });

    it("起始资源：25 元，吸引力按座次 0/1/2/3，保护点 0，声望 1，工人 1 个能用 3 个躺着，地图左边 7 个标记", () => {
        const s = createGame({ playerCount: 4 }, "start");
        s.turnOrder.forEach((seat, i) => expect(s.players[seat].appeal).toBe(i));
        for (const p of s.players) {
            expect(p.money).toBe(25);
            expect(p.conservation).toBe(0);
            expect(p.reputation).toBe(1);
            expect(p.xTokens).toBe(0);
            expect(p.workers).toEqual({ active: 1, lying: 3, onBoard: 0 });
            expect(p.leftTaken).toEqual([]);
        }
    });

    it("行动卡：动物在 1 号位，其余四张随机，全是 I 面；先手随机", () => {
        const firstSeats = new Set<number>();
        const secondSlot = new Set<string>();
        for (let i = 0; i < 40; i++) {
            const s = createGame({ playerCount: 4 }, `slots-${i}`);
            firstSeats.add(s.turnOrder[0]);
            for (const p of s.players) {
                expect(p.actionSlots[0]).toEqual({ type: "animals", upgraded: false });
                expect(p.actionSlots.every((c) => !c.upgraded)).toBe(true);
                secondSlot.add(p.actionSlots[1].type);
            }
        }
        expect(firstSeats.size).toBe(4);
        expect(secondSlot.size).toBe(4);
    });

    it("不加推广牌时牌堆里没有水豚（341），加了才有", () => {
        const all = (s: GameState) => [...s.board.deck, ...s.board.display, ...keeps(s).flatMap((d) => d.options)];
        expect(all(createGame({ playerCount: 2 }, "p"))).not.toContain("341");
        expect(all(createGame({ playerCount: 2, promo: true }, "p"))).toContain("341");
    });

    it("海洋世界的牌不进基础版的牌堆", () => {
        const s = createGame({ playerCount: 4 }, "mw");
        const all = [...s.board.deck, ...s.board.display, ...keeps(s).flatMap((d) => d.options)];
        expect(all.filter((id) => Number(id) >= 529 && Number(id) <= 560)).toEqual([]);
    });
});

describe("开局选牌", () => {
    it("留的张数不对、留了没发给他的牌、留重复的，都不行", () => {
        const s = createGame({ playerCount: 2 }, "keep");
        const seat = keeps(s)[0].seat;
        const opts = keeps(s)[0].options;
        const other = keeps(s)[1].options;
        const err = (keep: string[]) => {
            try {
                applyMove(s, seat, { t: "keepCards", keep });
                return null;
            } catch (e) {
                return (e as Error).message;
            }
        };
        expect(err(opts.slice(0, 3))).toContain("wrong-count");
        expect(err([...opts.slice(0, 3), other[0]])).toContain("not-in-options");
        expect(err([opts[0], opts[0], opts[1], opts[2]])).toContain("duplicate-card");
        expect(err(opts.slice(0, 4))).toBeNull();
    });

    it("同一个人不能选两次；弃的牌马上背面朝上进弃牌堆；大家都选完才翻开展示区、先手开始", () => {
        let s = createGame({ playerCount: 3 }, "keep-flow");
        const first = keeps(s)[0];
        s = applyMove(s, first.seat, { t: "keepCards", keep: first.options.slice(0, 4) }).state;
        expect(() => applyMove(s, first.seat, { t: "keepCards", keep: first.options.slice(0, 4) })).toThrow("no-such-decision");
        expect(s.board.discard).toEqual(first.options.slice(4));
        expect(s.board.displayRevealed).toBe(false);
        expect(s.players[first.seat].hand).toEqual(first.options.slice(0, 4));

        s = finishSetup(s);
        expect(s.phase).toBe("actions");
        expect(s.turn).toBe(s.turnOrder[0]);
        expect(s.board.displayRevealed).toBe(true);
        expect(s.board.discard).toHaveLength(12);
        for (const p of s.players) expect(p.hand).toHaveLength(4);
        expect(s.version).toBe(3);
    });

    it("每个人有 70 种留法", () => {
        const s = createGame({ playerCount: 2 }, "legal");
        expect(getLegalMoves(s, keeps(s)[0].seat)).toHaveLength(70);
    });
});

describe("座位视图", () => {
    it.each(COUNTS)("%i 人局：视图里找不到别人的手牌、终局卡、待选的牌，也找不到牌库和随机数", (n) => {
        let s = createGame({ playerCount: n }, `view-${n}`);
        // 开局选到一半、和选完以后各查一次
        const half = keeps(s)[0];
        s = applyMove(s, half.seat, { t: "keepCards", keep: half.options.slice(0, 4) }).state;
        for (const state of [s, finishSetup(s, 7)]) {
            for (let viewer = 0; viewer < n; viewer++) {
                const view = toPlayerView(state, viewer);
                const text = JSON.stringify(view);
                const secret = [
                    ...state.board.deck,
                    ...state.board.discard,
                    ...state.board.finalScoringDeck.map((f) => `"${f}"`),
                    ...state.players.filter((p) => p.seat !== viewer).flatMap((p) => p.hand),
                    ...state.players.filter((p) => p.seat !== viewer).flatMap((p) => p.finalScoring.map((f) => `"${f}"`)),
                    ...keeps(state).filter((d) => d.seat !== viewer).flatMap((d) => d.options),
                    ...(state.board.displayRevealed ? [] : state.board.display.filter((c): c is string => c !== null)),
                ];
                // 公开的牌（翻开后的展示区）可能和某个编号碰巧一样，把它们拿掉再查
                const visible = new Set(view.board.display.filter((c) => c !== null && c !== HIDDEN));
                for (const id of secret) {
                    const bare = id.replaceAll('"', "");
                    if (visible.has(bare)) continue;
                    expect(text.includes(`"${bare}"`), `座位 ${viewer} 的视图里漏了 ${bare}`).toBe(false);
                }
                expect(view.rng).toBe(0);
                // 自己的东西看得到
                expect(view.players[viewer].hand).toEqual(state.players[viewer].hand);
                expect(view.players[viewer].finalScoring).toEqual(state.players[viewer].finalScoring);
                // 张数不变
                expect(view.board.deck).toHaveLength(state.board.deck.length);
            }
        }
    });

    it("弃牌堆背面朝上，谁都只看得到张数，连自己弃的也看不到；旁观的人谁的手牌都看不到", () => {
        const s = finishSetup(createGame({ playerCount: 2 }, "discard"));
        for (const viewer of [0, 1, null]) {
            const v = toPlayerView(s, viewer);
            expect(v.board.discard).toHaveLength(8);
            expect(v.board.discard.every((c) => c === HIDDEN)).toBe(true);
        }
        const view = toPlayerView(s, null);
        for (const p of view.players) expect(p.hand.every((c) => c === HIDDEN)).toBe(true);
    });

    it("事件：自己留了、弃了哪几张自己看得到，别人看到的都是 HIDDEN", () => {
        const s = createGame({ playerCount: 2 }, "events");
        const d = keeps(s)[0];
        const { events } = applyMove(s, d.seat, { t: "keepCards", keep: d.options.slice(0, 4) });
        const mine = eventsForViewer(events, d.seat)[0];
        const theirs = eventsForViewer(events, 1 - d.seat)[0];
        expect(mine.type === "keptCards" && mine.cards).toEqual(d.options.slice(0, 4));
        expect(theirs.type === "keptCards" && theirs.cards).toEqual([HIDDEN, HIDDEN, HIDDEN, HIDDEN]);
        expect(theirs.type === "keptCards" && theirs.discarded).toEqual([HIDDEN, HIDDEN, HIDDEN, HIDDEN]);
        expect(mine.type === "keptCards" && mine.discarded).toEqual(d.options.slice(4));
    });
});

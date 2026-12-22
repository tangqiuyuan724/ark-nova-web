// M7-6 随机局查出来的问题
import { describe, expect, it } from "vitest";
import {
    applyMove,
    checkInvariants,
    createGame,
    getLegalMoves,
    HIDDEN,
    mapHexes,
    pickRandomMove,
    seatsToAct,
    toPlayerView,
    validateMove,
    validatePlacement,
    type Decision,
    type GameState,
    type Move,
    type PlayerCount,
    type Seat,
    type SetupOptions,
} from "../../src/ark/index.js";
import { LONG_TESTS, seeded, started, takeOut, toDisplay } from "../helpers.js";

const go = (s: GameState, seat: Seat, move: Move) => {
    const err = validateMove(s, seat, move);
    if (err !== null) throw new Error(`${err}：${JSON.stringify(move)}`);
    const r = applyMove(s, seat, move);
    expect(checkInvariants(r.state)).toEqual([]);
    return r;
};

describe("海洋能力排着的时候局面变了（M7-6，4 人局随机局第 724 步）", () => {
    it("鲨鱼袭击排着时那一格先被拿走了：不能再选那一格（原来会弃一张不存在的牌，牌数多一张）", () => {
        const s = started(2, "m76-shark", { marine: true });
        const me = s.turn!;
        s.acted = true;
        s.players[me].reputation = 9; // 展示区 6 格都在声望范围里
        const animals = s.board.display.flatMap((c, i) => (c !== null && /^[45]\d\d$/.test(c) ? [i] : []));
        const [a, b] = animals.length >= 2 ? animals : [0, 1];
        const d = { id: "dx", seat: me, card: "544", keyword: "SHARK_ATTACK", value: 1, kind: "marine", options: [`slot:${a}`, `slot:${b}`], remaining: 1, acc: 0 } as unknown as Decision;
        s.pending = [d];
        // 先被拿走（比如先答了别的决定、从展示区拿了这一格）
        const taken = s.board.display[a]!;
        s.board.display[a] = null;
        s.players[me].hand.push(taken);
        expect(validateMove(s, me, { t: "decide", id: "dx", choice: { kind: "marine", option: `slot:${a}` } })).toBe("wrong-choice");
        const moves = getLegalMoves(s, me).filter((m) => m.t === "decide" && m.id === "dx");
        expect(moves.map((m) => (m.t === "decide" && m.choice.kind === "marine" ? m.choice.option : "?"))).not.toContain(`slot:${a}`);
        go(s, me, { t: "decide", id: "dx", choice: { kind: "marine", option: `slot:${b}` } });
    });

    it("一个都不剩了：只能到此为止", () => {
        const s = started(2, "m76-trade", { marine: true });
        const me = s.turn!;
        s.acted = true;
        s.players[me].xTokens = 0;
        s.players[me].money = 0;
        s.pending = [{ id: "dt", seat: me, card: "544", keyword: "TRADE", value: 1, kind: "marine", options: ["x2money"] } as unknown as Decision];
        const moves = getLegalMoves(s, me).filter((m) => m.t === "decide" && m.id === "dt");
        expect(moves).toEqual([{ t: "decide", id: "dt", choice: { kind: "marine", option: null } }]);
        go(s, me, moves[0]);
    });

    it("标示排着时展示区补了新动物（原格子不在旧 options 里）：现在是未标示动物的格子也能标，已标示/空位/赞助商仍不能标", () => {
        const s = started(2, "m76-mark-refill", { marine: true });
        const me = s.turn!;
        s.acted = true;
        // slot 0 放动物 401（在旧 options 里），slot 1 放动物 402（不在旧 options 里，模拟补牌/挪位后新出现）
        // slot 2 放已标示动物 403，slot 3 放赞助商 201，slot 4 为空，slot 5 放动物 404
        toDisplay(s, 0, "401");
        toDisplay(s, 1, "402");
        toDisplay(s, 2, "403");
        toDisplay(s, 3, "201");
        if (s.board.display[4] !== null) s.board.discard.push(s.board.display[4]!);
        s.board.display[4] = null;
        toDisplay(s, 5, "404");
        s.board.marks = [{ card: "403", seat: ((me + 1) % 2) as Seat }];
        s.pending = [{ id: "dm", seat: me, card: "529", keyword: "MARK", value: 1, kind: "marine", options: ["slot:0"] } as unknown as Decision];

        const opts = getLegalMoves(s, me)
            .filter((m) => m.t === "decide" && m.id === "dm")
            .map((m) => (m.t === "decide" && m.choice.kind === "marine" ? m.choice.option : "?"));
        expect(opts).toEqual(expect.arrayContaining(["slot:0", "slot:1", "slot:5", null]));
        expect(opts).not.toContain("slot:2");
        expect(opts).not.toContain("slot:3");
        expect(opts).not.toContain("slot:4");
        const r = go(s, me, { t: "decide", id: "dm", choice: { kind: "marine", option: "slot:1" } });
        expect(r.state.board.marks).toEqual([
            { card: "403", seat: ((me + 1) % 2) as Seat },
            { card: "402", seat: me },
        ]);
    });
});

/**
 * 随机电脑打完整局，开着海洋世界、变体行动卡，地图随机发（M7-6）。
 * 平时每种人数打 1 局两个都开的；ARK_LONG_TESTS=1 时三种组合各打 2 局。大批的用 npm run sim -- --combos --maps random
 */
describe("随机电脑打完整局：海洋世界、变体行动卡", () => {
    const combos: [string, Omit<SetupOptions, "playerCount">][] = [
        ["海洋+变体", { marine: true, variantCards: true, randomMaps: true }],
        ...(LONG_TESTS
            ? ([
                  ["海洋", { marine: true, randomMaps: true }],
                  ["变体", { variantCards: true, randomMaps: true }],
              ] as [string, Omit<SetupOptions, "playerCount">][])
            : []),
    ];
    it.each([2, 3, 4] as PlayerCount[])("%i 人局：每局都打到出成绩，每步都过不变量、别人的牌漏不出去", (n) => {
        for (const [tag, opts] of combos) {
            for (let game = 0; game < (LONG_TESTS ? 2 : 1); game++) {
                const random = seeded(7600 + 10 * n + game);
                let s = createGame({ playerCount: n, ...opts }, `m76-${tag}-${n}-${game}`);
                for (let step = 0; s.phase !== "ended"; step++) {
                    if (step > 6000) throw new Error(`${tag} 第 ${game} 局走了 6000 步还没打完`);
                    const seat = seatsToAct(s)[0];
                    const moves = getLegalMoves(s, seat);
                    if (moves.length === 0) throw new Error(`${tag} 第 ${game} 局第 ${step} 步：座位 ${seat} 没路可走（${s.phase}）`);
                    s = applyMove(s, seat, pickRandomMove(moves, random)).state;
                    const problems = checkInvariants(s);
                    if (problems.length > 0) throw new Error(`${tag} 第 ${game} 局第 ${step} 步：${problems.join("；")}`);
                    if (step % 50 === 0) {
                        const v = toPlayerView(s, ((seat + 1) % n) as Seat);
                        expect(v.board.deck.every((c) => c === HIDDEN)).toBe(true);
                        expect(v.players[seat].hand.every((c) => c === HIDDEN)).toBe(true);
                    }
                }
                expect(s.result!.players).toHaveLength(n);
            }
        }
    }, 120_000);
});

describe("海洋科考队派走人物赞助商（M7-6，4 人局随机局第 1228 步）", () => {
    it("派走综合研究员（219）：原来盖在水上的建筑留着，不变量照样过；以后不能再往水上盖", () => {
        const s = started(2, "m76-219", { marine: true });
        const me = s.turn!;
        const p = s.players[me];
        s.acted = true;
        p.sponsors.push("219");
        takeOut(s, "219");
        const water = [...mapHexes(p)].find(([, h]) => h.terrain === "water" && h.feature === undefined)![0];
        p.buildings.push({ type: "enclosure1", hexes: [water], occupied: false });
        expect(checkInvariants(s)).toEqual([]);
        s.pending = [{ id: "de", seat: me, card: "270", keyword: "EXPEDITION", value: 1, kind: "marine", options: ["send:219", "scuba"] } as unknown as Decision];
        const r = go(s, me, { t: "decide", id: "de", choice: { kind: "marine", option: "send:219" } });
        const q = r.state.players[me];
        expect(q.sponsors).not.toContain("219");
        expect(q.sentAway).toEqual(["219"]);
        expect(q.buildings.some((b) => b.hexes.includes(water))).toBe(true);
        expect(validatePlacement(q, "kiosk", [water], true)).toBe("not-land");
    });

    it("派走澳洲专家（212）：压在下面的牌一起进弃牌堆，牌数对得上", () => {
        const s = started(2, "m76-212", { marine: true });
        const me = s.turn!;
        const p = s.players[me];
        s.acted = true;
        p.sponsors.push("212");
        takeOut(s, "212");
        const tucked = p.hand.splice(0, 2);
        p.sponsorUnder = { "212": tucked };
        expect(checkInvariants(s)).toEqual([]);
        s.pending = [{ id: "de", seat: me, card: "270", keyword: "EXPEDITION", value: 1, kind: "marine", options: ["send:212", "scuba"] } as unknown as Decision];
        const r = go(s, me, { t: "decide", id: "de", choice: { kind: "marine", option: "send:212" } });
        expect(r.state.players[me].sponsorUnder?.["212"]).toBeUndefined();
        expect(r.state.board.discard.slice(-3).sort()).toEqual(["212", ...tucked].sort());
    });
});

// M2-3：桌面上做行动——能点的动物、赞助商、精选的格子和引擎的合法走法一致；接着做的决定自动进对应的模式。
import { applyMove, createGame, getLegalMoves, isKeepDecision, pickRandomMove, reputationRange, seatsToAct, validateMove, type GameState, type AnimalPlay, type Move, type Seat } from "@ark/engine";
import { beforeEach, describe, expect, it } from "vitest";

import {
    animalMove,
    animalOptions,
    canReputation,
    cardsMove,
    clearAct,
    modeForDecision,
    setAct,
    setPreX,
    snapSlots,
    sponsorChoices,
    startAction,
    toggleDiscard,
    useAct,
    type ActMode,
} from "../src/local/table/actMode";

function started(players: 2 | 3 | 4, seed: string): GameState {
    let s = createGame({ playerCount: players }, seed);
    while (s.phase === "setup") {
        const d = s.pending.filter(isKeepDecision)[0];
        s = applyMove(s, d.seat, { t: "keepCards", keep: d.options.slice(0, 4) }).state;
    }
    return s;
}

/** 带种子的随机数，测试每次一样 */
function rng(seed: number) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** 随机走，每到"轮到的人还没做主行动、也没有待决定"的时候交给 check */
function walk(seed: number, steps: number, check: (s: GameState, seat: Seat) => void) {
    let s = started(2, `act-${seed}`);
    const random = rng(seed);
    let checked = 0;
    for (let i = 0; i < steps && s.phase !== "ended"; i++) {
        const seat = seatsToAct(s)[0];
        if (s.phase === "actions" && seat === s.turn && !s.acted && s.pending.length === 0) {
            // 给点钱，多一些能打的牌
            check(s, seat);
            checked++;
        }
        s = applyMove(s, seat, pickRandomMove(getLegalMoves(s, seat), random)).state;
    }
    return checked;
}

const key = (card: string, from: "hand" | number, at?: string) => `${card}@${from}${at ? `>${at}` : ""}`;

beforeEach(clearAct);

describe("能点的和引擎一致", () => {
    it("打动物：每只能打的、每个能住的饲养区 = 引擎列的合法走法（不花 X；能加声望时引擎都加，这里也加）", () => {
        let nonEmpty = 0;
        const n = walk(11, 600, (s, seat) => {
            const m0: Extract<ActMode, { kind: "animals" }> = { kind: "animals", seat, x: 0, reputation: false, pick: null };
            const m = { ...m0, reputation: canReputation(s, m0) };
            const mine = new Set(animalOptions(s, m).map((o) => key(o.card, o.from, o.at)));
            const legal = new Set(
                getLegalMoves(s, seat)
                    .filter((mv): mv is Extract<Move, { t: "animals" }> & { play: AnimalPlay } => mv.t === "animals" && mv.play !== undefined)
                    .map((mv) => key(mv.play.card, mv.play.from, mv.play.at)),
            );
            expect(mine).toEqual(legal);
            if (mine.size > 0) nonEmpty++;
            for (const o of animalOptions(s, m)) expect(validateMove(s, seat, animalMove(m, o))).toBeNull();
        });
        expect(n).toBeGreaterThan(20);
        expect(nonEmpty).toBeGreaterThan(0);
    });

    it("赞助商：能点的牌 = 引擎列的合法走法里出现的牌（每张一条）", () => {
        walk(12, 600, (s, seat) => {
            const m: ActMode = { kind: "sponsors", seat, x: 0 };
            const mine = new Set(sponsorChoices(s, m).map((c) => key(c.card, c.from)));
            const legal = new Set(
                getLegalMoves(s, seat)
                    .filter((mv): mv is Extract<Move, { t: "sponsors" }> => mv.t === "sponsors" && mv.play !== undefined)
                    .map((mv) => key(mv.play!.card, mv.play!.from)),
            );
            expect(mine).toEqual(legal);
        });
    });

    it("精选：能点的格子 = 引擎列的精选走法", () => {
        walk(13, 400, (s, seat) => {
            const m: ActMode = { kind: "cards", seat, x: 0, deck: 0, slots: [], snap: true };
            const legal = getLegalMoves(s, seat).flatMap((mv) => (mv.t === "cards" && mv.snap !== undefined ? [mv.snap] : []));
            expect(snapSlots(s, m)).toEqual(legal);
        });
    });
});

describe("指令的样子", () => {
    it("卡牌：I 面直接抽；II 面带一批；接着抽的决定", () => {
        const m: Extract<ActMode, { kind: "cards" }> = { kind: "cards", seat: 0, x: 1, deck: 2, slots: [0], snap: false };
        expect(cardsMove(m)).toEqual({ t: "cards", x: 1 });
        expect(cardsMove(m, { batch: true })).toEqual({ t: "cards", x: 1, draw: { deck: 2, slots: [0] } });
        expect(cardsMove(m, { snap: 3 })).toEqual({ t: "cards", x: 1, snap: 3 });
        expect(cardsMove({ kind: "drawCards", seat: 0, decision: "d7", remaining: 3, deck: 1, slots: [2] })).toEqual({
            t: "decide",
            id: "d7",
            choice: { kind: "drawCards", deck: 1, slots: [2] },
        });
    });

    it("展示区点一张就拿一张（12-17 21:31）：声望范围内的每一张都能单拿；还能拿的排'接着抽'，接着点", () => {
        let s = started(2, "act-take");
        const seat = s.turn!;
        const p = s.players[seat];
        p.actionSlots.find((c) => c.type === "cards")!.upgraded = true;
        // 卡牌放到 5 号位（强度 5：II 面能拿 4 张），声望 6（范围 3 格）
        const cards = p.actionSlots.findIndex((c) => c.type === "cards");
        p.actionSlots.push(...p.actionSlots.splice(cards, 1));
        p.reputation = 6;
        const m: Extract<ActMode, { kind: "cards" }> = { kind: "cards", seat, x: 0, deck: 0, slots: [], snap: false };
        const range = reputationRange(s, seat);
        expect(range).toBe(3);
        const one = (mode: Extract<ActMode, { kind: "cards" | "drawCards" }>, i: number) => cardsMove({ ...mode, deck: 0, slots: [i] }, { batch: true });
        for (let i = 0; i < range; i++) expect(validateMove(s, seat, one(m, i))).toBeNull();
        expect(validateMove(s, seat, one(m, range))).not.toBeNull();
        // 拿第 2 格；还能拿 3 张：接着抽，第 1 格还能点，拿走的第 2 格不行
        s = applyMove(s, seat, one(m, 1)).state;
        const next = modeForDecision(s, seat) as Extract<ActMode, { kind: "drawCards" }>;
        expect(next).toMatchObject({ kind: "drawCards", remaining: 3 });
        expect(validateMove(s, seat, one(next, 0))).toBeNull();
        expect(validateMove(s, seat, one(next, 1))).not.toBeNull();
    });

    it("弃牌：最多选 count 张，再点取消", () => {
        setAct({ kind: "discard", seat: 0, decision: "d2", count: 2, cards: [] });
        toggleDiscard("a");
        toggleDiscard("b");
        toggleDiscard("c"); // 已经够了，点不进去
        expect((useAct.getState().mode as { cards: string[] }).cards).toEqual(["a", "b"]);
        toggleDiscard("a");
        expect((useAct.getState().mode as { cards: string[] }).cards).toEqual(["b"]);
    });

    it("顶上先调好的 X 标记带进行动，然后归零（M2-6）", () => {
        setPreX(2);
        startAction(0, "sponsors");
        expect(useAct.getState().mode).toMatchObject({ kind: "sponsors", x: 2 });
        expect(useAct.getState().preX).toBe(0);
    });

    it("点行动卡开始：动物、卡牌、赞助商各进自己的模式，X 从 0 开始", () => {
        startAction(1, "animals");
        expect(useAct.getState().mode).toMatchObject({ kind: "animals", seat: 1, x: 0, pick: null });
        startAction(1, "cards");
        expect(useAct.getState().mode).toMatchObject({ kind: "cards", snap: false, deck: 0, slots: [] });
        startAction(1, "sponsors");
        expect(useAct.getState().mode).toMatchObject({ kind: "sponsors", x: 0 });
    });
});

describe("接着做的决定", () => {
    it("卡牌 II 先不抽 → 排出'接着抽' → 进 drawCards 模式；抽完 → 弃牌模式", () => {
        let s = started(2, "act-draw");
        const seat = s.turn!;
        const slot = s.players[seat].actionSlots.find((c) => c.type === "cards")!;
        slot.upgraded = true;
        s = applyMove(s, seat, { t: "cards", x: 0 }).state;
        const m = modeForDecision(s, seat);
        expect(m?.kind).toBe("drawCards");
        const d = m as Extract<ActMode, { kind: "drawCards" }>;
        s = applyMove(s, seat, cardsMove({ ...d, deck: d.remaining })).state;
        const next = modeForDecision(s, seat);
        // 强度 1 的卡牌 II 抽 1 弃 0：抽完就没有决定了；有要弃的就是弃牌模式
        if (s.pending.some((x) => x.kind === "discardCards")) expect(next?.kind).toBe("discard");
        else expect(next).toBeNull();
    });

    it("卡牌 I 抽完要弃：进弃牌模式，选够了能提交", () => {
        let s = started(2, "act-discard");
        const seat = s.turn!;
        // 卡牌卡挪到够强的位置：多给 X 标记
        s.players[seat].xTokens = 4;
        s = applyMove(s, seat, { t: "cards", x: 4 }).state;
        const m = modeForDecision(s, seat);
        if (m === null) return; // 这个强度不用弃
        expect(m.kind).toBe("discard");
        const d = m as Extract<ActMode, { kind: "discard" }>;
        const cards = s.players[seat].hand.slice(0, d.count);
        expect(validateMove(s, seat, { t: "decide", id: d.decision, choice: { kind: "discardCards", cards } })).toBeNull();
    });
});

// M1-7：三条轨道（收入表、目标数、奖励格）、奖励板块、休息的六步。
import { describe, expect, it } from "vitest";
import {
    SPONSOR_EFFECTS,
    appealIncome,
    applyMove,
    BONUS_TILES,
    checkInvariants,
    createGame,
    eventsForViewer,
    gainConservation,
    gainReputation,
    getLegalMoves,
    HIDDEN,
    kioskIncome,
    pickRandomMove,
    seatsToAct,
    targetNumber,
    validateMove,
    victoryPoints,
    type BonusTile,
    type GameEvent,
    type GameState,
    type Move,
    type PlayerCount,
} from "../src/ark/index.js";
import { addAnimal, give, putCard, seeded, settle, settleIncome, started, walkSeeds } from "./helpers.js";

const me = (s: GameState) => s.players[s.turn!];
const pendingOf = (s: GameState, kind: string) => s.pending.filter((d) => d.kind === kind);
const decide = (s: GameState, seat: number, id: string, choice: object) =>
    applyMove(s, seat, { t: "decide", id, choice } as unknown as Move);

describe("吸引力 → 收入（版图图）", () => {
    it.each([
        [0, 5],
        [4, 9],
        [5, 10],
        [7, 11], // 规则书第 18 页的例子
        [16, 15],
        [17, 16],
        [31, 20],
        [32, 21],
        [55, 26],
        [56, 27],
        [95, 34],
        [96, 35],
        [113, 37],
    ])("吸引力 %i 收入 %i 元", (appeal, money) => {
        expect(appealIncome(appeal)).toBe(money);
    });

    it("一格一格往上，收入不降、每次最多 +1", () => {
        for (let a = 1; a <= 113; a++) {
            const d = appealIncome(a) - appealIncome(a - 1);
            expect(d === 0 || d === 1, `${a}`).toBe(true);
        }
    });
});

describe("保护点 → 目标数、胜利分（规则书第 19 页）", () => {
    it("目标数：0 → 114，1 → 112，10 → 94，11 → 91；规则书的例子 16 → 76、18 → 70", () => {
        expect(targetNumber(0)).toBe(114);
        expect(targetNumber(1)).toBe(112);
        expect(targetNumber(10)).toBe(94);
        expect(targetNumber(11)).toBe(91);
        expect(targetNumber(16)).toBe(76);
        expect(targetNumber(18)).toBe(70);
    });

    it("规则书的例子：蓝 72 吸引力、16 保护点 → −4；红 79、18 → +9", () => {
        expect(victoryPoints(72, 16)).toBe(-4);
        expect(victoryPoints(79, 18)).toBe(9);
    });
});

describe("声望轨的奖励格（规则书第 9 页）", () => {
    it("走到 5：升级一张行动卡；走到 8：唤醒一个工人；每格只拿一次", () => {
        const s = started(2, "tracks");
        const seat = s.turn!;
        me(s).reputation = 4;
        gainReputation(s, seat, 1, "测试", []);
        expect(pendingOf(s, "upgradeAction")).toHaveLength(1);
        me(s).reputation = 7;
        gainReputation(s, seat, 1, "测试", []);
        expect(me(s).workers.active).toBe(2);
        // 掉下去再上来不再拿
        me(s).reputation = 4;
        gainReputation(s, seat, 4, "测试", []);
        expect(pendingOf(s, "upgradeAction")).toHaveLength(1);
        expect(me(s).workers.active).toBe(2);
    });

    it("走到 10：抽 1 张（牌库或声望范围内）", () => {
        const s = started(2, "tracks");
        const seat = s.turn!;
        putCard(s, seat, "cards", 0, true); // 卡牌升到 II 面才能过 9
        me(s).reputation = 9;
        gainReputation(s, seat, 1, "测试", []);
        expect(pendingOf(s, "drawCards")).toMatchObject([{ remaining: 1, range: 5, thenDiscard: 0 }]);
    });

    it("卡牌 II 从 10 一口气走到 15：11、14 各 +1 保护点，12、15 各 +1 X 标记，13 抽 1 张（牌库或声望范围内）", () => {
        const s = started(2, "tracks");
        const seat = s.turn!;
        putCard(s, seat, "cards", 0, true);
        me(s).reputation = 10;
        gainReputation(s, seat, 5, "测试", []);
        expect(me(s).conservation).toBe(2);
        expect(me(s).xTokens).toBe(2);
        expect(pendingOf(s, "drawCards")).toMatchObject([{ remaining: 1, range: 6, thenDiscard: 0 }]);
        expect(pendingOf(s, "conservation2")).toHaveLength(1); // 保护点到了 2
    });
});

describe("保护点轨的奖励格（版图图、规则书第 18 页）", () => {
    it("走到 2：升级一张行动卡，或者唤醒一个工人", () => {
        const s = started(2, "tracks");
        const seat = s.turn!;
        gainConservation(s, seat, 2, "测试", []);
        const d = pendingOf(s, "conservation2")[0];
        const up = decide(s, seat, d.id, { kind: "conservation2", upgrade: "build" });
        expect(up.state.players[seat].actionSlots.find((c) => c.type === "build")!.upgraded).toBe(true);
        const w = decide(s, seat, d.id, { kind: "conservation2" });
        expect(w.state.players[seat].workers.active).toBe(2);
    });

    it("走到 5：拿 5 元，或者旁边的一块奖励板块（拿走的移出游戏）", () => {
        const s = started(2, "tracks");
        const seat = s.turn!;
        s.players[seat].conservationBonuses = [2];
        s.board.bonusTiles[5] = ["money10", "xToken3"];
        gainConservation(s, seat, 5, "测试", []);
        const d = pendingOf(s, "conservationTile")[0];
        expect(d).toMatchObject({ space: 5 });
        const money = me(s).money;
        const r = decide(s, seat, d.id, { kind: "conservationTile", tile: null });
        expect(r.state.players[seat].money).toBe(money + 5);
        expect(r.state.board.bonusTiles[5]).toHaveLength(2); // 拿钱的话板块不动
        const r2 = decide(s, seat, d.id, { kind: "conservationTile", tile: 0 });
        expect(r2.state.players[seat].money).toBe(money + 10);
        expect(r2.state.board.bonusTiles[5]).toEqual(["xToken3"]);
        expect(r2.events).toContainEqual({ type: "bonusTile", seat, tile: "money10", space: 5 });
    });

    it("一口气走过 2、5、8：三个奖励都排上", () => {
        const s = started(2, "tracks");
        const seat = s.turn!;
        gainConservation(s, seat, 9, "测试", []);
        expect(s.pending.map((d) => d.kind)).toEqual(["conservation2", "conservationTile", "conservationTile"]);
        expect(s.pending.map((d) => (d as { space?: number }).space)).toEqual([undefined, 5, 8]);
    });

    it("第一次有人到 10：所有人弃一张终局计分卡（背面朝上放到那叠底下，只有自己知道弃了哪张）；第二个人到 10 不再弃", () => {
        const s = started(3, "tracks");
        const seat = s.turn!;
        me(s).conservationBonuses = [2, 5, 8];
        const events: GameEvent[] = [];
        gainConservation(s, seat, 10, "测试", events);
        expect(events).toContainEqual({ type: "conservation10", seat });
        const ds = pendingOf(s, "discardFinalScoring");
        expect(ds.map((d) => d.seat).sort()).toEqual([0, 1, 2]);
        expect(checkInvariants(s)).toEqual([]); // 别人的"弃终局计分卡"可以挂着
        // 自己没弃之前不能做主行动（有待决定）；12-17 22:13 起弃牌不挡别的：工具箱、别的决定都能先做
        expect(validateMove(s, seat, { t: "xToken", card: "cards" })).toBe("decision-pending");
        expect(validateMove(s, seat, { t: "manual", op: { op: "money", delta: 1 } })).toBeNull();
        const other = (seat + 1) % 3;
        const card = s.players[other].finalScoring[1];
        const d = ds.find((x) => x.seat === other)!;
        const r = decide(s, other, d.id, { kind: "discardFinalScoring", card });
        expect(r.state.players[other].finalScoring).toHaveLength(1);
        expect(r.state.board.finalScoringDeck.at(-1)).toBe(card);
        expect(eventsForViewer(r.events, seat)).toContainEqual({ type: "finalScoringDiscarded", seat: other, card: HIDDEN, privateTo: other });
        // 第二个人到 10
        const t = r.state;
        t.players[other].conservationBonuses = [2, 5, 8];
        gainConservation(t, other, 10, "测试", []);
        expect(pendingOf(t, "discardFinalScoring")).toHaveLength(2); // 还是原来剩下的两个
    });

    it("大家弃完才能继续：能走的只有还没弃的人，能走的只有弃牌；都弃完了轮到的人接着走", () => {
        let s = started(3, "tracks");
        const seat = s.turn!;
        me(s).conservationBonuses = [2, 5, 8];
        gainConservation(s, seat, 10, "测试", []);
        expect([...seatsToAct(s)].sort()).toEqual([0, 1, 2]);
        for (const who of [0, 1, 2]) {
            expect(getLegalMoves(s, who).every((m) => m.t === "decide" && m.choice.kind === "discardFinalScoring")).toBe(true);
        }
        for (const who of [(seat + 1) % 3, (seat + 2) % 3, seat]) {
            const d = s.pending.find((x) => x.seat === who && x.kind === "discardFinalScoring")!;
            s = decide(s, who, d.id, { kind: "discardFinalScoring", card: s.players[who].finalScoring[0] }).state;
            if (who !== seat) expect(validateMove(s, seat, { t: "xToken", card: "cards" })).toBe("decision-pending");
        }
        expect(seatsToAct(s)).toEqual([seat]);
        expect(validateMove(s, seat, { t: "xToken", card: "cards" })).toBeNull();
    });
});

describe("奖励板块（基础版 9 块）", () => {
    function withTile(tile: BonusTile) {
        const s = started(2, "tiles");
        const seat = s.turn!;
        s.players[seat].conservationBonuses = [2];
        s.board.bonusTiles[5] = [tile];
        gainConservation(s, seat, 5, "测试", []);
        const d = pendingOf(s, "conservationTile")[0];
        return { s: decide(s, seat, d.id, { kind: "conservationTile", tile: 0 }).state, seat };
    }

    it("9 块", () => {
        expect(BONUS_TILES).toHaveLength(9);
        const s = createGame({ playerCount: 2 }, "x");
        expect([...s.board.bonusTiles[5], ...s.board.bonusTiles[8]]).toHaveLength(4);
    });

    it("声望 +2、3 个 X 标记、10 元：马上拿", () => {
        expect(withTile("reputation2").s.players[0].reputation + withTile("reputation2").s.players[1].reputation).toBe(1 + 3);
        const x = withTile("xToken3");
        expect(x.s.players[x.seat].xTokens).toBe(3);
    });

    it("免费 3 格饲养区、拿 3 张（牌库或声望范围内，抽完不弃）、倍数标记、大学、伙伴动物园、付钱打赞助商：排成决定", () => {
        const e = withTile("enclosure3");
        expect(e.s.pending).toMatchObject([{ kind: "freeEnclosure", size: 3 }]);
        const opt = getLegalMoves(e.s, e.seat).find((m) => m.t === "decide")!;
        const built = applyMove(e.s, e.seat, opt).state;
        expect(built.players[e.seat].buildings.at(-1)!.type).toBe("enclosure3");

        const d3 = withTile("draw3");
        expect(d3.s.pending).toMatchObject([{ kind: "drawCards", remaining: 3, thenDiscard: 0 }]);

        const m = withTile("multiplier");
        const mm = decide(m.s, m.seat, m.s.pending[0].id, { kind: "placeMultiplier", card: "animals" });
        expect(mm.state.players[m.seat].actionSlots.find((c) => c.type === "animals")!.multipliers).toBe(1);

        const u = withTile("university");
        const uu = decide(u.s, u.seat, u.s.pending[0].id, { kind: "takeUniversity", university: "science2" });
        expect(uu.state.players[u.seat].universities).toEqual(["science2"]);

        const z = withTile("partnerZoo");
        const zz = decide(z.s, z.seat, z.s.pending[0].id, { kind: "takePartnerZoo", continent: "asia" });
        expect(zz.state.players[z.seat].partnerZoos).toEqual(["asia"]);
        expect(zz.state.board.partnerZoos).not.toContain("asia");
    });

    it("付钱打赞助商：从手牌打，付和等级一样多的钱，条件照查", () => {
        const { s, seat } = withTile("sponsorMoney");
        give(s, seat, "230"); // 4 级，没有条件
        give(s, seat, "201"); // 要赞助商 II
        const id = s.pending[0].id;
        expect(validateMove(s, seat, { t: "decide", id, choice: { kind: "sponsorForMoney", play: { card: "201", from: "hand" } } })).toBe("condition-not-met");
        const money = s.players[seat].money;
        const r = decide(s, seat, id, { kind: "sponsorForMoney", play: { card: "230", from: "hand" } });
        expect(r.state.players[seat].sponsors).toEqual(["230"]);
        expect(r.state.players[seat].money).toBe(money - 4);
    });
});

describe("休息（规则书第 18 页）", () => {
    /** 每人手牌留 3 张（多的进弃牌堆，牌数不变），免得休息先停在"弃到上限" */
    function trimHands(s: GameState) {
        for (const q of s.players) s.board.discard.push(...q.hand.splice(3));
    }

    /** 2 人局，叫休息的是先手，主行动做过了 */
    function breakReady(): GameState {
        const s = started(2, "break");
        s.board.breakRemaining = 0;
        s.board.breakCalledBy = s.turn;
        s.acted = true;
        return s;
    }

    it("① 手牌弃到上限：3 张；有那所大学 5 张；大家同时弃，都弃完才往下走", () => {
        const s = breakReady();
        const [a, b] = [s.turn!, (s.turn! + 1) % 2];
        for (let i = 0; i < 3; i++) s.players[a].hand.push(s.board.deck.shift()!); // 7 张
        for (let i = 0; i < 2; i++) s.players[b].hand.push(s.board.deck.shift()!); // 6 张
        s.players[b].universities = ["handLimit"];
        s.board.universities = ["science2", "science1reputation2"];
        const r = applyMove(s, a, { t: "endTurn" });
        expect(r.state.phase).toBe("break");
        expect(r.state.board.breakStage).toBe("discard");
        expect(r.state.pending).toMatchObject([
            { seat: a, kind: "discardCards", count: 4 },
            { seat: b, kind: "discardCards", count: 1 },
        ]);
        // 后手先弃也行
        const d = r.state.pending[1];
        const r2 = decide(r.state, b, d.id, { kind: "discardCards", cards: r.state.players[b].hand.slice(0, 1) });
        expect(r2.state.board.breakStage).toBe("discard");
        const d2 = r2.state.pending[0];
        const r3 = decide(r2.state, a, d2.id, { kind: "discardCards", cards: r2.state.players[a].hand.slice(0, 4) });
        expect(r3.state.phase).toBe("actions");
        expect(r3.state.turn).toBe(b);
        expect(checkInvariants(r3.state)).toEqual([]);
    });

    it("⑤ 收入：吸引力对着的钱 + 贩售亭（挨着的休憩亭、有动物的饲养区、特殊饲养区、独特建筑各 1 元）", () => {
        const s = breakReady();
        const seat = s.turn!;
        const p = me(s);
        trimHands(s);
        p.appeal = 7;
        // 开局的贩售亭在 0,3，挨着开局的 3 格饲养区（0,4），空的不算
        expect(kioskIncome(p)).toBe(0);
        p.buildings.find((b) => b.hexes.includes("0,4"))!.occupied = true;
        addAnimal(s, seat, "405", 0, "pettingZoo"); // 只为保持"有动物"的饲养区数对得上
        p.animals.at(-1)!.housing = "standard";
        p.buildings.push({ type: "pavilion", hexes: ["0,2"] });
        p.buildings.push({ type: "pettingZoo", hexes: ["1,2", "2,1", "3,1"] }); // 1,2 挨着 0,3
        p.buildings.push({ type: "unique255", hexes: ["1,3", "2,3"] }); // 1,3 挨着 0,3
        expect(kioskIncome(p)).toBe(4);
        expect(checkInvariants(s)).toEqual([]);
        const money = p.money;
        const r = applyMove(s, seat, { t: "endTurn" });
        expect(r.events).toContainEqual({ type: "income", seat, appeal: 11, kiosks: 4 });
        expect(r.state.players[seat].money).toBe(money + 15);
    });

    it("⑤ 地图左边拿走标记的紫色格再拿一次：5 元、+1 保护点马上拿；免费 2 格饲养区排成决定；黄色的不再拿", () => {
        const s = breakReady();
        const seat = s.turn!;
        trimHands(s);
        me(s).leftTaken = [1, 2, 3, 5];
        me(s).conservationBonuses = [2];
        const money = me(s).money;
        const r = { state: settleIncome(applyMove(s, seat, { t: "endTurn" }).state) };
        const p = r.state.players[seat];
        expect(p.money).toBe(money + 5 + 5); // 吸引力 0 → 5 元；左边 5 元
        expect(p.conservation).toBe(1);
        expect(r.state.pending).toMatchObject([{ seat, kind: "freeEnclosure", size: 2 }]);
        expect(r.state.phase).toBe("break");
        const done = settle(r.state);
        expect(done.phase).toBe("actions");
    });

    it("⑤ 从展示区任意拿 1 张：从叫休息的人起顺时针一个个来，每拿完一个补展示区（官方 FAQ）", () => {
        const s = breakReady();
        const [a, b] = [s.turn!, (s.turn! + 1) % 2];
        trimHands(s);
        for (const q of s.players) q.leftTaken = [0];
        let r = { state: settleIncome(applyMove(s, a, { t: "endTurn" }).state) };
        expect(r.state.pending).toMatchObject([{ seat: a, kind: "takeFromDisplay", range: 6 }]);
        const firstTop = r.state.board.deck[0];
        r = decide(r.state, a, r.state.pending[0].id, { kind: "takeFromDisplay", slot: 0 });
        // 补满了再轮到下一个：第 6 格是牌库顶那张
        expect(r.state.board.display[5]).toBe(firstTop);
        expect(r.state.pending).toMatchObject([{ seat: b, kind: "takeFromDisplay" }]);
        r = decide(r.state, b, r.state.pending[0].id, { kind: "takeFromDisplay", slot: 5 });
        expect(r.state.players[b].hand).toContain(firstTop);
        expect(r.state.phase).toBe("actions");
        expect(r.state.board.display.every((c) => c !== null)).toBe(true);
    });

    it("⑤ 带收入、还没自动的赞助商：手动结算（休息里也能用工具箱），结算完才往下走；② 倍数标记拿掉", () => {
        const s = breakReady();
        const seat = s.turn!;
        trimHands(s);
        // 收入都自动了（M7-3-2 起一张手动的都没有了）：先把吉祥物雕像的自动效果拿掉，当它还要手动
        const saved = SPONSOR_EFFECTS["274"];
        delete SPONSOR_EFFECTS["274"];
        me(s).sponsors.push("274");
        expect(s.board.deck).not.toContain("274"); // 没开海洋世界，牌库里本来就没有
        me(s).actionSlots[2].multipliers = 1;
        let r: ReturnType<typeof applyMove>;
        try {
            r = applyMove(s, seat, { t: "endTurn" });
        } finally {
            SPONSOR_EFFECTS["274"] = saved;
        }
        expect(r.state.pending).toMatchObject([{ seat, kind: "manual", card: "274" }]);
        expect(r.state.players[seat].actionSlots.every((c) => c.multipliers === undefined)).toBe(true);
        const r2 = applyMove(r.state, seat, { t: "manual", op: { op: "money", delta: 3 } });
        expect(r2.state.phase).toBe("break");
        const r3 = decide(r2.state, seat, r2.state.pending[0].id, { kind: "manualDone" });
        expect(r3.state.phase).toBe("actions");
    });

    it("休息里不能做主行动、不能结束回合", () => {
        const s = breakReady();
        const seat = s.turn!;
        const r = applyMove(s, seat, { t: "endTurn" });
        expect(r.state.phase).toBe("break");
        expect(validateMove(r.state, seat, { t: "xToken", card: "cards" })).toBe("wrong-phase");
        expect(validateMove(r.state, seat, { t: "endTurn" })).toBe("wrong-phase");
    });
});

describe("随机走（有了收入和轨道奖励）", () => {
    it.each([2, 3, 4] as PlayerCount[])("%i 人局：随机电脑走 1000 步，每步都过不变量；休息走完、打出过动物", (n) => {
        let breaks = 0;
        let animals = 0;
        for (const seed of walkSeeds([1, 2])) {
            const random = seeded(seed * 97 + n);
            let s = createGame({ playerCount: n }, `tracks-walk-${n}-${seed}`);
            for (let step = 0; step < 1000; step++) {
                if (s.phase === "ended") break; // 打完了（M1-8 起随机对局会打到终局）
                const seat = seatsToAct(s)[0];
                const before = JSON.stringify(s);
                const moves = getLegalMoves(s, seat);
                if (moves.length === 0) throw new Error(`第 ${step} 步：座位 ${seat} 没路可走（${s.phase}）`);
                // 列走法、查走法都不能改到局面（M1-7 抓到过一次：试造建筑时把"有人到了保护点 10"写进了真的版图）
                for (const m of moves.slice(0, 30)) validateMove(s, seat, m);
                if (JSON.stringify(s) !== before) throw new Error(`第 ${step} 步：列走法、查走法改到了局面`);
                const r = applyMove(s, seat, pickRandomMove(moves, random));
                breaks += r.events.filter((e) => e.type === "breakStage" && e.stage === "done").length;
                animals += r.events.filter((e) => e.type === "animalPlayed").length;
                s = r.state;
                const problems = checkInvariants(s);
                if (problems.length > 0) throw new Error(`第 ${step} 步：${problems.join("；")}`);
            }
        }
        expect(breaks).toBeGreaterThan(4);
        expect(animals).toBeGreaterThan(4);
    });
});

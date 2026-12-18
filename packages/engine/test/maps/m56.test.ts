// M5-6：地图 0、1~4（数据、新的地图奖励、观测塔、户外营地、商业港口、开局分地图）
import { describe, expect, it } from "vitest";
import {
    ANIMALS,
    applyMove,
    checkInvariants,
    createGame,
    enclosureSize,
    getLegalMoves,
    harborConnected,
    MAP_IDS,
    mapHexes,
    neighbors,
    pickRandomMove,
    RANDOM_MAP_POOL,
    seatsToAct,
    SPONSORS,
    takeMapBonus,
    validateHousing,
    validateMove,
    validatePlacement,
    zooMap,
    type GameEvent,
    type GameState,
    type Move,
    type Seat,
} from "../../src/ark/index.js";
import { give, putCard, seeded, started } from "../helpers.js";

const go = (s: GameState, seat: Seat, move: Move) => {
    const err = validateMove(s, seat, move);
    if (err !== null) throw new Error(`${err}：${JSON.stringify(move)}`);
    const r = applyMove(s, seat, move);
    expect(checkInvariants(r.state)).toEqual([]);
    return r;
};

describe("地图数据", () => {
    it("A、0、1~8、1a~8a 都能选（5~8 是 M5-7、替换版是 M5-8 加的）", () => {
        expect(MAP_IDS).toEqual(["mA", "m0", "m1", "m2", "m3", "m4", "m5", "m6", "m7", "m8", "m1a", "m2a", "m3a", "m4a", "m5a", "m6a", "m7a", "m8a"]);
    });

    for (const id of ["mA", "m0", "m1", "m2", "m3", "m4"]) {
        it(`${id}：58 格；左边 7 格（位置从上到下）、右边 4 / 3 / 3 格；奖励、建造 II 只在空地上`, () => {
            const m = zooMap(id);
            expect(m.hexes).toHaveLength(58);
            expect(m.leftSide).toHaveLength(7);
            expect(m.leftSpaceY).toHaveLength(7);
            expect([...m.leftSpaceY].sort((a, b) => a - b)).toEqual(m.leftSpaceY);
            // 紫色（每次休息再拿）在上面，黄色在下面
            const purple = m.leftSide.filter((x) => x.recurring).length;
            expect(m.leftSide.slice(0, purple).every((x) => x.recurring)).toBe(true);
            expect(m.partnerZooSpaces).toHaveLength(4);
            expect(m.universitySpaces).toHaveLength(3);
            expect(m.workerSpaces).toHaveLength(3);
            for (const h of m.hexes) if (h.bonus || h.buildII) expect(h.terrain).toBe("land");
        });
    }

    it("地图 0 开局没送建筑；地图 A 送一个 3 格饲养区和一个贩售亭", () => {
        expect(zooMap("m0").start).toEqual([]);
        expect(zooMap("mA").start.map((b) => b.building).sort()).toEqual(["enclosure3", "kiosk"]);
    });

    it("观测塔算岩石，和另外 3 个岩石格连成一片；户外营地算水域，和另外 4 个水域格连成一片", () => {
        for (const [id, feature, terrain, n] of [["m1", "tower", "rock", 3], ["m2", "camp", "water", 4]] as const) {
            const p = { map: id } as never;
            const hexes = mapHexes(p);
            const at = [...hexes.entries()].filter(([, h]) => h.feature === feature);
            expect(at).toHaveLength(1);
            expect(at[0][1].terrain).toBe(terrain);
            // 从塔 / 营地出发，同一种地形连着的有几格
            const seen = new Set([at[0][0]]);
            const todo = [at[0][0]];
            while (todo.length > 0) for (const x of neighbors(todo.pop()!)) if (hexes.get(x)?.terrain === terrain && !seen.has(x)) seen.add(x), todo.push(x);
            expect(seen.size).toBe(n + 1);
        }
    });

    it("地图 3 银湖：湖边 11 格 2 元；地图 4 的港口挨着 (0,5)", () => {
        expect(zooMap("m3").hexes.filter((h) => h.bonus === "money2")).toHaveLength(11);
        expect(zooMap("m4").harbor).toEqual(["0,5"]);
    });
});

describe("开局分地图", () => {
    it("都用同一张", () => {
        const s = createGame({ playerCount: 3, map: "m2" }, "maps-same");
        expect(s.players.map((p) => p.map)).toEqual(["m2", "m2", "m2"]);
    });

    it("每人自己选（可以重复）；地图 A 的人有开局建筑，别的没有", () => {
        const s = createGame({ playerCount: 3, maps: ["mA", "m1", "m1"] }, "maps-each");
        expect(s.players.map((p) => p.map)).toEqual(["mA", "m1", "m1"]);
        expect(s.players[0].buildings).toHaveLength(2);
        expect(s.players[1].buildings).toEqual([]);
        expect(checkInvariants(s)).toEqual([]);
    });

    it("随机发：从进阶地图里发，不重复；同一个种子发出来一样；发地图不影响发牌", () => {
        const a = createGame({ playerCount: 4, randomMaps: true }, "maps-random");
        const b = createGame({ playerCount: 4, randomMaps: true }, "maps-random");
        const plain = createGame({ playerCount: 4 }, "maps-random");
        expect(a.players.map((p) => p.map)).toEqual(b.players.map((p) => p.map));
        expect(new Set(a.players.map((p) => p.map)).size).toBe(4);
        for (const p of a.players) expect(RANDOM_MAP_POOL).toContain(p.map);
        expect(a.board.deck).toEqual(plain.board.deck);
        expect(a.players.map((p) => p.finalScoring)).toEqual(plain.players.map((p) => p.finalScoring));
    });

    it("人数和每人的地图数对不上、没有这张地图：开不了", () => {
        expect(() => createGame({ playerCount: 2, maps: ["m1"] }, "x")).toThrow();
        expect(() => createGame({ playerCount: 2, map: "m9" }, "x")).toThrow();
    });
});

describe("开局每人自己选地图（12-18 11:39）", () => {
    it("先选地图、不发牌；都选完了发 8 张，和不选地图时发的一样；地图 A 有开局建筑", () => {
        const s = createGame({ playerCount: 3, chooseMaps: true }, "choose-maps");
        const plain = createGame({ playerCount: 3 }, "choose-maps");
        expect(s.phase).toBe("setup");
        expect(s.pending.map((d) => d.kind)).toEqual(["chooseMap", "chooseMap", "chooseMap"]);
        expect(s.players.every((p) => p.hand.length === 0 && p.buildings.length === 0)).toBe(true);
        expect(checkInvariants(s)).toEqual([]);
        let t = s;
        const pick = ["m2", "mA", "m4"];
        for (const seat of s.turnOrder) {
            const d = t.pending.find((x) => x.seat === seat && x.kind === "chooseMap")!;
            expect(validateMove(t, seat, { t: "decide", id: d.id, choice: { kind: "chooseMap", map: "m99" } })).toBe("not-in-options");
            const r = applyMove(t, seat, { t: "decide", id: d.id, choice: { kind: "chooseMap", map: pick[seat] } });
            expect(r.events).toContainEqual({ type: "mapChosen", seat, map: pick[seat] });
            t = r.state;
            expect(checkInvariants(t)).toEqual([]);
        }
        expect(t.players.map((p) => p.map)).toEqual(pick);
        expect(t.players[1].buildings).toHaveLength(2);
        const keeps = (x: GameState) => x.pending.filter((d) => d.kind === "keepCards").map((d) => (d.kind === "keepCards" ? d.options : []));
        expect(keeps(t)).toEqual(keeps(plain));
        expect(t.board.deck).toEqual(plain.board.deck);
    });

    it("选到一半：已经选了的不能再选；没选的还在等", () => {
        const s = createGame({ playerCount: 2, chooseMaps: true }, "choose-maps-2");
        const first = s.turnOrder[0];
        const d = s.pending.find((x) => x.seat === first)!;
        const r = applyMove(s, first, { t: "decide", id: d.id, choice: { kind: "chooseMap", map: "m1" } });
        expect(getLegalMoves(r.state, first)).toEqual([]);
        expect(r.state.pending.map((x) => x.kind)).toEqual(["chooseMap"]);
    });
});

describe("新的地图奖励", () => {
    const fresh = () => {
        const s = started(2, "m56-bonus");
        return { s, me: s.turn! };
    };
    const take = (s: GameState, me: Seat, bonus: Parameters<typeof takeMapBonus>[2]) => {
        const events: GameEvent[] = [];
        takeMapBonus(s, me, bonus, "测试", events);
        return events;
    };

    it("2 元、1 声望", () => {
        const { s, me } = fresh();
        const p = s.players[me];
        const [money, rep] = [p.money, p.reputation];
        take(s, me, "money2");
        take(s, me, "reputation1");
        expect([p.money, p.reputation]).toEqual([money + 2, rep + 1]);
    });

    it("「1←」：挑一张行动卡挪到第 1 格（记在地图奖励名下）", () => {
        const { s, me } = fresh();
        take(s, me, "clever");
        expect(s.pending.at(-1)).toMatchObject({ kind: "moveActionCard", card: "map", to: [1] });
    });

    it("「↻」：再做一个行动，哪张卡都行", () => {
        const { s, me } = fresh();
        take(s, me, "extraAction");
        expect(s.pending.at(-1)).toMatchObject({ kind: "extraAction", from: { card: "map", keyword: "MAP_EXTRA_ACTION" } });
        const d = s.pending.at(-1)!;
        if (d.kind !== "extraAction") throw new Error();
        expect([...d.cards].sort()).toEqual(["animals", "association", "build", "cards", "sponsors"]);
    });

    it("握手、大学楼、×2：拿伙伴动物园、拿大学、放乘数标记", () => {
        const { s, me } = fresh();
        take(s, me, "partnerZoo");
        take(s, me, "university");
        take(s, me, "multiplier");
        expect(s.pending.slice(-3).map((d) => d.kind)).toEqual(["takePartnerZoo", "takeUniversity", "placeMultiplier"]);
    });

    it("「X 叠在 @ 上」：付等级那么多钱打 1 张赞助商（可以不打）", () => {
        const { s, me } = fresh();
        const sp = SPONSORS.find((c) => c.source === "Base" && !(c.requirements ?? []).length && !c.effects?.length && c.strength <= 4)!;
        give(s, me, sp.id);
        s.players[me].money = 30;
        take(s, me, "sponsorByLevel");
        const d = s.pending.at(-1)!;
        expect(d).toMatchObject({ kind: "sponsorForMoney" });
        const play = getLegalMoves(s, me).find((m) => m.t === "decide" && m.id === d.id && (m.choice as { play?: { card: string } }).play?.card === sp.id)!;
        expect(play).toBeDefined();
        const r = go(s, me, play);
        expect(r.state.players[me].sponsors).toContain(sp.id);
        expect(r.events).toContainEqual(expect.objectContaining({ type: "gain", what: "money", amount: -sp.strength, why: "测试：付钱打赞助商" }));
    });
});

describe("观测塔（地图 1）", () => {
    const small = ANIMALS.find((a) => a.source === "Base" && a.size === 1 && !(a.requirements ?? []).length && !a.rock && !a.water && a.canBeInStandardEnclosure !== false)!;

    for (const [where, near] of [["1,1", true], ["5,-2", false]] as const) {
        it(`挨着塔的标准饲养区翻到有动物那面 +2 吸引力；不挨着的没有（${where}）`, () => {
            const s = started(2, `m56-tower-${where}`, { map: "m1" });
            const me = s.turn!;
            const p = s.players[me];
            p.buildings.push({ type: "enclosure1", hexes: [where], occupied: false });
            give(s, me, small.id);
            p.money = 50;
            putCard(s, me, "animals", 1);
            const r = go(s, me, { t: "animals", x: 0, play: { card: small.id, from: "hand", at: where } });
            const tower = r.events.filter((e) => e.type === "gain" && e.why === "观测塔");
            expect(tower).toHaveLength(near ? 1 : 0);
            if (near) expect(tower[0]).toMatchObject({ what: "appeal", amount: 2 });
        });
    }

    it("塔、营地格综合研究员也不能盖", () => {
        for (const [id, hex] of [["m1", "1,2"], ["m2", "5,1"]]) {
            const s = started(2, `m56-219-${id}`, { map: id });
            const p = s.players[s.turn!];
            p.sponsors.push("219");
            expect(validatePlacement(p, "enclosure1", [hex], true)).toBe("not-land");
        }
    });
});

describe("户外营地（地图 2）", () => {
    it("挨着营地的标准饲养区大 2 格：2 格的能住 4 格的动物", () => {
        const s = started(2, "m56-camp", { map: "m2" });
        const p = s.players[s.turn!];
        const near = { type: "enclosure2" as const, hexes: ["6,0", "6,1"], occupied: false };
        const far = { type: "enclosure2" as const, hexes: ["7,-3", "7,-2"], occupied: false };
        p.buildings.push(near, far);
        expect(enclosureSize(p, near)).toBe(4);
        expect(enclosureSize(p, far)).toBe(2);
        const big = ANIMALS.find((a) => a.source === "Base" && a.size === 4 && !a.rock && !a.water && a.canBeInStandardEnclosure !== false)!;
        expect(validateHousing(p, big, "6,0")).toBe(null);
        expect(validateHousing(p, big, "7,-3")).toBe("enclosure-too-small");
    });
});

describe("商业港口（地图 4）", () => {
    it("(0,5) 有建筑才连上；连上以后自己回合里弃 1 张换 3 元，每回合 1 次；换人清掉", () => {
        const s = started(2, "m56-harbor", { map: "m4" });
        const me = s.turn!;
        const p = s.players[me];
        const card = p.hand[0];
        expect(validateMove(s, me, { t: "harbor", card })).toBe("harbor-not-connected");
        p.buildings.push({ type: "kiosk", hexes: ["0,5"] });
        expect(harborConnected(p)).toBe(true);
        expect(getLegalMoves(s, me)).toContainEqual({ t: "harbor", card });
        expect(validateMove(s, ((me + 1) % 2) as Seat, { t: "harbor", card: s.players[(me + 1) % 2].hand[0] })).toBe("not-your-turn");
        const money = p.money;
        const r = go(s, me, { t: "harbor", card });
        const q = r.state.players[me];
        expect(q.money).toBe(money + 3);
        expect(q.hand).not.toContain(card);
        expect(r.state.board.discard).toContain(card);
        expect(validateMove(r.state, me, { t: "harbor", card: q.hand[0] })).toBe("harbor-used");
        // 行动做完、结束回合：记号清掉
        const t = go(r.state, me, { t: "xToken", card: "cards" });
        const u = go(t.state, me, { t: "endTurn" });
        expect(u.state.harborUsed).toBeUndefined();
    });

    it("不是地图 4 的没有港口", () => {
        const s = started(2, "m56-noharbor", { map: "m1" });
        const p = s.players[s.turn!];
        p.buildings.push({ type: "kiosk", hexes: ["0,5"] });
        expect(harborConnected(p)).toBe(false);
    });
});

describe("随机电脑在新地图上打完整局", () => {
    it.each([["m0"], ["m1"], ["m2"], ["m3"], ["m4"], ["random"], ["choose"]])("%s：打到出成绩，每步都过不变量", (map) => {
        const random = seeded(map.length * 77 + map.charCodeAt(1));
        const opts = map === "random" ? { randomMaps: true } : map === "choose" ? { chooseMaps: true } : { map };
        let s = createGame({ playerCount: map === "random" || map === "choose" ? 4 : 2, ...opts }, `m56-full-${map}`);
        for (let step = 0; s.phase !== "ended"; step++) {
            if (step > 6000) throw new Error(`走了 6000 步还没打完`);
            const seat = seatsToAct(s)[0];
            const moves = getLegalMoves(s, seat);
            if (moves.length === 0) throw new Error(`第 ${step} 步：座位 ${seat} 没路可走（${s.phase}）${JSON.stringify(s.pending)} ${JSON.stringify(s.board.breakStage)} maps=${s.players.map((p) => p.map)}`);
            const mv = pickRandomMove(moves, random);
            const before = JSON.stringify(s.pending);
            s = applyMove(s, seat, mv).state;
            if (s.phase === "break" && seatsToAct(s).length === 0) throw new Error(`卡住：${JSON.stringify(mv)} 之前 ${before}`);
            const problems = checkInvariants(s);
            if (problems.length > 0) throw new Error(`第 ${step} 步：${problems.join("；")}`);
        }
        expect(s.result).not.toBeNull();
    });
});

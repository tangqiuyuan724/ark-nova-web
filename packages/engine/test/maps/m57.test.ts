// M5-7：地图 5~8（数据、左边新的奖励、主题餐厅、研究院、冰淇淋甜品店、好莱坞山）
import { describe, expect, it } from "vitest";
import {
    animalById,
    applyMove,
    checkInvariants,
    createGame,
    getLegalMoves,
    hollywoodDone,
    iceCreamIncome,
    instituteConnected,
    mapIncome,
    meetsConditions,
    neighbors,
    pickRandomMove,
    restaurantIncome,
    seatsToAct,
    SPONSORS,
    sponsorById,
    sponsorLevel,
    takeMapBonus,
    validateMove,
    zooMap,
    type GameEvent,
    type GameState,
    type Move,
    type Seat,
} from "../../src/ark/index.js";
import { putCard, seeded, started, takeOut } from "../helpers.js";

const go = (s: GameState, seat: Seat, move: Move) => {
    const err = validateMove(s, seat, move);
    if (err !== null) throw new Error(`${err}：${JSON.stringify(move)}`);
    const r = applyMove(s, seat, move);
    expect(checkInvariants(r.state)).toEqual([]);
    return r;
};

describe("地图 5~8 的数据", () => {
    for (const id of ["m5", "m6", "m7", "m8"]) {
        it(`${id}：58 格；左边 7 格、右边 4 / 3 / 3 格；奖励、建造 II 只在空地上`, () => {
            const m = zooMap(id);
            expect(m.hexes).toHaveLength(58);
            expect(m.leftSide).toHaveLength(7);
            expect([...m.leftSpaceY].sort((a, b) => a - b)).toEqual(m.leftSpaceY);
            const purple = m.leftSide.filter((x) => x.recurring).length;
            expect(m.leftSide.slice(0, purple).every((x) => x.recurring)).toBe(true);
            expect(m.partnerZooSpaces).toHaveLength(4);
            expect(m.universitySpaces).toHaveLength(3);
            expect(m.workerSpaces).toHaveLength(3);
            for (const h of m.hexes) if (h.bonus || h.buildII) expect(h.terrain).toBe("land");
        });
    }

    it("特殊建筑的位置：餐厅在岩石上；研究院连 (0,5)；冰淇淋 3 格、H 3 格都是空地", () => {
        expect(zooMap("m5").hexes.find((h) => h.feature === "restaurant")).toMatchObject({ q: 4, r: 0, terrain: "rock" });
        expect(zooMap("m6").institute).toEqual(["0,5"]);
        expect(zooMap("m7").iceCream).toEqual(["1,0", "5,-1", "5,2"]);
        expect(zooMap("m8").hollywood).toEqual(["1,4", "4,3", "6,1"]);
        expect(zooMap("m5").leftSide[3]).toEqual({ bonus: "specialEnclosure", recurring: false });
        expect(zooMap("m6").leftSide[3]).toEqual({ bonus: "clever2", recurring: true });
        expect(zooMap("m7").leftSide[3]).toEqual({ bonus: "pouch2", recurring: true });
        expect(zooMap("m8").leftSide[3]).toEqual({ bonus: "partnerZoo", recurring: false });
    });
});

describe("左边新的奖励", () => {
    it("地图 5：免费造爬行馆或鸟禽馆，建造没升级也行", () => {
        const s = started(2, "m57-special", { map: "m5" });
        const me = s.turn!;
        takeMapBonus(s, me, "specialEnclosure", "测试", []);
        expect(s.pending.at(-1)).toMatchObject({ kind: "placeBuilding", buildings: ["reptileHouse", "largeBirdAviary"], remaining: 1, ignoreBuildII: true, card: "map" });
        const d = s.pending.at(-1)!;
        const place = getLegalMoves(s, me).find((m) => m.t === "decide" && m.id === d.id && m.choice.kind === "placeBuilding" && m.choice.building === "reptileHouse")!;
        expect(place).toBeDefined();
        const r = go(s, me, place);
        expect(r.state.players[me].buildings.some((b) => b.type === "reptileHouse")).toBe(true);
    });

    it("地图 6：机灵两次", () => {
        const s = started(2, "m57-clever2", { map: "m6" });
        const me = s.turn!;
        takeMapBonus(s, me, "clever2", "测试", []);
        expect(s.pending.filter((d) => d.kind === "moveActionCard" && d.card === "map")).toHaveLength(2);
    });

    it("地图 7：育儿袋 2，最多 2 张手牌压到地图下面，每张 +2 吸引力", () => {
        const s = started(2, "m57-pouch", { map: "m7" });
        const me = s.turn!;
        const appeal = s.players[me].appeal;
        takeMapBonus(s, me, "pouch2", "测试", []);
        const d = s.pending.at(-1)!;
        expect(d).toMatchObject({ kind: "tuckCards", card: "map", max: 2 });
        const cards = s.players[me].hand.slice(0, 2);
        const r = go(s, me, { t: "decide", id: d.id, choice: { kind: "tuckCards", cards } });
        expect(r.state.players[me].appeal).toBe(appeal + 4);
        expect(r.state.players[me].sponsorUnder?.map).toEqual(cards);
    });
});

describe("主题餐厅（地图 5）", () => {
    it("收入：挨着餐厅的每个被盖住的格子 1 元，不管什么建筑", () => {
        const s = started(2, "m57-rest", { map: "m5" });
        const p = s.players[s.turn!];
        expect(restaurantIncome(p)).toBe(0);
        const around = neighbors("4,0").filter((h) => zooMap("m5").hexes.some((x) => `${x.q},${x.r}` === h && x.terrain === "land"));
        p.buildings.push({ type: "kiosk", hexes: [around[0]] }, { type: "enclosure1", hexes: [around[1]], occupied: false });
        expect(restaurantIncome(p)).toBe(2);
        expect(mapIncome(p)).toBe(2);
    });
});

describe("研究院（地图 6）", () => {
    it("连上以后打动物可以少 1 个条件", () => {
        const s = started(2, "m57-inst", { map: "m6" });
        const me = s.turn!;
        const p = s.players[me];
        const a = animalById("425")!; // 要 1 个研究图标
        expect(a.requirements).toEqual(["science"]);
        expect(meetsConditions(s, me, a, false)).toBe(false);
        p.buildings.push({ type: "kiosk", hexes: ["0,5"] });
        expect(instituteConnected(p)).toBe(true);
        expect(meetsConditions(s, me, a, false)).toBe(true);
    });

    it("别的地图盖 (0,5) 不算", () => {
        const s = started(2, "m57-noinst", { map: "m5" });
        const p = s.players[s.turn!];
        p.buildings.push({ type: "kiosk", hexes: ["0,5"] });
        expect(instituteConnected(p)).toBe(false);
    });
});

describe("冰淇淋甜品店（地图 7）", () => {
    it("3 格都盖住以后，每个贩售亭多 1 元", () => {
        const s = started(2, "m57-ice", { map: "m7" });
        const p = s.players[s.turn!];
        p.buildings.push({ type: "kiosk", hexes: ["1,0"] }, { type: "kiosk", hexes: ["5,-1"] });
        expect(iceCreamIncome(p)).toBe(0);
        p.buildings.push({ type: "enclosure1", hexes: ["5,2"], occupied: false });
        expect(iceCreamIncome(p)).toBe(2);
    });

    it("休息收入里加上", () => {
        const s = started(2, "m57-ice-income", { map: "m7" });
        const me = s.turn!;
        const p = s.players[me];
        p.buildings.push({ type: "kiosk", hexes: ["1,0"] }, { type: "kiosk", hexes: ["5,-1"] }, { type: "kiosk", hexes: ["5,2"] });
        expect(mapIncome(p)).toBe(3);
    });
});

describe("好莱坞山（地图 8）", () => {
    it("盖 H 格：从牌库翻到第一张赞助商进手牌，前面翻的弃掉；不改到原来的局面", () => {
        const s = started(2, "m57-hw", { map: "m8" });
        const me = s.turn!;
        const p = s.players[me];
        p.money = 50;
        // 牌库顶：两张动物，再一张赞助商
        const sponsor = SPONSORS.find((x) => x.id === "201")!.id;
        for (const id of ["425", "427", sponsor]) takeOut(s, id);
        s.board.deck.unshift("425", "427", sponsor);
        p.buildings.push({ type: "enclosure1", hexes: ["1,3"], occupied: false });
        const move = getLegalMoves(s, me).find((m) => m.t === "build" && m.builds.length === 1 && m.builds[0].building === "enclosure1" && m.builds[0].hexes[0] === "1,4" && m.x === 0)!;
        expect(move).toBeDefined();
        const deckBefore = [...s.board.deck];
        const r = go(s, me, move);
        expect(s.board.deck).toEqual(deckBefore); // 查走法时试造的那一遍没动到原来的牌库
        expect(r.state.players[me].hand).toContain(sponsor);
        expect(r.state.board.discard.slice(-2)).toEqual(["425", "427"]);
        const ev = r.events.find((e: GameEvent) => e.type === "lookedAtCards");
        expect(ev).toMatchObject({ keyword: "HOLLYWOOD", cards: ["425", "427", sponsor] });
    });

    it("H 都盖住以后打赞助商等级 −1", () => {
        const s = started(2, "m57-hw-all", { map: "m8" });
        const p = s.players[s.turn!];
        const card = SPONSORS.find((x) => x.strength >= 3)!.id;
        expect(sponsorLevel(p, card)).toBe(sponsorById(card)!.strength);
        for (const h of zooMap("m8").hollywood!) p.buildings.push({ type: "enclosure1", hexes: [h], occupied: false });
        expect(hollywoodDone(p)).toBe(true);
        expect(sponsorLevel(p, card)).toBe(sponsorById(card)!.strength - 1);
    });
});

describe("随机电脑在地图 5~8 上打完整局", () => {
    it.each([["m5"], ["m6"], ["m7"], ["m8"]])("%s：打到出成绩，每步都过不变量", (map) => {
        const random = seeded(map.charCodeAt(1) * 31 + 7);
        let s = createGame({ playerCount: 2, map }, `m57-full-${map}`);
        for (let step = 0; s.phase !== "ended"; step++) {
            if (step > 6000) throw new Error(`走了 6000 步还没打完`);
            const seat = seatsToAct(s)[0];
            const moves = getLegalMoves(s, seat);
            if (moves.length === 0) throw new Error(`第 ${step} 步：座位 ${seat} 没路可走（${s.phase}）${JSON.stringify(s.pending)}`);
            s = applyMove(s, seat, pickRandomMove(moves, random)).state;
            const problems = checkInvariants(s);
            if (problems.length > 0) throw new Error(`第 ${step} 步：${problems.join("；")}`);
        }
        expect(s.result).not.toBeNull();
    });
});

describe("冰淇淋甜品店盖住印的贩售亭（12-18 17:11）", () => {
    it("盖住一格马上可以免费放一个贩售亭；可以不放", () => {
        const s = started(2, "m57-ice-free", { map: "m7" });
        const me = s.turn!;
        const p = s.players[me];
        p.money = 50;
        putCard(s, me, "build", 4, true);
        const moves = getLegalMoves(s, me).filter((m) => m.t === "build" && m.x === 0);
        const move = moves.find((m) => m.t === "build" && m.builds.length === 1 && zooMap("m7").iceCream!.some((h) => m.builds[0].hexes.includes(h)))!;
        expect(move).toBeDefined();
        let r = go(s, me, move);
        const d = r.state.pending.find((x) => x.kind === "placeBuilding")!;
        expect(d).toMatchObject({ kind: "placeBuilding", buildings: ["kiosk"], remaining: 1, card: "map", keyword: "MAP_ICE_CREAM" });
        const money = r.state.players[me].money;
        const kioskBefore = r.state.players[me].buildings.filter((b) => b.type === "kiosk").length;
        const place = getLegalMoves(r.state, me).find((m) => m.t === "decide" && m.id === d.id && m.choice.kind === "placeBuilding" && m.choice.building === "kiosk")!;
        expect(place).toBeDefined();
        const r2 = go(r.state, me, place);
        expect(r2.state.players[me].buildings.filter((b) => b.type === "kiosk").length).toBe(kioskBefore + 1);
        // 免费（放置奖励的钱另算：这里不比钱多，只比没少）
        expect(r2.state.players[me].money).toBeGreaterThanOrEqual(money);
        // 不放也行
        const skip = getLegalMoves(r.state, me).find((m) => m.t === "decide" && m.id === d.id && m.choice.kind === "placeBuilding" && m.choice.building === undefined);
        expect(skip).toBeDefined();
        r = go(r.state, me, skip!);
        expect(r.state.pending.some((x) => x.id === d.id)).toBe(false);
    });

    it("别的地图盖住同一格不给", () => {
        const s = started(2, "m57-ice-free", { map: "m1" });
        const me = s.turn!;
        s.players[me].money = 50;
        const spot = zooMap("m7").iceCream![0];
        const move = getLegalMoves(s, me).find((m) => m.t === "build" && m.builds.length === 1 && m.builds[0].hexes.includes(spot) && m.x === 0);
        if (move) expect(go(s, me, move).state.pending.some((x) => x.kind === "placeBuilding" && x.keyword === "MAP_ICE_CREAM")).toBe(false);
    });
});

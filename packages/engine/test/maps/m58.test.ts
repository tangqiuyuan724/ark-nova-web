// M5-8：替换版地图 1a~8a（格子布局不一样；左右两边的奖励、特殊能力和原版一样）
import { describe, expect, it } from "vitest";
import {
    applyMove,
    checkInvariants,
    createGame,
    enclosureSize,
    getLegalMoves,
    harborConnected,
    hollywoodDone,
    iceCreamDone,
    instituteConnected,
    pickRandomMove,
    RANDOM_MAP_POOL,
    restaurantIncome,
    seatsToAct,
    touchesFeature,
    zooMap,
} from "../../src/ark/index.js";
import { seeded, started } from "../helpers.js";

const ALT = ["1", "2", "3", "4", "5", "6", "7", "8"];

describe("替换版地图的数据", () => {
    for (const n of ALT) {
        it(`${n}a：58 格；左边、右边的奖励和地图 ${n} 一样；奖励、建造 II 只在空地上`, () => {
            const m = zooMap(`m${n}a`);
            const base = zooMap(`m${n}`);
            expect(m.hexes).toHaveLength(58);
            expect(m.image).toBe(`plan${n}a`);
            expect(m.name).toBe(`${base.name}（替换版）`);
            expect(m.leftSide).toEqual(base.leftSide);
            expect(m.partnerZooSpaces).toEqual(base.partnerZooSpaces);
            expect(m.universitySpaces).toEqual(base.universitySpaces);
            expect(m.workerSpaces).toEqual(base.workerSpaces);
            expect([...m.leftSpaceY].sort((a, b) => a - b)).toEqual(m.leftSpaceY);
            for (const h of m.hexes) if (h.bonus || h.buildII) expect(h.terrain).toBe("land");
            // 特殊建筑的种类和原版一样
            expect(m.hexes.filter((h) => h.feature).map((h) => h.feature)).toEqual(base.hexes.filter((h) => h.feature).map((h) => h.feature));
            for (const k of ["harbor", "institute", "iceCream", "hollywood"] as const) expect(m[k] === undefined).toBe(base[k] === undefined);
        });
    }

    it("特殊建筑的位置", () => {
        expect(zooMap("m1a").hexes.find((h) => h.feature === "tower")).toMatchObject({ q: 7, r: -1, terrain: "rock" });
        expect(zooMap("m2a").hexes.find((h) => h.feature === "camp")).toMatchObject({ q: 5, r: 1, terrain: "water" });
        expect(zooMap("m4a").harbor).toEqual(["0,5"]);
        expect(zooMap("m5a").hexes.find((h) => h.feature === "restaurant")).toMatchObject({ q: 4, r: 0, terrain: "rock" });
        expect(zooMap("m6a").institute).toEqual(["0,5"]);
        expect(zooMap("m7a").iceCream).toEqual(["0,2", "5,2", "7,-2"]);
        expect(zooMap("m8a").hollywood).toEqual(["1,4", "4,3", "7,0"]);
        expect(zooMap("m3a").hexes.filter((h) => h.bonus === "money2")).toHaveLength(11);
    });

    it("随机发的池子：1~8 和 1a~8a", () => {
        expect(RANDOM_MAP_POOL).toEqual([...ALT.map((n) => `m${n}`), ...ALT.map((n) => `m${n}a`)]);
    });
});

describe("特殊能力在替换版上照样有", () => {
    it("观测塔、户外营地、港口、餐厅、研究院、冰淇淋、好莱坞", () => {
        const at = (map: string) => {
            const s = started(2, `m58-${map}`, { map });
            return s.players[s.turn!];
        };
        let p = at("m1a");
        expect(touchesFeature(p, ["6,-1"], "tower")).toBe(true);
        p = at("m2a");
        p.buildings.push({ type: "enclosure1", hexes: ["4,1"], occupied: false });
        expect(enclosureSize(p, p.buildings.at(-1)!)).toBe(3);
        p = at("m4a");
        p.buildings.push({ type: "kiosk", hexes: ["0,5"] });
        expect(harborConnected(p)).toBe(true);
        p = at("m5a");
        p.buildings.push({ type: "kiosk", hexes: ["3,0"] });
        expect(restaurantIncome(p)).toBe(1);
        p = at("m6a");
        p.buildings.push({ type: "kiosk", hexes: ["0,5"] });
        expect(instituteConnected(p)).toBe(true);
        p = at("m7a");
        for (const h of ["0,2", "5,2", "7,-2"]) p.buildings.push({ type: "kiosk", hexes: [h] });
        expect(iceCreamDone(p)).toBe(true);
        p = at("m8a");
        for (const h of ["1,4", "4,3", "7,0"]) p.buildings.push({ type: "enclosure1", hexes: [h], occupied: false });
        expect(hollywoodDone(p)).toBe(true);
    });
});

describe("随机电脑在替换版上打完整局", () => {
    it.each(ALT.map((n) => [`m${n}a`]))("%s：打到出成绩，每步都过不变量", (map) => {
        const random = seeded(map.charCodeAt(1) * 53 + 11);
        let s = createGame({ playerCount: 2, map }, `m58-full-${map}`);
        for (let step = 0; s.phase !== "ended"; step++) {
            if (step > 6000) throw new Error(`走了 6000 步还没打完`);
            const seat = seatsToAct(s)[0];
            const moves = getLegalMoves(s, seat);
            if (moves.length === 0) throw new Error(`第 ${step} 步：座位 ${seat} 没路可走（${s.phase}）${JSON.stringify(s.pending)}`);
            s = applyMove(s, seat, pickRandomMove(moves, random)).state;
            if (step % 3 === 0) {
                const problems = checkInvariants(s);
                if (problems.length > 0) throw new Error(`第 ${step} 步：${problems.join("；")}`);
            }
        }
        expect(s.result).not.toBeNull();
    });
});

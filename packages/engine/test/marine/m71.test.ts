// M7-1 水族馆、海洋动物住哪、波浪图标
import { describe, expect, it } from "vitest";
import {
    ANIMALS,
    adjacentTerrain,
    applyMove,
    candidatePlacements,
    checkInvariants,
    getLegalMoves,
    iconCount,
    pickRandomMove,
    seatsToAct,
    movableInto,
    refillDisplay,
    validateHousing,
    validatePlacement,
    type BuildingType,
    type GameState,
    type HexId,
} from "../../src/ark/index.js";
import { addAnimal, addBuilding, give, putCard, seeded, started, takeOut } from "../helpers.js";

const marine = (seed: string) => started(2, seed, { marine: true });
const sea = (id: string) => ANIMALS.find((a) => a.id === id)!;

/** 合法地放一个水族馆（挨着水；要挨着岩石就找挨着岩石的） */
function placeAquarium(s: GameState, seat: number, type: BuildingType, rock = false): HexId[] {
    const p = s.players[seat];
    if (p.buildings.length === 0) addBuilding(s, seat, "kiosk");
    const hexes = candidatePlacements(p, type).find((h) => validatePlacement(p, type, h, false) === null && (!rock || adjacentTerrain(p, h).rock > 0));
    if (!hexes) throw new Error(`放不下 ${type}`);
    p.buildings.push({ type, hexes });
    return hexes;
}

describe("水族馆（M7-1）", () => {
    it("开了海洋世界才能造；建造 I 就能造；要挨着水", () => {
        const off = started(2, "m71-off");
        const me = off.turn!;
        off.players[me].money = 50;
        putCard(off, me, "build", 4);
        expect(getLegalMoves(off, me).some((m) => m.t === "build" && m.builds.some((b) => b.building === "smallAquarium"))).toBe(false);

        const s = marine("m71-on");
        const you = s.turn!;
        s.players[you].money = 50;
        putCard(s, you, "build", 4);
        const m = getLegalMoves(s, you).find((x) => x.t === "build" && x.builds.length === 1 && x.builds[0].building === "smallAquarium");
        expect(m).toBeDefined();
        const b = (m as Extract<typeof m, { t: "build" }>)!.builds[0];
        expect(adjacentTerrain(s.players[you], b.hexes).water).toBeGreaterThan(0);
        const r = applyMove(s, you, m!);
        expect(r.state.players[you].buildings.some((x) => x.type === "smallAquarium")).toBe(true);
        // 水族馆的水域图标算一个
        expect(iconCount(r.state.players[you], "water")).toBe(iconCount(s.players[you], "water") + 1);
        expect(checkInvariants(r.state)).toEqual([]);
    });

    it("海洋动物只能住水族馆；要挨着岩石的，水族馆要挨着岩石", () => {
        const s = marine("m71-house");
        const me = s.turn!;
        const p = s.players[me];
        const enc = addBuilding(s, me, "enclosure5");
        const aq = placeAquarium(s, me, "largeAquarium");
        expect(validateHousing(p, sea("530"), enc[0])).toBe("wrong-enclosure"); // 小丑鱼不能住标准饲养区
        expect(validateHousing(p, sea("530"), aq[0])).toBeNull();
        if (adjacentTerrain(p, aq).rock === 0) expect(validateHousing(p, sea("548"), aq[0])).toBe("needs-rock"); // 海马要挨着岩石
    });

    it("放不下的拆到另一个水族馆；两个加起来也放不下就不行", () => {
        const s = marine("m71-split");
        const me = s.turn!;
        const p = s.players[me];
        const small = placeAquarium(s, me, "smallAquarium");
        placeAquarium(s, me, "largeAquarium");
        // 小水族馆先放 1 只占 1 个的，剩 1 格；鬼蝠魟占 4 个：1 个放小的，3 个拆到大的
        addAnimal(s, me, "529", 1, "smallAquarium", 1);
        const manta = sea("543");
        expect(validateHousing(p, manta, small[0])).toBeNull();
        give(s, me, "543");
        p.money = 99;
        putCard(s, me, "animals", 4, true);
        const play = getLegalMoves(s, me).find((m) => m.t === "animals" && m.play?.card === "543" && small.includes(m.play.at!));
        expect(play).toBeDefined();
        const r = applyMove(s, me, play!);
        const a = r.state.players[me].animals.find((x) => x.card === "543")!;
        expect(a).toMatchObject({ housing: "smallAquarium", tokens: 1, split: { housing: "largeAquarium", tokens: 3 } });
        expect(checkInvariants(r.state)).toEqual([]);
    });

    it("造第一个水族馆时能把海龟从爬行馆搬过来；造第二个时不能搬", () => {
        const s = marine("m71-move");
        const me = s.turn!;
        const p = s.players[me];
        addBuilding(s, me, "reptileHouse");
        addAnimal(s, me, "552", 3, "reptileHouse", 2); // 绿海龟：爬行馆或水族馆，占 2 个
        const small = placeAquarium(s, me, "smallAquarium");
        const b = p.buildings.find((x) => x.type === "smallAquarium")!;
        expect(small).toEqual(b.hexes);
        expect(movableInto(p, b)).toEqual(["552"]);
        // 已经有大水族馆了：这个算第二个，不能搬
        placeAquarium(s, me, "largeAquarium");
        expect(movableInto(p, b)).toEqual([]);
    });

    it("波浪图标：补展示区翻出带波浪的牌，弃掉最下面那张再补", () => {
        const s = marine("m71-wave");
        const b = s.board;
        const wave = ANIMALS.filter((a) => a.wave === true).map((a) => a.id);
        const plain = b.deck.filter((c) => !wave.includes(c)).slice(0, 10);
        // 牌库顶：一张带波浪的，后面都是不带的
        for (const c of [...wave.slice(0, 1), ...plain]) takeOut(s, c);
        b.deck.unshift(wave[0], ...plain);
        const bottom = b.display[0];
        b.display[5] = null;
        b.discard.push(...[]);
        const events: Parameters<typeof refillDisplay>[1] = [];
        refillDisplay(s, events);
        expect(events.some((e) => e.type === "waveDiscarded" && e.card === bottom)).toBe(true);
        expect(b.display).not.toContain(bottom);
        expect(b.display.filter((c) => c !== null)).toHaveLength(6);
    });

    it("开着海洋随机打完几局，不变量一直成立；海洋动物真的住进了水族馆", () => {
        let inAquarium = 0;
        for (const [n, seed] of [[2, 11], [3, 12], [4, 13]] as const) {
            const random = seeded(seed);
            let s = started(n, `m71-walk-${seed}`, { marine: true });
            for (let i = 0; i < 5000 && s.phase !== "ended"; i++) {
                const seats = seatsToAct(s);
                const seat = seats[Math.floor(random() * seats.length)];
                s = applyMove(s, seat, pickRandomMove(getLegalMoves(s, seat), random)).state;
                if (i % 7 === 0) expect(checkInvariants(s)).toEqual([]);
            }
            expect(s.phase).toBe("ended");
            inAquarium += s.players.reduce((k, p) => k + p.animals.filter((a) => a.housing === "smallAquarium" || a.housing === "largeAquarium").length, 0);
        }
        expect(inAquarium).toBeGreaterThan(0);
    }, 240_000);
});

describe("水族馆的形状（12-18 15:08 对着板块图）", () => {
    it("大水族馆：竖着一列 4 格，第 2、3 格中间左边挂 1 格；小水族馆 2 格", async () => {
        const { BUILDINGS } = await import("../../src/ark/index.js");
        expect(BUILDINGS.largeAquarium.shape).toEqual([
            { q: 0, r: 0 },
            { q: 0, r: 1 },
            { q: 0, r: 2 },
            { q: 0, r: 3 },
            { q: -1, r: 2 },
        ]);
        expect(BUILDINGS.smallAquarium.size).toBe(2);
        expect(BUILDINGS.largeAquarium.water).toBe(1);
        expect(BUILDINGS.smallAquarium.water).toBe(1);
    });
});

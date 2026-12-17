// M5-4：打出时的赞助商（201、207、216、222、254、258、259、260、264）
import { describe, expect, it } from "vitest";
import {
    adjacentTerrain,
    ANIMALS,
    applyMove,
    candidatePlacements,
    checkInvariants,
    getLegalMoves,
    iconCount,
    isBorder,
    mapHexes,
    nativeAppeal,
    SPONSORS,
    neighbors,
    validateMove,
    type GameState,
    type Move,
    type Seat,
} from "../../src/ark/index.js";
import { give, putCard, started, takeOut } from "../helpers.js";

const go = (s: GameState, seat: Seat, move: Move) => {
    const err = validateMove(s, seat, move);
    if (err !== null) throw new Error(`${err}：${JSON.stringify(move)}`);
    const r = applyMove(s, seat, move);
    expect(checkInvariants(r.state)).toEqual([]);
    return r;
};
const other = (s: GameState): Seat => ((s.turn! + 1) % s.players.length) as Seat;
const gains = (r: { events: readonly unknown[] }, card: string, what: string, seat?: Seat) =>
    (r.events as { type: string; why?: string; what?: string; amount?: number; seat?: number }[])
        .filter((e) => e.type === "gain" && e.why === `赞助商 ${card}` && e.what === what && (seat === undefined || e.seat === seat))
        .reduce((n, e) => n + (e.amount ?? 0), 0);

/** 能打这张赞助商：卡放在强度 5、II 面，钱、声望、吸引力给够 */
function ready(seed: string, setup?: (s: GameState, me: Seat) => void) {
    const s = started(2, seed);
    const me = s.turn!;
    putCard(s, me, "sponsors", 4, true);
    const p = s.players[me];
    p.money = 60;
    p.reputation = 10;
    p.appeal = 0; // 牌左边的"吸引力"条件是不能超过多少
    setup?.(s, me);
    return { s, me };
}
const playIt = (s: GameState, me: Seat, card: string) => {
    give(s, me, card);
    return go(s, me, { t: "sponsors", x: 0, play: { card, from: "hand" } });
};
/** 给 seat 摆一只带这种图标的动物（不占饲养区，只算图标） */
const icon = (s: GameState, seat: Seat, tag: string, not: string[] = []) => {
    const free = (id: string) => !not.includes(id) && s.players.every((p) => !p.animals.some((y) => y.card === id) && !p.sponsors.includes(id));
    const a = ANIMALS.find((x) => x.source === "Base" && x.tags.includes(tag as never) && free(x.id));
    if (a) {
        takeOut(s, a.id);
        s.players[seat].animals.push({ card: a.id, housing: "standard", tokens: 0, shared: true });
        return a.id;
    }
    // 动物里没了就用赞助商牌（研究图标多在赞助商上）
    const sp = SPONSORS.find((x) => x.source === "Base" && x.tags.includes(tag as never) && free(x.id) && !["207", "222"].includes(x.id))!;
    takeOut(s, sp.id);
    s.players[seat].sponsors.push(sp.id);
    return sp.id;
};
/** 造一个 1 格饲养区在 hex 上 */
const building = (s: GameState, seat: Seat, hex: string) => s.players[seat].buildings.push({ type: "enclosure1", hexes: [hex], occupied: false });

describe("拿 1 张", () => {
    it("科学实验室：打出时从牌库抽 1 张或者从声望范围拿 1 张", () => {
        const { s, me } = ready("m54-201");
        const r = playIt(s, me, "201");
        expect(r.state.pending.find((d) => d.seat === me && d.kind === "drawCards")).toMatchObject({ remaining: 1, thenDiscard: 0 });
    });

    it("动物园学校：放好建筑（至少 2 格在边上），再拿 1 张", () => {
        const { s, me } = ready("m54-254");
        give(s, me, "254");
        const m = getLegalMoves(s, me).find((x) => x.t === "sponsors" && x.play?.card === "254");
        expect(m).toBeDefined();
        const r = go(s, me, m!);
        const b = r.state.players[me].buildings.find((x) => x.type === "unique254")!;
        expect(b.hexes.filter((h) => isBorder(r.state.players[me], h)).length).toBeGreaterThanOrEqual(2);
        expect(r.state.pending.some((d) => d.seat === me && d.kind === "drawCards")).toBe(true);
    });
});

describe("保护点，别人拿钱", () => {
    it("基础研究：每 2 种不同的大洲 / 类目图标 +1 保护点，别人每个 2 元", () => {
        const { s, me } = ready("m54-207", (s, me) => {
            const used: string[] = [];
            for (const t of ["africa", "asia", "bird", "predator", "primate"]) used.push(icon(s, me, t, used));
        });
        const r = playIt(s, me, "207");
        const cp = gains(r, "207", "conservation", me);
        expect(cp).toBeGreaterThanOrEqual(2);
        expect(gains(r, "207", "money", other(s))).toBe(cp * 2);
    });

    it("公开专利：每个研究图标 +1 保护点，最多 3；别人每个 2 元", () => {
        const { s, me } = ready("m54-222", (s, me) => {
            const used: string[] = [];
            for (let i = 0; i < 4; i++) used.push(icon(s, me, "science", used));
        });
        expect(iconCount(s.players[me], "science")).toBeGreaterThanOrEqual(4);
        const r = playIt(s, me, "222");
        expect(gains(r, "222", "conservation", me)).toBe(3);
        expect(gains(r, "222", "money", other(s))).toBe(6);
    });

    it("公开专利：没有研究图标什么都不拿", () => {
        const { s, me } = ready("m54-222b");
        expect(iconCount(s.players[me], "science")).toBe(0);
        const r = playIt(s, me, "222");
        expect(gains(r, "222", "conservation")).toBe(0);
        expect(gains(r, "222", "money")).toBe(0);
    });
});

describe("天才沟通者", () => {
    it("多 1 个协会工人", () => {
        const { s, me } = ready("m54-216");
        const w = { ...s.players[me].workers };
        const r = playIt(s, me, "216");
        expect(r.state.players[me].workers.active).toBe(w.active + 1);
        expect(r.state.players[me].workers.lying).toBe(w.lying - 1);
    });
});

describe("本地的几张：相连的格子", () => {
    /** 地图上挨着 terrain 的一个空格 */
    const spotNext = (s: GameState, me: Seat, terrain: "water" | "rock") =>
        candidatePlacements(s.players[me], "enclosure1").find((h) => adjacentTerrain(s.players[me], h)[terrain] > 0)![0];

    for (const [card, terrain] of [["258", "water"], ["259", "rock"]] as const) {
        it(`${card}：每个挨着你建筑的${terrain === "water" ? "水域" : "岩石"}格 +1 吸引力`, () => {
            const { s, me } = ready(`m54-${card}`, (s, me) => {
                s.players[me].buildings = [];
                building(s, me, spotNext(s, me, terrain));
            });
            const p = s.players[me];
            const n = adjacentTerrain(p, p.buildings[0].hexes)[terrain];
            expect(n).toBeGreaterThan(0);
            expect(nativeAppeal(p, card)).toBe(n);
            const r = playIt(s, me, card);
            expect(gains(r, card, "appeal", me)).toBe(n);
        });
    }

    it("260：挨着你建筑、没建筑的边界格 +1 吸引力；盖住的不算", () => {
        const { s, me } = ready("m54-260", (s, me) => {
            s.players[me].buildings = [];
            const p = s.players[me];
            const edge = candidatePlacements(p, "enclosure1").find((h) => isBorder(p, h[0]))![0];
            building(s, me, edge);
        });
        const p = s.players[me];
        const map = mapHexes(p);
        const b = p.buildings[0].hexes[0];
        const expected = neighbors(b).filter((id) => map.has(id) && isBorder(p, id) && map.get(id)!.terrain !== "water" && map.get(id)!.terrain !== "rock").length;
        expect(expected).toBeGreaterThan(0);
        expect(nativeAppeal(p, "260")).toBe(expected);
        const r = playIt(s, me, "260");
        expect(gains(r, "260", "appeal", me)).toBe(expected);
    });

    it("264：挨着你建筑的放置奖励格 +1 吸引力；盖住的那格不算（12-18 01:59）", () => {
        const { s, me } = ready("m54-264", (s, me) => {
            s.players[me].buildings = [];
            const p = s.players[me];
            const map = mapHexes(p);
            const onBonus = candidatePlacements(p, "enclosure1").find((h) => map.get(h[0])!.bonus !== undefined)![0];
            building(s, me, onBonus);
        });
        const p = s.players[me];
        const map = mapHexes(p);
        const b = p.buildings[0].hexes[0];
        const expected = neighbors(b).filter((id) => map.get(id)?.bonus !== undefined).length;
        expect(nativeAppeal(p, "264")).toBe(expected);
        const r = playIt(s, me, "264");
        expect(gains(r, "264", "appeal", me)).toBe(expected);
    });
});

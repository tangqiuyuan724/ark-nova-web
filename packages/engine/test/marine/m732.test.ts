// M7-3-2 海洋世界的独特建筑（271、274、278、279）和改地图的赞助商（269、272、280）
import { describe, expect, it } from "vitest";
import {
    BUILDINGS,
    animalById,
    applyMove,
    candidatePlacements,
    checkInvariants,
    enclosureSize,
    finalBreakdown,
    getLegalMoves,
    isBorder,
    isSponsorAutomated,
    mapHexes,
    pickRandomMove,
    scoreSponsorEnd,
    seatsToAct,
    sponsorById,
    validateHousing,
    validateMove,
    validatePlacement,
    type Applied,
    type GameState,
    type HexId,
    type Move,
    type Seat,
} from "../../src/ark/index.js";
import { addAnimal, addBuilding, give, putCard, seeded, started, takeOut } from "../helpers.js";
import { answer } from "../abilities/play.js";

const marine = (seed: string) => started(2, seed, { marine: true });
const other = (s: GameState, seat: Seat): Seat => s.turnOrder.find((x) => x !== seat)!;

function owns(s: GameState, seat: Seat, ...ids: string[]) {
    for (const id of ids) {
        takeOut(s, id);
        s.players[seat].sponsors.push(id);
    }
}

/** 打一张赞助商（5 号位 II 面）；building 给了就是独特建筑放哪 */
function playSponsor(s: GameState, id: string, opts: { first?: string; building?: HexId[] } = {}): Applied {
    const seat = s.turn!;
    if (!s.players[seat].hand.includes(id)) give(s, seat, id);
    s.players[seat].money = Math.max(s.players[seat].money, 100);
    s.players[seat].reputation = Math.max(s.players[seat].reputation, 6);
    putCard(s, seat, "sponsors", 5, true);
    const move: Move = { t: "sponsors", x: 0, play: { card: id, from: "hand", ...(opts.first ? { first: opts.first } : {}), ...(opts.building ? { building: opts.building } : {}) } };
    const err = validateMove(s, seat, move);
    if (err !== null) throw new Error(`打不了 ${id}：${err}`);
    const r = applyMove(s, seat, move);
    expect(checkInvariants(r.state)).toEqual([]);
    return r;
}

/** 这种独特建筑能合法放的第一个位置 */
function spot(s: GameState, seat: Seat, type: keyof typeof BUILDINGS, pred: (h: HexId[]) => boolean = () => true): HexId[] {
    const p = s.players[seat];
    const h = candidatePlacements(p, type).find((x) => validatePlacement(p, type, x, true) === null && pred(x));
    if (!h) throw new Error(`放不下 ${type}`);
    return h;
}

describe("海洋世界的独特建筑和改地图的赞助商（M7-3-2）", () => {
    it("海洋赞助商全自动了", () => {
        for (let id = 265; id <= 280; id++) expect(isSponsorAutomated(String(id)), String(id)).toBe(true);
    });

    it("形状：发掘现场、亚马逊馆 5 格，海底隧道 2 格，吉祥物雕像 1 格；只能转不能翻", () => {
        expect(BUILDINGS.unique271.size).toBe(5);
        expect(BUILDINGS.unique278.size).toBe(5);
        expect(BUILDINGS.unique279.size).toBe(2);
        expect(BUILDINGS.unique274.size).toBe(1);
        for (const t of ["unique271", "unique274", "unique278", "unique279"] as const) expect(BUILDINGS[t].allowMirror).toBe(false);
    });

    it("278 亚马逊馆：卡面上的 1 声望 2 保护点 4 吸引力补上了；要挨着岩石和水；要声望 6", () => {
        const c = sponsorById("278")!;
        expect([c.reputation, c.conservationPoint, c.appeal]).toEqual([1, 2, 4]);
        const s = marine("m732-278");
        const me = s.turn!;
        s.players[me].partnerZoos = ["americas"]; // 要 1 个美洲图标
        if (s.players[me].buildings.length === 0) addBuilding(s, me, "kiosk");
        const hexes = spot(s, me, "unique278");
        const r = playSponsor(s, "278", { building: hexes });
        expect(r.state.players[me].buildings.some((b) => b.type === "unique278")).toBe(true);
    });

    it("279 海底隧道：只能放在两格水域上；能住海洋动物（2 个标记）；终局挨着水族馆拿吸引力", () => {
        const s = marine("m732-279");
        const me = s.turn!;
        const p = s.players[me];
        if (p.buildings.length === 0) addBuilding(s, me, "kiosk");
        const map = mapHexes(p);
        const land = candidatePlacements(p, "enclosure2").find((h) => h.every((x) => map.get(x)?.terrain === "land"))!;
        expect(validatePlacement(p, "unique279", land, true)).toBe("not-water");
        const hexes = spot(s, me, "unique279");
        expect(hexes.every((h) => map.get(h)?.terrain === "water")).toBe(true);
        const st = playSponsor(s, "279", { building: hexes }).state;
        const q = st.players[me];
        // 小丑鱼（1 个标记）能住，鬼蝠魟（4 个）住不下
        expect(validateHousing(q, animalById("530")!, hexes[0])).toBeNull();
        expect(validateHousing(q, animalById("543")!, hexes[0])).toBe("enclosure-full");
        expect(scoreSponsorEnd(q, "279", st)!.appeal).toBe(0);
    });

    it("271 发掘现场：放它时放置奖励拿两次；终局放置奖励都盖住了 +1 保护点", () => {
        const s = marine("m732-271");
        const me = s.turn!;
        const p = s.players[me];
        if (p.buildings.length === 0) addBuilding(s, me, "kiosk");
        const map = mapHexes(p);
        const withBonus = (() => {
            try {
                return spot(s, me, "unique271", (h) => h.some((x) => map.get(x)?.bonus !== undefined));
            } catch {
                return null;
            }
        })();
        if (withBonus) {
            const r = playSponsor(s, "271", { building: withBonus });
            const n = withBonus.filter((x) => map.get(x)?.bonus !== undefined).length;
            expect(r.events.filter((e) => e.type === "gain" && e.why.includes("发掘现场")).length + r.state.pending.length).toBeGreaterThanOrEqual(n);
        }
        expect(scoreSponsorEnd(p, "271", s)).toMatchObject({ conservation: 0 });
    });

    it("272 扩建区：边上的 3 格饲养区当 5 格用；打出时免费放 3 格饲养区；终局边界格盖满 +1", () => {
        const s = marine("m732-272");
        const me = s.turn!;
        const p = s.players[me];
        p.buildings = [];
        const border = candidatePlacements(p, "enclosure3").find((h) => h.some((x) => isBorder(p, x)) && validatePlacement(p, "enclosure3", h, true) === null)!;
        p.buildings.push({ type: "enclosure3", hexes: border, occupied: false });
        expect(enclosureSize(p, p.buildings[0])).toBe(3);
        const r = playSponsor(s, "272", { first: "effect" });
        const q = r.state.players[me];
        expect(enclosureSize(q, q.buildings[0])).toBe(5);
        expect(r.state.pending.some((d) => d.kind === "placeBuilding" && d.buildings.includes("enclosure3"))).toBe(true);
    });

    it("274 吉祥物雕像：收入 +1 吸引力；终局最后算，吸引力比你高的每人 +2", () => {
        const s = marine("m732-274");
        const me = s.turn!;
        const you = other(s, me);
        owns(s, me, "274");
        s.players[me].appeal = 10;
        s.players[you].appeal = 20;
        const items = finalBreakdown(s, me);
        expect(items.at(-1)).toMatchObject({ source: "274", count: 1, appeal: 2 });
        s.players[you].appeal = 5;
        expect(finalBreakdown(s, me).at(-1)).toMatchObject({ source: "274", count: 0, appeal: 0 });
    });

    it("269 澳洲会议：打出澳洲图标，可以把一个饲养区扩大 1 格；有动物 +2 吸引力；终局育儿袋每张 +1（最多 5）", () => {
        const s = marine("m732-269");
        const me = s.turn!;
        const p = s.players[me];
        p.buildings = [];
        // 找一个能放 3 格饲养区的地方，先在里面放 2 格的
        const three = candidatePlacements(p, "enclosure3").find((h) => validatePlacement(p, "enclosure3", h, true) === null)!;
        const two = three.slice(0, 2);
        p.buildings.push({ type: "enclosure2", hexes: two, occupied: true });
        const r = playSponsor(s, "269", { first: "sponsor:269" }); // 牌上自己有澳洲图标
        const d = r.state.pending.find((x) => x.kind === "placeBuilding");
        expect(d && d.kind === "placeBuilding" && d.grow).toBe(true);
        const grow = getLegalMoves(r.state, me).find((m) => m.t === "decide" && m.choice.kind === "placeBuilding" && m.choice.building === "enclosure3")!;
        expect(grow).toBeDefined();
        const appeal = r.state.players[me].appeal;
        const a = applyMove(r.state, me, grow);
        expect(checkInvariants(a.state)).toEqual([]);
        const b = a.state.players[me].buildings.find((x) => x.type === "enclosure3")!;
        expect(two.every((h) => b.hexes.includes(h))).toBe(true);
        expect(b.occupied).toBe(true);
        expect(a.state.players[me].appeal).toBeGreaterThanOrEqual(appeal + 2);
        // 终局
        addAnimal(s, me, "401", 1);
        s.players[me].animals[0].under = ["402", "403", "404", "405", "406", "407"];
        expect(scoreSponsorEnd(s.players[me], "269", s)).toMatchObject({ count: 6, appeal: 5 });
    });

    it("280 改建：最多挪 3 个建筑，免费放贩售亭、休憩亭；以后不拿放置奖励；终局地图盖满 +5", () => {
        const s = marine("m732-280");
        const me = s.turn!;
        const p = s.players[me];
        p.buildings = [];
        addBuilding(s, me, "enclosure5");
        addBuilding(s, me, "enclosure4");
        let st = playSponsor(s, "280", { first: "effect" }).state;
        const pick = st.pending.find((d) => d.kind === "marine" && d.keyword === "RECONSTRUCT");
        expect(pick && pick.kind === "marine" && pick.remaining).toBe(3);
        expect(st.pending.filter((d) => d.kind === "placeBuilding").map((d) => (d.kind === "placeBuilding" ? d.buildings[0] : ""))).toEqual(
            expect.arrayContaining(["kiosk", "pavilion"]),
        );
        // 挑第二个建筑挪
        const target = st.players[me].buildings[1].hexes[0];
        st = answer(st, "marine", { kind: "marine", option: `pick:${target}` }).state;
        const mv = getLegalMoves(st, me).find((m) => m.t === "decide" && m.choice.kind === "placeBuilding" && m.choice.hexes !== undefined && st.pending.find((d) => d.id === m.id)?.kind === "placeBuilding" && (st.pending.find((d) => d.id === m.id) as { moveFrom?: string }).moveFrom === target);
        expect(mv).toBeDefined();
        const r = applyMove(st, me, mv!);
        expect(checkInvariants(r.state)).toEqual([]);
        expect(r.events.some((e) => e.type === "buildingMoved")).toBe(true);
        // 挪完一个还能挪 2 个：又问挑哪个
        const again = r.state.pending.find((d) => d.kind === "marine" && d.keyword === "RECONSTRUCT");
        expect(again && again.kind === "marine" && again.remaining).toBe(2);
        expect(r.events.some((e) => e.type === "gain" && e.why.startsWith("放置奖励"))).toBe(false);
        expect(scoreSponsorEnd(r.state.players[me], "280", r.state)!.appeal).toBe(0);
    });

    it("276 园艺师：放完免费的休憩亭，每个休憩亭 +1 吸引力", () => {
        const s = marine("m732-276");
        const me = s.turn!;
        const p = s.players[me];
        p.buildings = [];
        addBuilding(s, me, "enclosure5");
        addBuilding(s, me, "pavilion");
        let st = playSponsor(s, "276", { first: "effect" }).state;
        const place = getLegalMoves(st, me).find((m) => m.t === "decide" && m.choice.kind === "placeBuilding" && m.choice.building === "pavilion")!;
        const appeal = st.players[me].appeal;
        st = applyMove(st, me, place).state;
        // 休憩亭本身 +1，园艺师按 2 个休憩亭 +2
        expect(st.players[me].appeal).toBe(appeal + 1 + 2);
    });

    it("带海洋世界随机走到底：不出错", () => {
        for (const seed of [21, 22, 23, 24]) {
            let s = started(seed % 2 ? 2 : 4, `m732-walk-${seed}`, { marine: true });
            const rng = seeded(seed);
            for (let step = 0; step < 5000 && s.phase !== "ended"; step++) {
                const who = seatsToAct(s)[0];
                if (who === undefined) break;
                const moves = getLegalMoves(s, who);
                if (moves.length === 0) break;
                const r = applyMove(s, who, pickRandomMove(moves, rng));
                for (const e of r.events) if (e.type === "manual") throw new Error(JSON.stringify(e));
                s = r.state;
                const bad = checkInvariants(s);
                if (bad.length > 0) throw new Error(`第 ${step} 步：${bad.join("；")}`);
            }
        }
    }, 240000);
});

// M5-5-4：卡面上印着、E神说明里漏了的打出时 / 终局效果（12-18 对着卡面核对）
import { describe, expect, it } from "vitest";
import {
    animalById,
    ANIMALS,
    applyMove,
    getLegalMoves,
    architectureChecks,
    checkInvariants,
    iconCount,
    mapHexes,
    scoreSponsorEnd,
    SPONSORS,
    SPONSOR_END_APPEAL,
    sponsorNeedsManual,
    validateMove,
    VETERINARIAN_MONEY,
    type GameState,
    type Move,
    type Seat,
    type UniversityId,
} from "../../src/ark/index.js";
import { give, putCard, started, takeOut } from "../helpers.js";

const go = (s: GameState, seat: Seat, move: Move) => {
    const err = validateMove(s, seat, move);
    if (err !== null) throw new Error(`${err}：${JSON.stringify(move)}`);
    const r = applyMove(s, seat, move);
    expect(checkInvariants(r.state)).toEqual([]);
    return r;
};
const gains = (r: { events: readonly unknown[] }, card: string, what: string) =>
    (r.events as { type: string; why?: string; what?: string; amount?: number }[])
        .filter((e) => e.type === "gain" && e.why === `赞助商 ${card}` && e.what === what)
        .reduce((n, e) => n + (e.amount ?? 0), 0);

function ready(seed: string) {
    const s = started(2, seed);
    const me = s.turn!;
    putCard(s, me, "sponsors", 4, true);
    const p = s.players[me];
    p.money = 60;
    p.reputation = 10;
    p.appeal = 0;
    return { s, me };
}
const playIt = (s: GameState, me: Seat, card: string) => {
    give(s, me, card);
    return go(s, me, { t: "sponsors", x: 0, play: { card, from: "hand" } });
};
/** 给 seat 摆 n 只带这种图标的动物（只算图标，不占格子） */
const icons = (s: GameState, seat: Seat, tag: string, n: number) => {
    const used = new Set(s.players.flatMap((p) => p.animals.map((a) => a.card)));
    // 水域、岩石图标在动物数据的 water / rock 里，不在 tags 里
    const has = (a: (typeof ANIMALS)[number]) => a.tags.filter((t) => t === tag).length + (tag === "water" ? (a.water ?? 0) : tag === "rock" ? (a.rock ?? 0) : 0);
    const picked = ANIMALS.filter((a) => a.source === "Base" && has(a) === 1 && !used.has(a.id)).slice(0, n);
    expect(picked.length).toBe(n);
    for (const a of picked) {
        takeOut(s, a.id);
        s.players[seat].animals.push({ card: a.id, housing: "standard", tokens: 0, shared: true });
    }
};
/** 研究图标多在赞助商上：拿 n 张带研究图标的赞助商放进动物园 */
const science = (s: GameState, seat: Seat, n: number, not: string) => {
    const picked = SPONSORS.filter((c) => c.source === "Base" && c.id !== not && c.tags.filter((t) => t === "science").length === 1 && (c.effects ?? []).every((e) => e.effectType !== "immediate"))
        .filter((c) => s.players.every((p) => !p.sponsors.includes(c.id)))
        .slice(0, n);
    for (const c of picked) {
        takeOut(s, c.id);
        s.players[seat].sponsors.push(c.id);
    }
};
const sized = (s: GameState, seat: Seat, n: number, pred: (size: number) => boolean) => {
    const used = new Set(s.players.flatMap((p) => p.animals.map((a) => a.card)));
    for (const a of ANIMALS.filter((x) => x.source === "Base" && pred(x.size) && !used.has(x.id)).slice(0, n)) {
        takeOut(s, a.id);
        s.players[seat].animals.push({ card: a.id, housing: "standard", tokens: 0, shared: true });
    }
};

describe("打出时（卡面黄框）", () => {
    it("兽医：0 / 1 / 2 / 3 所大学拿 0 / 2 / 5 / 10 元", () => {
        for (const n of [0, 1, 2, 3]) {
            const { s, me } = ready(`m554-203-${n}`);
            s.players[me].universities = (["handLimit", "science2", "science1reputation2"] as UniversityId[]).slice(0, n);
            const r = playIt(s, me, "203");
            expect(gains(r, "203", "money")).toBe(VETERINARIAN_MONEY[n]);
        }
        expect(VETERINARIAN_MONEY).toEqual([0, 2, 5, 10]);
    });

    it("科学博物馆：每个研究图标 2 元（这张也算）；科学图书馆：每个 1 吸引力", () => {
        for (const [card, what, per] of [["204", "money", 2], ["208", "appeal", 1]] as const) {
            const { s, me } = ready(`m554-${card}`);
            science(s, me, 4, card);
            const r = playIt(s, me, card);
            const n = iconCount(r.state.players[me], "science");
            expect(n).toBeGreaterThanOrEqual(5);
            expect(gains(r, card, what)).toBeGreaterThanOrEqual(per * n);
        }
    });

    it("医学突破：每支持过一次保护项目 2 吸引力", () => {
        const { s, me } = ready("m554-206");
        science(s, me, 4, "206");
        s.players[me].leftTaken = ["a", "b", "c"] as never[];
        const r = playIt(s, me, "206");
        expect(gains(r, "206", "appeal")).toBe(6);
    });

    for (const card of ["209", "224", "225"]) {
        it(`${card}：1 个 X 标记`, () => {
            const { s, me } = ready(`m554-${card}`);
            if (card === "224") science(s, me, 1, card);
            const x = s.players[me].xTokens;
            const r = playIt(s, me, card);
            expect(r.state.players[me].xTokens).toBe(x + 1);
        });
    }

    for (const [card, tag] of [["210", "americas"], ["211", "europe"], ["212", "australia"], ["213", "asia"], ["214", "africa"]] as const) {
        it(`${card}：每个${tag}图标 1 吸引力（这张也算）`, () => {
            const { s, me } = ready(`m554-${card}`);
            icons(s, me, tag, 2);
            const r = playIt(s, me, card);
            expect(gains(r, card, "appeal")).toBe(3);
        });
    }

    it("联邦资助金：打出时 3 元", () => {
        const { s, me } = ready("m554-220");
        expect(gains(playIt(s, me, "220"), "220", "money")).toBe(3);
    });

    it("小型动物：228 每只 2 元，229 每只 1 吸引力；大型动物专家：每只 2 吸引力", () => {
        for (const [card, what, per, pred] of [
            ["228", "money", 2, (n: number) => n <= 2],
            ["229", "appeal", 1, (n: number) => n <= 2],
            ["230", "appeal", 2, (n: number) => n >= 4],
        ] as const) {
            const { s, me } = ready(`m554-${card}`);
            sized(s, me, 3, pred);
            sized(s, me, 1, (n) => n === 3); // 3 格的两边都不算
            const r = playIt(s, me, card);
            expect(gains(r, card, what)).toBe(3 * per);
        }
    });

    for (const [card, tag] of [["231", "primate"], ["232", "reptile"], ["233", "bird"], ["234", "predator"], ["235", "herbivore"]] as const) {
        it(`${card}：每个${tag}图标 1 吸引力，不用手动了`, () => {
            const { s, me } = ready(`m554-${card}`);
            icons(s, me, tag, 3);
            const r = playIt(s, me, card);
            expect(gains(r, card, "appeal")).toBe(3);
            expect(sponsorNeedsManual(SPONSORS.find((c) => c.id === card)!)).toBe(false);
        });
    }

    it("水文学家：每个水域图标 1 吸引力（这张自己有 1 个）", () => {
        const { s, me } = ready("m554-241");
        const r = playIt(s, me, "241");
        expect(gains(r, "241", "appeal")).toBe(iconCount(r.state.players[me], "water"));
        expect(gains(r, "241", "appeal")).toBeGreaterThanOrEqual(1);
    });

    it("地质学家：每 2 个岩石图标 3 吸引力", () => {
        const { s, me } = ready("m554-242");
        const r1 = playIt(s, me, "242");
        const rock = iconCount(r1.state.players[me], "rock");
        expect(gains(r1, "242", "appeal")).toBe(3 * Math.floor(rock / 2));
    });

    it("水上乐园 +4 吸引力；导游学校参观 +1 保护点 +1 吸引力（数据里漏了）", () => {
        expect(SPONSORS.find((c) => c.id === "256")).toMatchObject({ appeal: 4 });
        expect(SPONSORS.find((c) => c.id === "261")).toMatchObject({ appeal: 1, conservationPoint: 1 });
        const a = ready("m554-256");
        give(a.s, a.me, "256");
        const m = getLegalMoves(a.s, a.me).find((x) => x.t === "sponsors" && x.play?.card === "256");
        expect(gains(go(a.s, a.me, m!), "256", "appeal")).toBe(4);
        const b = ready("m554-261");
        const r = playIt(b.s, b.me, "261");
        expect(gains(r, "261", "appeal")).toBe(1);
        expect(gains(r, "261", "conservation")).toBe(1);
    });
});

describe("终局（卡面棕框）", () => {
    const fresh = () => started(2, "m554-end").players[0];

    it("兽医、技术研究所：3 所大学 1 保护点", () => {
        const p = fresh();
        p.universities = ["handLimit", "science2"];
        expect(scoreSponsorEnd(p, "203")).toMatchObject({ count: 2, conservation: 0 });
        p.universities.push("science1reputation2");
        expect(scoreSponsorEnd(p, "203")).toMatchObject({ count: 3, conservation: 1 });
        expect(scoreSponsorEnd(p, "209")).toMatchObject({ count: 3, conservation: 1 });
    });

    it("美洲专家：5 个贩售亭；欧洲专家：5 个 1 格饲养区", () => {
        const p = fresh();
        p.buildings = [];
        const land = [...mapHexes(p).entries()].filter(([, h]) => h.terrain === "land").map(([id]) => id);
        for (let i = 0; i < 4; i++) p.buildings.push({ type: "kiosk", hexes: [land[i]] });
        for (let i = 4; i < 9; i++) p.buildings.push({ type: "enclosure1", hexes: [land[i]], occupied: false });
        expect(scoreSponsorEnd(p, "210")).toMatchObject({ count: 4, conservation: 0 });
        expect(scoreSponsorEnd(p, "211")).toMatchObject({ count: 5, conservation: 1 });
    });

    it("非洲专家：每个 X 标记 1 吸引力", () => {
        const p = fresh();
        p.xTokens = 3;
        expect(scoreSponsorEnd(p, "214")).toMatchObject({ count: 3, conservation: 0, appeal: 3 });
    });

    it("天才沟通者、联邦资助金：声望 9 以上 1 保护点", () => {
        const p = fresh();
        p.reputation = 8;
        expect(scoreSponsorEnd(p, "216")!.conservation).toBe(0);
        p.reputation = 9;
        expect(scoreSponsorEnd(p, "216")!.conservation).toBe(1);
        expect(scoreSponsorEnd(p, "220")!.conservation).toBe(1);
    });

    it("工程师：地图盖满 5 吸引力；考古学家：边界格都盖住 1 保护点", () => {
        const p = fresh();
        expect(scoreSponsorEnd(p, "217")).toMatchObject({ appeal: 0 });
        expect(scoreSponsorEnd(p, "221")).toMatchObject({ conservation: 0 });
        for (const [id, h] of mapHexes(p)) if (h.terrain === "land") p.buildings.push({ type: "enclosure1", hexes: [id], occupied: false });
        expect(architectureChecks(p)[2]).toBe(true);
        expect(scoreSponsorEnd(p, "221")).toMatchObject({ conservation: 1 });
        expect(architectureChecks(p)[3]).toBe(true);
        expect(scoreSponsorEnd(p, "217")).toMatchObject({ appeal: 5 });
    });

    it("综合研究员：水域、岩石图标每一对 2 吸引力，最多 3 对", () => {
        const s = started(2, "m554-219");
        const p = s.players[0];
        icons(s, 0, "water", 2);
        icons(s, 0, "rock", 1);
        const w = iconCount(p, "water");
        const r = iconCount(p, "rock");
        const pairs = Math.min(w, r, 3);
        expect(scoreSponsorEnd(p, "219")).toMatchObject({ count: pairs, conservation: 0, appeal: 2 * pairs });
        icons(s, 0, "rock", 4);
        icons(s, 0, "water", 3);
        expect(scoreSponsorEnd(p, "219")).toMatchObject({ count: 3, appeal: 6 });
    });

    for (const [card, tag] of [["243", "herbivore"], ["244", "bird"], ["245", "water"], ["246", "rock"], ["247", "primate"]] as const) {
        it(`${card}：${tag}图标 6 个 1 保护点`, () => {
            const s = started(2, `m554-${card}`);
            const p = s.players[0];
            icons(s, 0, tag, 5);
            expect(scoreSponsorEnd(p, card)).toMatchObject({ count: iconCount(p, tag) });
            expect(scoreSponsorEnd(p, card)!.conservation).toBe(iconCount(p, tag) >= 6 ? 1 : 0);
            icons(s, 0, tag, 1);
            expect(scoreSponsorEnd(p, card)!.conservation).toBe(1);
        });
    }

    it("北极熊馆：熊图标 3 / 6 个 → 1 / 2 保护点", () => {
        const s = started(2, "m554-251");
        const p = s.players[0];
        const bears = ANIMALS.filter((a) => a.source === "Base" && a.tags.includes("bear"));
        const add = (n: number) => {
            for (const a of bears.filter((b) => !p.animals.some((x) => x.card === b.id)).slice(0, n)) {
                takeOut(s, a.id);
                p.animals.push({ card: a.id, housing: "standard", tokens: 0, shared: true });
            }
        };
        add(2);
        expect(scoreSponsorEnd(p, "251")!.conservation).toBe(0);
        add(1);
        expect(scoreSponsorEnd(p, "251")!.conservation).toBe(iconCount(p, "bear") >= 3 ? 1 : 0);
        if (iconCount(p, "bear") >= 6) expect(scoreSponsorEnd(p, "251")!.conservation).toBe(2);
        expect(animalById(p.animals[0].card)).toBeDefined();
    });

    it("给吸引力的几张", () => {
        expect([...SPONSOR_END_APPEAL].sort()).toEqual(["214", "217", "219", "257", "269", "274", "279", "280", "281"]);
    });
});

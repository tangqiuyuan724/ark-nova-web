// M5-5：终局计分卡 11 张、赞助商的终局效果 14 张
import { describe, expect, it } from "vitest";
import {
    ANIMALS,
    architectureChecks,
    emptyRegions,
    finalBreakdown,
    iconCount,
    isBorder,
    ALL_UNIVERSITIES,
    neighbors,
    mapHexes,
    rightHand,
    scoreFinalCard,
    scoreSponsorEnd,
    SPONSORS,
    tierPoints,
    type GameState,
    type Seat,
} from "../src/ark/index.js";
import { started, takeOut } from "./helpers.js";

/** 给 seat 摆几只满足条件的动物（不占饲养区，只算图标、大小） */
function animals(s: GameState, seat: Seat, n: number, pred: (a: (typeof ANIMALS)[number]) => boolean) {
    const used = new Set(s.players.flatMap((p) => p.animals.map((a) => a.card)));
    const picked = ANIMALS.filter((a) => a.source === "Base" && pred(a) && !used.has(a.id)).slice(0, n);
    expect(picked).toHaveLength(n);
    for (const a of picked) {
        takeOut(s, a.id);
        s.players[seat].animals.push({ card: a.id, housing: "standard", tokens: 0, shared: true });
    }
}
/** 把能建造的格子都盖上（1 格饲养区；except 的不盖） */
function coverAll(s: GameState, seat: Seat, except: (id: string) => boolean = () => false) {
    const p = s.players[seat];
    p.buildings = [];
    for (const [id, h] of mapHexes(p)) if (h.terrain === "land" && !except(id)) p.buildings.push({ type: "enclosure1", hexes: [id], occupied: false });
}
const CATS = ["bird", "predator", "reptile", "herbivore", "primate", "pet", "bear"];
/** 动物类目图标只有一个，而且是 t */
const cat = (t: string) => (a: (typeof ANIMALS)[number]) => {
    const c = a.tags.filter((x) => CATS.includes(x));
    return c.length === 1 && c[0] === t;
};
/** 大洲图标只有一个，而且是 t */
const cont = (t: string) => (a: (typeof ANIMALS)[number]) => {
    const c = a.tags.filter((x) => ["africa", "americas", "asia", "australia", "europe"].includes(x));
    return c.length === 1 && c[0] === t;
};

describe("终局计分卡", () => {
    it("档位：数到哪档拿哪档，每张最多 4", () => {
        expect(tierPoints("003", 2)).toBe(0);
        expect(tierPoints("003", 3)).toBe(1);
        expect(tierPoints("003", 6)).toBe(3);
        expect(tierPoints("003", 20)).toBe(4);
        expect(tierPoints("006", 24)).toBe(4);
    });

    it("001 大型动物园 / 002 小型动物园：按动物大小数", () => {
        const s = started(2, "fs-001");
        animals(s, 0, 3, (a) => a.size >= 4);
        animals(s, 0, 6, (a) => a.size <= 2);
        expect(scoreFinalCard(s, 0, "001")).toMatchObject({ count: 3, conservation: 3 });
        expect(scoreFinalCard(s, 0, "002")).toMatchObject({ count: 6, conservation: 2 });
    });

    it("003 研究、010 攀岩、011 水上：数图标（大学的研究图标也算）", () => {
        const s = started(2, "fs-003");
        const p = s.players[0];
        animals(s, 0, 3, (a) => (a.rock ?? 0) > 0);
        animals(s, 0, 2, (a) => (a.water ?? 0) > 0);
        const n = (tag: string) => iconCount(p, tag as never);
        expect(scoreFinalCard(s, 0, "010")).toMatchObject({ count: n("rock"), conservation: tierPoints("010", n("rock")) });
        expect(scoreFinalCard(s, 0, "011")).toMatchObject({ count: n("water"), conservation: tierPoints("011", n("water")) });
        const before = n("science");
        p.universities.push(ALL_UNIVERSITIES.find((u) => !p.universities.includes(u) && u !== "handLimit")!);
        expect(n("science")).toBeGreaterThan(before);
        expect(scoreFinalCard(s, 0, "003")).toMatchObject({ count: n("science"), conservation: tierPoints("003", n("science")) });
    });

    it("004 建筑动物园：四条", () => {
        const s = started(2, "fs-004");
        expect(scoreFinalCard(s, 0, "004")).toMatchObject({ conservation: 0, checks: [false, false, false, false] });
        coverAll(s, 0);
        expect(architectureChecks(s.players[0])).toEqual([true, true, true, true]);
        expect(scoreFinalCard(s, 0, "004")).toMatchObject({ count: 4, conservation: 4 });
        // 中间空一格（不在边上）：地图没盖满，边界格还是盖满的
        const p = s.players[0];
        const inner = [...mapHexes(p)].find(([id, h]) => h.terrain === "land" && !isBorder(p, id))![0];
        coverAll(s, 0, (id) => id === inner);
        expect(architectureChecks(p).slice(2)).toEqual([true, false]);
    });

    it("005 保护、007 人气、008 赞助：数次数、声望、赞助商牌", () => {
        const s = started(2, "fs-005");
        const p = s.players[0];
        p.leftTaken = [0, 1, 2, 3];
        p.reputation = 9;
        const sp = SPONSORS.filter((c) => c.source === "Base").slice(0, 5).map((c) => c.id);
        for (const id of sp) takeOut(s, id);
        p.sponsors = sp;
        expect(scoreFinalCard(s, 0, "005")).toMatchObject({ count: 4, conservation: 3 });
        expect(scoreFinalCard(s, 0, "007")).toMatchObject({ count: 9, conservation: 2 });
        expect(scoreFinalCard(s, 0, "008")).toMatchObject({ count: 5, conservation: 2 });
    });

    it("006 自然主义：空着的能建造的格子（开局的建筑盖的不算）", () => {
        const s = started(2, "fs-006");
        const p = s.players[0];
        const land = [...mapHexes(p).values()].filter((h) => h.terrain === "land").length;
        const covered = new Set(p.buildings.flatMap((b) => b.hexes)).size;
        expect(scoreFinalCard(s, 0, "006")).toMatchObject({ count: land - covered, conservation: 4 });
        coverAll(s, 0);
        expect(scoreFinalCard(s, 0, "006")).toMatchObject({ count: 0, conservation: 0 });
    });

    it("009 多样物种：每种动物类目比右手边的人多 +1，最多 4", () => {
        const s = started(2, "fs-009");
        const me = s.turnOrder[1];
        expect(rightHand(s, me)).toBe(s.turnOrder[0]);
        animals(s, me, 1, cat("bird"));
        animals(s, me, 1, cat("primate"));
        animals(s, me, 1, cat("reptile"));
        animals(s, rightHand(s, me), 2, cat("reptile"));
        expect(scoreFinalCard(s, me, "009")).toMatchObject({ count: 2, conservation: 2 });
    });
});

describe("赞助商的终局效果", () => {
    it("201：研究图标 3 / 6 个 → 1 / 2", () => {
        const s = started(2, "fs-201");
        const p = s.players[0];
        p.universities = ["science2"];
        expect(scoreSponsorEnd(p, "201")).toMatchObject({ count: 2, conservation: 0 });
        p.universities = ["science2", "science1reputation2"];
        expect(scoreSponsorEnd(p, "201")).toMatchObject({ count: 3, conservation: 1 });
        const sci = SPONSORS.filter((c) => c.source === "Base" && c.tags.includes("science" as never)).slice(0, 3).map((c) => c.id);
        for (const id of sci) takeOut(s, id);
        p.sponsors = sci;
        expect(scoreSponsorEnd(p, "201")!.conservation).toBe(2);
    });

    it("215 / 218：支持过 5 次；225 / 226：5 种大洲（伙伴动物园也算）", () => {
        const s = started(2, "fs-215");
        const p = s.players[0];
        p.leftTaken = [0, 1, 2, 3];
        expect(scoreSponsorEnd(p, "215")!.conservation).toBe(0);
        p.leftTaken.push(4);
        expect(scoreSponsorEnd(p, "218")!.conservation).toBe(1);
        p.partnerZoos = ["africa", "americas", "asia", "australia"];
        expect(scoreSponsorEnd(p, "225")!.conservation).toBe(0);
        animals(s, 0, 1, cont("europe"));
        expect(scoreSponsorEnd(p, "226")!).toMatchObject({ count: 5, conservation: 1 });
    });

    it("208 / 261：5 种动物类目", () => {
        const s = started(2, "fs-208");
        for (const t of ["bird", "primate", "reptile", "predator"]) animals(s, 0, 1, cat(t));
        expect(scoreSponsorEnd(s.players[0], "208")!.conservation).toBe(0);
        animals(s, 0, 1, cat("herbivore"));
        expect(scoreSponsorEnd(s.players[0], "261")!).toMatchObject({ count: 5, conservation: 1 });
    });

    it("241 / 242：所有水域 / 岩石都相连；257 侧门：地图盖满 +5 吸引力", () => {
        const s = started(2, "fs-241");
        const p = s.players[0];
        p.buildings = [];
        expect(scoreSponsorEnd(p, "241")!.conservation).toBe(0);
        expect(scoreSponsorEnd(p, "257")!.appeal).toBe(0);
        coverAll(s, 0);
        expect(scoreSponsorEnd(p, "241")!.conservation).toBe(1);
        expect(scoreSponsorEnd(p, "242")!.conservation).toBe(1);
        expect(scoreSponsorEnd(p, "257")).toMatchObject({ conservation: 0, appeal: 5 });
    });

    it("258 / 259 / 264：每 2 个孤立的格子 1 保护点；盖满了就没有孤立的", () => {
        const s = started(2, "fs-258");
        const p = s.players[0];
        p.buildings = [];
        const map = [...mapHexes(p).values()];
        const water = map.filter((h) => h.terrain === "water").length;
        const rock = map.filter((h) => h.terrain === "rock").length;
        const bonus = map.filter((h) => h.bonus !== undefined).length;
        expect(scoreSponsorEnd(p, "258")).toMatchObject({ count: water, conservation: Math.floor(water / 2) });
        expect(scoreSponsorEnd(p, "259")).toMatchObject({ count: rock, conservation: Math.floor(rock / 2) });
        expect(scoreSponsorEnd(p, "264")).toMatchObject({ count: bonus, conservation: Math.floor(bonus / 2) });
        coverAll(s, 0);
        expect(scoreSponsorEnd(p, "258")!.conservation).toBe(0);
        expect(scoreSponsorEnd(p, "264")!.conservation).toBe(0); // 盖住的放置奖励格不算孤立
        // 只盖一格放置奖励格、别的都空着：那格不算孤立（12-18 01:59）
        const map2 = [...mapHexes(p)];
        const bonusHex = map2.find(([, h]) => h.bonus !== undefined && h.terrain === "land")![0];
        p.buildings = [{ type: "enclosure1", hexes: [bonusHex], occupied: false }];
        const isolatedBonus = map2.filter(([id, h]) => h.bonus !== undefined && id !== bonusHex && !neighbors(id).includes(bonusHex)).length;
        expect(scoreSponsorEnd(p, "264")!.count).toBe(isolatedBonus);
    });

    it("260：空着的能建造的格子连成的每一片，每 6 格 1 保护点", () => {
        const s = started(2, "fs-260");
        const p = s.players[0];
        coverAll(s, 0);
        expect(emptyRegions(p)).toEqual([]);
        // 空出 7 格连在一起的一片
        const land = [...mapHexes(p)].filter(([, h]) => h.terrain === "land").map(([id]) => id);
        const start = land[Math.floor(land.length / 2)];
        const region = new Set([start]);
        while (region.size < 7) {
            const next = land.find((id) => !region.has(id) && [...region].some((r) => neighbors(r).includes(id)));
            region.add(next!);
        }
        coverAll(s, 0, (id) => region.has(id));
        expect(emptyRegions(p)).toEqual([7]);
        expect(scoreSponsorEnd(p, "260")!.conservation).toBe(1);
    });
});

describe("一个人的明细", () => {
    it("终局计分卡在前，赞助商按打出的先后；没有终局效果的赞助商不列", () => {
        const s = started(2, "fs-all");
        const p = s.players[0];
        for (const id of ["205", "201", "258"]) takeOut(s, id);
        p.sponsors = ["205", "201", "258"];
        expect(finalBreakdown(s, 0).map((i) => i.source)).toEqual([...p.finalScoring, "201", "258"]);
    });
});

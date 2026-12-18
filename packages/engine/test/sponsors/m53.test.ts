// M5-3：改规则的赞助商（16 张）
import { describe, expect, it } from "vitest";
import {
    eventsForViewer,
    HIDDEN,
    animalById,
    animalCost,
    clone,
    PROJECTS,
    projectById,
    ANIMALS,
    applyMove,
    archaeologistOptions,
    candidatePlacements,
    checkInvariants,
    engineerExtra,
    getLegalMoves,
    meetsConditions,
    playedIcons,
    taskStrength,
    validateMove,
    validatePlacement,
    type GameState,
    type Move,
    type Seat,
} from "../../src/ark/index.js";
import { give, putCard, started, takeOut } from "../helpers.js";
import { animalMove, playAnimal } from "../abilities/play.js";

const go = (s: GameState, seat: Seat, move: Move) => {
    const err = validateMove(s, seat, move);
    if (err !== null) throw new Error(`${err}：${JSON.stringify(move)}`);
    const r = applyMove(s, seat, move);
    expect(checkInvariants(r.state)).toEqual([]);
    return r;
};
const other = (s: GameState): Seat => ((s.turn! + 1) % s.players.length) as Seat;
const owns = (s: GameState, seat: number, ...ids: string[]) => ids.forEach((id) => (takeOut(s, id), s.players[seat].sponsors.push(id)));
const pendingOf = (s: GameState, kind: string) => s.pending.filter((d) => d.kind === kind);
const base = (pred: (a: (typeof ANIMALS)[number]) => boolean) => ANIMALS.find((a) => a.source === "Base" && pred(a))!;

describe("便宜、少条件、标了哪种", () => {
    it("小型 / 大型动物专家：便宜 3 / 4 元", () => {
        const s = started(2, "m53-cost");
        const p = s.players[s.turn!];
        const small = base((a) => a.size <= 2 && a.price >= 5);
        const large = base((a) => a.size >= 4 && a.price >= 5);
        const [c1, c2] = [animalCost(p, small, "hand"), animalCost(p, large, "hand")];
        owns(s, s.turn!, "229", "230");
        expect(animalCost(p, small, "hand")).toBe(c1 - 3);
        expect(animalCost(p, large, "hand")).toBe(c2 - 4);
    });

    it("世界动物园协会大型动物计划：大型动物少 1 个条件也能打；小型的不行", () => {
        const s = started(2, "m53-263");
        const me = s.turn!;
        const large = base((a) => a.size >= 4 && (a.requirements ?? []).filter((r) => r !== "animalsII" && r !== "Partner Zoo").length === 1);
        expect(meetsConditions(s, me, large, true)).toBe(false);
        owns(s, me, "263");
        expect(meetsConditions(s, me, large, true)).toBe(true);
        const small = base((a) => a.size <= 2 && (a.requirements ?? []).filter((r) => r !== "animalsII" && r !== "Partner Zoo").length === 1);
        expect(meetsConditions(s, me, small, true)).toBe(false);
    });

    it("世界动物园协会特别任务：打出时标小型，从牌库翻到第一张小型动物进手牌；之后不能打大型，打小型 +2 吸引力", () => {
        const s = started(2, "m53-227");
        const me = s.turn!;
        putCard(s, me, "sponsors", 4, true);
        s.players[me].money = 50;
        s.players[me].reputation = 8; // 打出条件：声望 6
        give(s, me, "227");
        const r = go(s, me, { t: "sponsors", x: 0, play: { card: "227", from: "hand" } });
        const d = pendingOf(r.state, "wazaSize")[0];
        expect(d).toBeDefined();
        const hand = r.state.players[me].hand.length;
        const t = go(r.state, me, { t: "decide", id: d.id, choice: { kind: "wazaSize", size: "small" } });
        const p = t.state.players[me];
        expect(p.wazaSize).toBe("small");
        expect(p.hand.length).toBe(hand + 1);
        expect(animalById(p.hand.at(-1)!)!.size).toBeLessThanOrEqual(2);
        expect(meetsConditions(t.state, me, base((a) => a.size >= 4 && !(a.requirements ?? []).length), true)).toBe(false);
        // 翻过的不是小型动物的进弃牌堆；翻了哪几张只有自己看得到（12-18 13:23）
        const look = t.events.find((e) => e.type === "lookedAtCards");
        expect(look?.type === "lookedAtCards" && look.privateTo).toBe(me);
        const skipped = look?.type === "lookedAtCards" ? look.cards.slice(0, -1) : [];
        if (skipped.length > 0) expect(t.state.board.discard.slice(-skipped.length)).toEqual(skipped);
        for (const c of skipped) expect(t.state.board.deck).not.toContain(c);
        const other = ((me + 1) % 2) as 0 | 1;
        const seen = eventsForViewer(t.events, other).find((e) => e.type === "lookedAtCards");
        expect(seen?.type === "lookedAtCards" && seen.cards.every((c) => c === HIDDEN)).toBe(true);
    });
});

describe("盖格子", () => {
    it("综合研究员：能盖岩石、水；动物的岩石、水要求不管了", () => {
        const s = started(2, "m53-219");
        const me = s.turn!;
        const p = s.players[me];
        const before = candidatePlacements(p, "enclosure1").length;
        owns(s, me, "219");
        expect(candidatePlacements(p, "enclosure1").length).toBeGreaterThan(before);
        const water = [...candidatePlacements(p, "enclosure1")].find((h) => validatePlacement(p, "enclosure1", h, true) === null && !candidatePlacements({ ...p, sponsors: [] }, "enclosure1").some((x) => x[0] === h[0]));
        expect(water).toBeDefined();
    });

    it("水文学家：每盖 1 格挨着水的 1 元", () => {
        const s = started(2, "m53-241");
        const me = s.turn!;
        putCard(s, me, "build", 4);
        s.players[me].money = 50;
        owns(s, me, "241");
        const moves = getLegalMoves(s, me).filter((m) => m.t === "build");
        let saw = false;
        for (const m of moves.slice(0, 80)) {
            const r = applyMove(s, me, m);
            const g = r.events.find((e) => e.type === "gain" && e.why === "赞助商 241");
            if (g) saw = true;
        }
        expect(saw).toBe(true);
    });

    it("工程师：建造 I 能多造 1 个一样的（不占强度、照常付钱）；特殊饲养区、别的重复不行", () => {
        const s = started(2, "m53-217");
        const me = s.turn!;
        const p = s.players[me];
        expect(engineerExtra(p, [{ building: "kiosk", hexes: [] }, { building: "kiosk", hexes: [] }])).toBe("bad");
        owns(s, me, "217");
        expect(engineerExtra(p, [{ building: "pavilion", hexes: [] }, { building: "pavilion", hexes: [] }])).toBe("pavilion");
        expect(engineerExtra(p, [{ building: "pettingZoo", hexes: [] }, { building: "pettingZoo", hexes: [] }])).toBe("bad");
        // 建造 I 强度 1：造 2 个休憩亭
        putCard(s, me, "build", 0);
        p.money = 50;
        const singles = getLegalMoves(s, me).filter((m): m is Extract<Move, { t: "build" }> => m.t === "build" && m.builds[0].building === "pavilion");
        let ok = false;
        for (const a of singles) {
            for (const b of singles) {
                if (a.builds[0].hexes[0] === b.builds[0].hexes[0]) continue;
                const mv: Move = { t: "build", x: 0, builds: [a.builds[0], b.builds[0]] };
                if (validateMove(s, me, mv) === null) {
                    const r = go(s, me, mv);
                    expect(r.state.players[me].buildings.filter((x) => x.type === "pavilion")).toHaveLength(2);
                    expect(r.state.players[me].money).toBe(50 - 4);
                    ok = true;
                    break;
                }
            }
            if (ok) break;
        }
        expect(ok).toBe(true);
    });

    it("考古学家：盖到地图边上格子的放置奖励，再拿一个没盖住的（挑一种）", () => {
        const s = started(2, "m53-221");
        const me = s.turn!;
        putCard(s, me, "build", 4, true);
        s.players[me].money = 50;
        owns(s, me, "221");
        expect(archaeologistOptions(s.players[me]).length).toBeGreaterThan(0);
        const m = getLegalMoves(s, me).find((x) => x.t === "build" && applyMove(s, me, x).state.pending.some((d) => d.kind === "archaeologist"));
        expect(m).toBeDefined();
        const r = go(s, me, m!);
        const d = pendingOf(r.state, "archaeologist")[0];
        if (d.kind !== "archaeologist") throw new Error();
        const t = go(r.state, me, { t: "decide", id: d.id, choice: { kind: "archaeologist", bonus: d.options[0] } });
        expect(t.events).toContainEqual(expect.objectContaining({ why: "赞助商 221" }));
    });
});

describe("协会、保护项目", () => {
    it("兽医：保护项目只要强度 4", () => {
        const s = started(2, "m53-203");
        const me = s.turn!;
        expect(taskStrength(s, me, "project")).toBe(5);
        owns(s, me, "203");
        expect(taskStrength(s, me, "project")).toBe(4);
    });

    it("全球繁育计划 / 育种计划：支持基础项目时 1 个标记当 1 个图标，用了少一个；普通项目不能用", () => {
        const s = started(2, "m53-215");
        const me = s.turn!;
        putCard(s, me, "association", 4);
        owns(s, me, "215");
        s.players[me].sponsorTokens = { "215": 2 };
        const proj = s.board.baseProjects[0];
        // 找一档差 1 个图标的
        const support = (slot: number, wildcard?: string) => ({ card: proj.card, from: "board" as const, slot, token: 0, ...(wildcard ? { wildcard } : {}) });
        const mv = (slot: number, wildcard?: string): Move => ({ t: "association", x: 0, tasks: [{ task: "project", support: support(slot, wildcard) }] });
        // 摆几只那种图标的动物，直到有一档正好差 1 个
        const tag = projectById(proj.card)!.tag;
        const donors = ANIMALS.filter((a) => a.tags.includes(tag as never));
        let slot: number | undefined;
        for (const d of donors.slice(0, 8)) {
            slot = [0, 1, 2].find((i) => validateMove(s, me, mv(i)) === "condition-not-met-project" && validateMove(s, me, mv(i, "215")) === null);
            if (slot !== undefined) break;
            takeOut(s, d.id);
            s.players[me].animals.push({ card: d.id, housing: "standard", tokens: 0, shared: true });
        }
        expect(slot).toBeDefined();
        if (slot === undefined) return;
        const r = go(s, me, mv(slot, "215"));
        expect(r.state.players[me].sponsorTokens).toEqual({ "215": 1 });
        expect(validateMove(s, me, mv(slot, "218"))).toBe("wrong-choice"); // 没有 218
    });

    it("迁徙记录：放归野外项目能支持第二次；每次 +1 保护点", () => {
        const s = started(2, "m53-224");
        const me = s.turn!;
        const p = s.players[me];
        putCard(s, me, "association", 4);
        p.workers = { active: 4, lying: 0, onBoard: 0 };
        p.money = 100;
        owns(s, me, "224");
        const rel = PROJECTS.find((c) => c.type === "Release")!;
        give(s, me, rel.id);
        // 两只能放归的动物
        const fit = ANIMALS.filter((a) => a.source === "Base" && a.tags.includes(rel.tag as never));
        for (const a of fit) {
            takeOut(s, a.id);
            p.animals.push({ card: a.id, housing: "standard", tokens: 0, shared: true });
        }
        const supports = (st: GameState) =>
            getLegalMoves(st, me).filter((m): m is Extract<Move, { t: "association" }> => m.t === "association" && m.tasks.length === 1 && m.tasks[0].task === "project" && m.tasks[0].support.card === rel.id);
        const first = supports(s)[0];
        expect(first).toBeDefined();
        const r = go(s, me, first);
        expect(r.events).toContainEqual(expect.objectContaining({ type: "gain", why: "赞助商 224" }));
        // 下一回合再支持一次（同一个人）
        const t = clone(r.state);
        t.turn = me;
        t.acted = false;
        t.pending = [];
        putCard(t, me, "association", 4);
        expect(supports(t).length).toBeGreaterThan(0);
        // 没有迁徙记录不行
        const u = clone(t);
        u.players[me].sponsors = u.players[me].sponsors.filter((c) => c !== "224");
        expect(supports(u)).toHaveLength(0);
    });

    it("检疫实验室：毒液对他无效", () => {
        const s0 = started(2, "m53-225");
        const v = other(s0);
        s0.players[v].appeal = 9;
        owns(s0, v, "225");
        const r = playAnimal(s0, "449");
        expect(r.state.players[v].actionSlots.some((c) => c.venom)).toBe(false);
    });
});

describe("打出时", () => {
    const playIt = (seed: string, id: string, setup?: (s: GameState, me: Seat) => void) => {
        const s = started(2, seed);
        const me = s.turn!;
        putCard(s, me, "sponsors", 4, true);
        s.players[me].money = 50;
        s.players[me].reputation = 10;
        setup?.(s, me);
        give(s, me, id);
        return { me, r: go(s, me, { t: "sponsors", x: 0, play: { card: id, from: "hand" } }) };
    };
    it("综合研究员：动物园里每个水域、岩石要求 2 元", () => {
        const a = ANIMALS.find((x) => x.source === "Base" && (x.water ?? 0) + (x.rock ?? 0) >= 2)!;
        const { r } = playIt("m53-219p", "219", (s, me) => {
            takeOut(s, a.id);
            s.players[me].animals.push({ card: a.id, housing: "standard", tokens: 0, shared: true });
        });
        const g = r.events.find((e) => e.type === "gain" && e.why === "赞助商 219");
        expect(g).toMatchObject({ amount: 2 * ((a.water ?? 0) + (a.rock ?? 0)) });
    });
    it("世界动物园协会大型动物计划：可以免费放 1 个 5 格饲养区", () => {
        const { r, me } = playIt("m53-263p", "263");
        expect(r.state.pending.find((d) => d.seat === me && d.kind === "placeBuilding")).toMatchObject({ buildings: ["enclosure5"] });
    });
});

describe("世界动物园协会小型动物计划、探险家", () => {
    it("小型动物计划：这次只打了小型动物，做完问一次从手牌再打 1 只小型动物", () => {
        const s = started(2, "m53-228");
        const me = s.turn!;
        owns(s, me, "228");
        const small = ANIMALS.filter((a) => a.source === "Base" && a.size <= 2 && !(a.requirements ?? []).length && !(a.abilities ?? []).length);
        const first = small[0].id;
        give(s, me, small[1].id);
        const r = go(s, me, animalMove(s, first));
        const d = pendingOf(r.state, "playAnimal")[0];
        expect(d).toMatchObject({ waza: true, remaining: 1 });
        // 能打的都是手牌里的小型动物
        for (const m of getLegalMoves(r.state, me)) {
            if (m.t === "decide" && m.id === d.id && m.choice.kind === "playAnimal" && m.choice.play) {
                expect(m.choice.play.from).toBe("hand");
                expect(animalById(m.choice.play.card)!.size).toBeLessThanOrEqual(2);
            }
        }
    });

    it("探险家：打出时每种大洲 / 类目图标 2 元；之后拿到新的那种 +1 吸引力、2 元", () => {
        const s = started(2, "m53-262");
        const me = s.turn!;
        owns(s, me, "262");
        const a = base((x) => !(x.requirements ?? []).length && playedIcons(x.id).some((t) => ["africa", "americas", "asia", "australia", "europe"].includes(t)));
        const r = playAnimal(s, a.id);
        expect(r.events.filter((e) => e.type === "gain" && e.why === "赞助商 262" && e.what === "appeal").length).toBe(1);
    });
});

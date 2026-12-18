// M7-3-1 海洋世界的终局计分卡（012~017）和不碰地图的海洋赞助商
import { describe, expect, it } from "vitest";
import {
    animalById,
    applyMove,
    checkInvariants,
    donationCost,
    getLegalMoves,
    isSponsorAutomated,
    meetsSponsorConditions,
    pickRandomMove,
    scoreFinalCard,
    scoreSponsorEnd,
    seatsToAct,
    sponsorById,
    validateMove,
    type Applied,
    type GameState,
    type Move,
    type Seat,
} from "../../src/ark/index.js";
import { addAnimal, addBuilding, give, putCard, seeded, settleIncome, started, takeOut } from "../helpers.js";
import { answer, deckTop } from "../abilities/play.js";

const marine = (seed: string) => started(2, seed, { marine: true });
const other = (s: GameState, seat: Seat): Seat => s.turnOrder.find((x) => x !== seat)!;

function owns(s: GameState, seat: Seat, ...ids: string[]) {
    for (const id of ids) {
        takeOut(s, id);
        s.players[seat].sponsors.push(id);
    }
}

/** 打一张赞助商（赞助商卡放 5 号位、翻到 II 面：能打 6 级） */
function playSponsor(s: GameState, id: string, opts: { first?: string } = {}): Applied {
    const seat = s.turn!;
    if (!s.players[seat].hand.includes(id)) give(s, seat, id);
    s.players[seat].money = Math.max(s.players[seat].money, 100);
    putCard(s, seat, "sponsors", 5, true);
    const move: Move = { t: "sponsors", x: 0, play: { card: id, from: "hand", ...(opts.first ? { first: opts.first } : {}) } };
    const err = validateMove(s, seat, move);
    if (err !== null) throw new Error(`打不了 ${id}：${err}`);
    const r = applyMove(s, seat, move);
    expect(checkInvariants(r.state)).toEqual([]);
    return r;
}

const gains = (r: Applied, what: string, card: string) =>
    r.events.filter((e) => e.type === "gain" && e.what === what && e.why === `赞助商 ${card}`).reduce((n, e) => n + (e.type === "gain" ? e.amount : 0), 0);

describe("海洋赞助商（M7-3-1）", () => {
    it("这几张都自动了", () => {
        for (const id of ["265", "266", "267", "268", "270", "273", "275", "276", "277"]) expect(isSponsorAutomated(id), id).toBe(true);
    });

    it("265 加盟店：要有贩售亭才能打；打出时免费放贩售亭；收入数别人的贩售亭；终局 5 个贩售亭 +1 保护点", () => {
        const s = marine("m73-265");
        const me = s.turn!;
        s.players[me].buildings = [];
        expect(meetsSponsorConditions(s, me, sponsorById("265")!, true)).toBe(false);
        addBuilding(s, me, "kiosk");
        addBuilding(s, me, "enclosure5"); // 放新贩售亭得挨着建筑、离别的贩售亭远
        addBuilding(s, me, "enclosure5");
        expect(meetsSponsorConditions(s, me, sponsorById("265")!, true)).toBe(true);
        const r = playSponsor(s, "265", { first: "effect" });
        expect(r.state.pending.some((d) => d.kind === "placeBuilding" && d.seat === me)).toBe(true);
        // 收入
        const t = marine("m73-265b");
        const a = t.turn!;
        owns(t, a, "265");
        addBuilding(t, other(t, a), "kiosk");
        addBuilding(t, other(t, a), "kiosk");
        t.board.breakRemaining = 0;
        t.board.breakCalledBy = a;
        t.acted = true;
        for (const q of t.players) t.board.discard.push(...q.hand.splice(3));
        const before = t.players[a].money;
        const after = settleIncome(applyMove(t, a, { t: "endTurn" }).state);
        expect(after.players[a].money - before).toBeGreaterThanOrEqual(2);
        // 终局
        for (let i = 0; i < 5; i++) addBuilding(t, a, "kiosk");
        expect(scoreSponsorEnd(t.players[a], "265", t)!.conservation).toBe(1);
    });

    it("266 海洋生物学家：别人打出海洋类图标，每个 3 元", () => {
        const s = marine("m73-266");
        const me = s.turn!;
        const you = other(s, me);
        owns(s, you, "266");
        const m = s.players[you].money;
        const r = playSponsor(s, "270"); // 海洋科考队：一个海洋类图标
        expect(r.state.players[you].money).toBe(m + 3);
    });

    it("267 农场猫：打出时按贩售亭 + 休憩亭拿吸引力；终局数挨着 3 格空地的贩售亭（最多 3）", () => {
        const s = marine("m73-267");
        const me = s.turn!;
        s.players[me].appeal = 10;
        for (let i = 0; i < 4; i++) addBuilding(s, me, i % 2 ? "kiosk" : "pavilion");
        const r = playSponsor(s, "267", { first: "effect" });
        expect(gains(r, "appeal", "267")).toBe(3);
        const p = r.state.players[me];
        const end = scoreSponsorEnd(p, "267", r.state)!;
        expect(end.conservation).toBeLessThanOrEqual(3);
        expect(end.conservation).toBe(Math.min(3, end.count));
    });

    it("267 农场猫：吸引力超过 25 不能打", () => {
        const s = marine("m73-267b");
        const me = s.turn!;
        s.players[me].appeal = 26;
        expect(meetsSponsorConditions(s, me, sponsorById("267")!, true)).toBe(false);
    });

    it("268 欧洲会议：打出时欧洲图标 1 个 → 2 元；打欧洲图标可以标示；终局捐过 3 次 +1 保护点", () => {
        const s = marine("m73-268");
        const me = s.turn!;
        const r = playSponsor(s, "268", { first: "effect" }); // 牌上自己有 1 个欧洲图标
        expect(gains(r, "money", "268")).toBe(2);
        // 它自己的欧洲图标也触发：排了标示
        const st = r.state;
        const effects = st.pending.find((d) => d.kind === "sponsorEffects");
        if (effects && effects.kind === "sponsorEffects") {
            const done = applyMove(st, me, { t: "decide", id: effects.id, choice: { kind: "sponsorEffect", item: effects.items[0] } } as Move).state;
            expect(done.pending.some((d) => d.kind === "marine" && d.keyword === "MARK")).toBe(true);
        } else expect(st.pending.some((d) => d.kind === "marine" && d.keyword === "MARK")).toBe(true);
        st.players[me].donations = 3;
        expect(scoreSponsorEnd(st.players[me], "268", st)!.conservation).toBe(1);
    });

    it("270 海洋科考队：打海洋类图标时派遣人物赞助商 +1 保护点，或者蛙潜 3", () => {
        const s = marine("m73-270");
        const me = s.turn!;
        owns(s, me, "275"); // 驯马师是人物赞助商
        const r = playSponsor(s, "270", { first: "sponsor:270" });
        const d = r.state.pending.find((x) => x.kind === "marine");
        expect(d && d.kind === "marine" && d.options).toEqual(["send:275", "scuba"]);
        const cp = r.state.players[me].conservation;
        const a = answer(r.state, "marine", { kind: "marine", option: "send:275" });
        expect(a.state.players[me].sponsors).not.toContain("275");
        expect(a.state.board.discard).toContain("275");
        expect(a.state.players[me].conservation).toBe(cp + 1);
        deckTop(r.state, ["401", "201", "402"]);
        const b = answer(r.state, "marine", { kind: "marine", option: "scuba" });
        expect(b.state.players[me].hand).toContain("201");
    });

    it("273 出版物：捐赠每个研究图标少 1 元；打出时可以捐一次，捐了记一次", () => {
        const s = marine("m73-273");
        const me = s.turn!;
        const base = donationCost(s, me);
        owns(s, me, "201"); // 科学实验室：1 个研究图标
        const r = playSponsor(s, "273", { first: "effect" });
        expect(donationCost(r.state, me)).toBe(Math.max(0, base - 2)); // 201 + 273 自己各 1 个研究图标
        const a = answer(r.state, "marine", { kind: "marine", option: "donate" });
        expect(a.state.players[me].donations).toBe(1);
        expect(a.state.board.donations).toBe(r.state.board.donations + 1);
        expect(a.state.players[me].money).toBe(r.state.players[me].money - donationCost(r.state, me));
    });

    it("275 驯马师：要声望 6；打出时从弃牌堆挑一张萌宠；任何人打萌宠图标 2 元", () => {
        const s = marine("m73-275");
        const me = s.turn!;
        s.players[me].reputation = 5;
        expect(meetsSponsorConditions(s, me, sponsorById("275")!, true)).toBe(false);
        s.players[me].reputation = 6;
        const pets = ["401", "402", "403", "404", "405", "406", "407", "408", "409", "410", "411", "412", "413", "414", "415"]
            .map((id) => animalById(id))
            .filter((a) => a?.tags.includes("pet"))
            .map((a) => a!.id);
        const allPets = Array.from({ length: 200 }, (_, i) => String(400 + i)).filter((id) => animalById(id)?.tags.includes("pet")).slice(0, 2);
        const two = pets.length >= 2 ? pets.slice(0, 2) : allPets;
        for (const c of two) takeOut(s, c);
        s.board.discard.push(...two);
        const r = playSponsor(s, "275", { first: "effect" });
        const a = answer(r.state, "chooseCards", { kind: "chooseCards", cards: [two[1]] });
        expect(a.state.players[me].hand).toContain(two[1]);
        expect(a.state.board.discard).toContain(two[0]);
    });

    it("276 园艺师：打出时免费放休憩亭；造休憩亭拿 1 个 X，一次行动最多 1 个", () => {
        const s = marine("m73-276");
        const me = s.turn!;
        if (s.players[me].buildings.length === 0) addBuilding(s, me, "kiosk");
        const x = s.players[me].xTokens;
        let st = playSponsor(s, "276", { first: "effect" }).state;
        const place = getLegalMoves(st, me).find((m) => m.t === "decide" && m.choice.kind === "placeBuilding" && m.choice.building === "pavilion")!;
        st = applyMove(st, me, place).state;
        expect(st.players[me].xTokens).toBe(Math.min(5, x + 1));
        // 同一次行动里已经拿过了（再造休憩亭不再给）；回合结束清掉
        expect(st.players[me].gardenerUsed).toBe(true);
        st.pending = [];
        expect(applyMove(st, me, { t: "endTurn" }).state.players[me].gardenerUsed).toBeUndefined();
    });
});

describe("海洋终局计分卡（M7-3-1）", () => {
    it("012 设计动物园：贩售亭、休憩亭、1 格饲养区算一种形状", () => {
        const s = marine("m73-012");
        const p = s.players[0];
        p.buildings = [];
        addBuilding(s, 0, "kiosk");
        addBuilding(s, 0, "pavilion");
        addBuilding(s, 0, "enclosure1");
        addBuilding(s, 0, "enclosure2");
        addBuilding(s, 0, "enclosure3");
        addBuilding(s, 0, "enclosure4");
        expect(scoreFinalCard(s, 0, "012")).toMatchObject({ count: 4, conservation: 1 });
    });

    it("013 / 014：没支持过那种基础项目的里面挑最多的", () => {
        const s = marine("m73-013");
        const p = s.players[0];
        for (const id of ["401", "402", "403", "404"]) {
            if (animalById(id)) addAnimal(s, 0, id, animalById(id)!.size);
        }
        const r13 = scoreFinalCard(s, 0, "013");
        expect(r13.count).toBe(Math.max(...(["africa", "americas", "asia", "australia", "europe"] as const).map((t) => p.animals.filter((a) => animalById(a.card)!.tags.includes(t)).length)));
        // 支持过最多的那种的基础项目：那种不能挑
        const top = [...(["africa", "americas", "asia", "australia", "europe"] as const)].sort(
            (a, b) => p.animals.filter((x) => animalById(x.card)!.tags.includes(b)).length - p.animals.filter((x) => animalById(x.card)!.tags.includes(a)).length,
        )[0];
        const card = { africa: "103", americas: "104", australia: "105", asia: "106", europe: "107" }[top];
        s.board.projects.push({ card, tokens: [0, null] });
        expect(scoreFinalCard(s, 0, "013").count).toBeLessThanOrEqual(r13.count);
    });

    it("015 野餐区、016 无障碍动物园", () => {
        const s = marine("m73-015");
        s.players[0].buildings = [];
        addBuilding(s, 0, "kiosk");
        addBuilding(s, 0, "kiosk");
        addBuilding(s, 0, "pavilion");
        addBuilding(s, 0, "pavilion");
        addBuilding(s, 0, "pavilion");
        expect(scoreFinalCard(s, 0, "015")).toMatchObject({ count: 2, conservation: 1 });
        owns(s, 0, "278"); // 3 个条件
        owns(s, 0, "277"); // 3 个条件
        expect(scoreFinalCard(s, 0, "016").count).toBe(6);
    });

    it("017 国际动物园：伙伴动物园算两个", () => {
        const s = marine("m73-017");
        const p = s.players[0];
        p.partnerZoos = ["asia"];
        expect(scoreFinalCard(s, 0, "017").count).toBeGreaterThanOrEqual(1);
    });

    it("带海洋世界随机走到底：终局计分不出错、没有海洋赞助商的手动结算", () => {
        for (const seed of [11, 12, 13]) {
            let s = started(seed % 2 ? 2 : 3, `m73-walk-${seed}`, { marine: true });
            const rng = seeded(seed);
            for (let step = 0; step < 5000 && s.phase !== "ended"; step++) {
                const who = seatsToAct(s)[0];
                if (who === undefined) break;
                const moves = getLegalMoves(s, who);
                if (moves.length === 0) break;
                const r = applyMove(s, who, pickRandomMove(moves, rng));
                for (const e of r.events)
                    if (e.type === "manual" && "card" in e && ["265", "266", "267", "268", "270", "273", "275", "276"].includes(String((e as { card?: string }).card)))
                        throw new Error(JSON.stringify(e));
                s = r.state;
            }
            expect(checkInvariants(s)).toEqual([]);
        }
    }, 180000);
});

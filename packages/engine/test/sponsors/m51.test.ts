// M5-1：赞助商效果的框架；收入类 10 张；"任何人的动物园打出图标"7 张；牌上的标记
import { describe, expect, it } from "vitest";
import {
    ANIMALS,
    applyMove,
    checkInvariants,
    isSponsorAutomated,
    playedIcons,
    sideEntranceIncome,
    sponsorById,
    sponsorManualTypes,
    sponsorshipMoney,
    validateMove,
    type GameState,
    type Move,
    type Seat,
} from "../../src/ark/index.js";
import { give, putCard, started, takeOut } from "../helpers.js";
import { playAnimal } from "../abilities/play.js";

const go = (s: GameState, seat: Seat, move: Move) => {
    const err = validateMove(s, seat, move);
    if (err !== null) throw new Error(`${err}：${JSON.stringify(move)}`);
    const r = applyMove(s, seat, move);
    expect(checkInvariants(r.state)).toEqual([]);
    return r;
};
const other = (s: GameState): Seat => ((s.turn! + 1) % s.players.length) as Seat;

/** 直接把赞助商牌放到某人面前（测试搭场面用） */
function owns(s: GameState, seat: number, ...ids: string[]) {
    for (const id of ids) {
        takeOut(s, id);
        s.players[seat].sponsors.push(id);
    }
}

/** 2 人局，先手叫了休息、做过主行动，手牌都 ≤ 3 */
function breakReady(seed: string): GameState {
    const s = started(2, seed);
    s.board.breakRemaining = 0;
    s.board.breakCalledBy = s.turn;
    s.acted = true;
    for (const q of s.players) s.board.discard.push(...q.hand.splice(3));
    return s;
}

describe("哪些效果自动了", () => {
    it("收入类、任何人动物园的那几张全自动；科学实验室还有打出时、终局没做；空的效果格不算", () => {
        for (const id of ["206", "209", "220", "231", "232", "233", "234", "235", "236", "237", "238", "239", "240", "251"]) expect(isSponsorAutomated(id)).toBe(true);
        expect(sponsorManualTypes(sponsorById("201")!)).toEqual(["immediate", "endgame"]);
        expect(sponsorManualTypes(sponsorById("208")!)).toEqual(["endgame"]); // 208 的"打出时"是空的
        expect(sponsorManualTypes(sponsorById("257")!)).toEqual(["endgame"]); // 侧门的"打出时"是放建筑
    });

    it("赞助（231）打出时不再排手动结算（以前会）", () => {
        const s = started(2, "m51-231");
        const me = s.turn!;
        putCard(s, me, "sponsors", 2);
        s.players[me].money = 50;
        owns(s, me, "236"); // 打出条件要 1 个灵长图标：灵长类专家牌上有
        give(s, me, "231");
        const r = go(s, me, { t: "sponsors", x: 0, play: { card: "231", from: "hand" } });
        expect(r.state.pending.filter((d) => d.kind === "manual")).toEqual([]);
    });
});

describe("收入（休息第 ⑤ 步）", () => {
    it("医学突破 +1 保护点、科技研究所 1 个 X 标记、联邦拨款 3 元，都不排手动", () => {
        const s = breakReady("m51-income");
        const seat = s.turn!;
        owns(s, seat, "206", "209", "220");
        const p = s.players[seat];
        const [money, cp, x] = [p.money, p.conservation, p.xTokens];
        const r = go(s, seat, { t: "endTurn" });
        const q = r.state.players[seat];
        expect(q.conservation).toBe(cp + 1);
        expect(q.xTokens).toBe(Math.min(5, x + 1));
        expect(q.money).toBe(money + 5 + 3); // 吸引力 0 → 5 元
        expect(r.state.pending.filter((d) => d.kind === "manual")).toEqual([]);
    });

    it("赞助：图标 1/3/5 个 → 3/6/9 元", () => {
        expect([0, 1, 2, 3, 4, 5, 9].map(sponsorshipMoney)).toEqual([0, 3, 3, 6, 6, 9, 9]);
        const s = breakReady("m51-sponsorship");
        const seat = s.turn!;
        owns(s, seat, "236"); // 灵长类专家本身有 1 个灵长图标
        owns(s, seat, "231");
        const money = s.players[seat].money;
        const r = go(s, seat, { t: "endTurn" });
        expect(r.state.players[seat].money).toBe(money + 5 + 3);
    });

    it("侧门：挨着它的每个建筑 2 元，空的标准饲养区不算", () => {
        const s = breakReady("m51-gate");
        const seat = s.turn!;
        const p = s.players[seat];
        owns(s, seat, "257");
        p.buildings.push({ type: "unique257", hexes: ["1,3", "2,3"] });
        // 开局的贩售亭在 0,3（挨着 1,3），空的 3 格饲养区在 0,4（挨着 1,3）
        expect(sideEntranceIncome(p)).toBe(2);
        p.buildings.find((b) => b.hexes.includes("0,4"))!.occupied = true;
        expect(sideEntranceIncome(p)).toBe(4);
        const money = p.money;
        const r = go(s, seat, { t: "endTurn" });
        expect(r.state.players[seat].money).toBe(money + 5 + 4 + 2); // 贩售亭也多了 2 元：挨着有动物的饲养区、侧门（独特建筑）
    });

    it("科学实验室：休息里排一个「从牌库或声望范围拿 1 张」，拿完才往下走", () => {
        const s = breakReady("m51-201");
        const seat = s.turn!;
        owns(s, seat, "201");
        const r = go(s, seat, { t: "endTurn" });
        const d = r.state.pending.find((x) => x.kind === "drawCards");
        expect(d).toMatchObject({ seat, remaining: 1, thenDiscard: 0 });
        expect(r.state.phase).toBe("break");
        const hand = r.state.players[seat].hand.length;
        const t = go(r.state, seat, { t: "decide", id: d!.id, choice: { kind: "drawCards", deck: 1, slots: [] } });
        expect(t.state.players[seat].hand.length).toBe(hand + 1);
        expect(t.state.phase).toBe("actions");
        // 201 的"打出时"、终局还没自动：收入没排手动
        expect(r.state.pending.filter((x) => x.kind === "manual")).toEqual([]);
    });
});

describe("任何人的动物园打出图标（M5-1）", () => {
    it("图标：上边那一行，加上动物牌的岩石、水要求", () => {
        expect(playedIcons("223")).toEqual(["science", "science"]);
        const platypus = playedIcons("449");
        expect(platypus).toContain("australia");
    });

    it("灵长类专家：别人打灵长动物，主人拿 3 元（在别人的回合里）；自己打也拿", () => {
        const s0 = started(2, "m51-any");
        const me = s0.turn!;
        const v = other(s0);
        owns(s0, v, "236");
        const before = s0.players[v].money;
        // 找一只灵长动物打出去（没有打出条件的）
        const primate = ANIMALS.find((a) => a.source === "Base" && a.tags.includes("primate") && !(a.requirements ?? []).length)!.id;
        const r = playAnimal(s0, primate);
        const n = playedIcons(primate).filter((t) => t === "primate").length;
        expect(r.state.players[v].money).toBe(before + 3 * n);
        expect(r.events).toContainEqual(expect.objectContaining({ type: "gain", seat: v, why: "赞助商 236" }));
        // 自己也有一张：自己打也拿
        const s1 = started(2, "m51-any-own");
        const me1 = s1.turn!;
        owns(s1, me1, "236");
        const m1 = s1.players[me1].money;
        const r1 = playAnimal(s1, primate);
        const cost = m1 - r1.state.players[me1].money; // 付了钱、又拿了 3
        expect(r1.events.filter((e) => e.type === "gain" && e.why === "赞助商 236")).toHaveLength(1);
        expect(cost).toBeLessThan(m1);
        expect(me).not.toBe(v);
    });

    it("科学图书馆：打出科学研究所（2 个研究图标）自己也算，4 元", () => {
        const s = started(2, "m51-208");
        const me = s.turn!;
        putCard(s, me, "sponsors", 2);
        s.players[me].money = 50;
        owns(s, me, "208");
        give(s, me, "223");
        const money = s.players[me].money;
        const r = go(s, me, { t: "sponsors", x: 0, play: { card: "223", from: "hand" } });
        expect(r.state.players[me].money).toBe(money + 4);
    });
});

describe("牌上的标记", () => {
    it("繁育合作 2 个、霍加狓马厩 3 个", () => {
        const s = started(2, "m51-tokens");
        const me = s.turn!;
        putCard(s, me, "sponsors", 4, true);
        s.players[me].money = 50;
        s.players[me].partnerZoos.push("africa", "asia");
        give(s, me, "215");
        const r = go(s, me, { t: "sponsors", x: 0, play: { card: "215", from: "hand" } });
        expect(r.state.players[me].sponsorTokens).toEqual({ "215": 2 });
    });
});

// M5-7-1：观测塔进先后那一排；休息收入点先后；推广牌 281 游戏厅、282 推销团队；按钮上的具体效果（preview）
import { describe, expect, it } from "vitest";
import {
    ANIMALS,
    animalPlayItems,
    applyMove,
    checkInvariants,
    finalBreakdown,
    incomeItems,
    previewIncomeItem,
    previewPlayItem,
    sponsorPlayItems,
    sponsorById,
    validateMove,
    type GameState,
    type Move,
    type Seat,
} from "../../src/ark/index.js";
import { give, putCard, settleIncome, started, takeOut } from "../helpers.js";

const go = (s: GameState, seat: Seat, move: Move) => {
    const err = validateMove(s, seat, move);
    if (err !== null) throw new Error(`${err}：${JSON.stringify(move)}`);
    const r = applyMove(s, seat, move);
    expect(checkInvariants(r.state)).toEqual([]);
    return r;
};

function owns(s: GameState, seat: number, ...ids: string[]) {
    for (const id of ids) {
        takeOut(s, id);
        s.players[seat].sponsors.push(id);
    }
}

function breakReady(seed: string, opts = {}): GameState {
    const s = started(2, seed, opts);
    s.board.breakRemaining = 0;
    s.board.breakCalledBy = s.turn;
    s.acted = true;
    for (const q of s.players) s.board.discard.push(...q.hand.splice(3));
    return s;
}

describe("观测塔的 +2 吸引力在先后那一排里（12-18 12:15）", () => {
    const small = ANIMALS.find((a) => a.source === "Base" && a.size === 1 && !(a.requirements ?? []).length && !a.rock && !a.water && a.canBeInStandardEnclosure !== false && (a.appeal ?? 0) > 0)!;

    it("住进挨着塔的标准饲养区才有 tower 这一样；可以排在最前面", () => {
        const s = started(2, "m571-tower", { map: "m1" });
        const me = s.turn!;
        const p = s.players[me];
        p.buildings.push({ type: "enclosure1", hexes: ["1,1"], occupied: false }, { type: "enclosure1", hexes: ["5,-2"], occupied: false });
        expect(animalPlayItems(s, me, small, "1,1")).toContain("tower");
        expect(animalPlayItems(s, me, small, "5,-2")).not.toContain("tower");
        expect(animalPlayItems(s, me, small)).not.toContain("tower");
        give(s, me, small.id);
        p.money = 50;
        putCard(s, me, "animals", 1);
        const items = animalPlayItems(s, me, small, "1,1");
        const order = ["tower", ...items.filter((i) => i !== "tower")];
        const r = go(s, me, { t: "animals", x: 0, play: { card: small.id, from: "hand", at: "1,1", order } });
        const gains = r.events.filter((e) => e.type === "gain" && e.what === "appeal");
        expect(gains[0]).toMatchObject({ why: "观测塔", amount: 2 });
        expect(previewPlayItem(s, me, small.id, "tower").gains).toMatchObject([{ what: "appeal", amount: 2 }]);
    });
});

describe("休息收入好几样时点先后（12-18 12:18）", () => {
    it("钱、地图左边紫色的格子、带收入的赞助商排成一个决定；点一样结算一样，剩一样自动结算", () => {
        const s = breakReady("m571-income");
        const me = s.turn!;
        owns(s, me, "220");
        s.players[me].leftTaken = [2]; // 地图 A 左边第 3 格：5 元（紫色）
        expect(incomeItems(s, me)).toEqual(["money", "left:2", "sponsor:220"]);
        const money = s.players[me].money;
        const r = go(s, me, { t: "endTurn" });
        const d = r.state.pending.find((x) => x.kind === "incomeEffects" && x.seat === me)!;
        expect(d).toMatchObject({ items: ["money", "left:2", "sponsor:220"] });
        expect(previewIncomeItem(r.state, me, "sponsor:220").gains).toMatchObject([{ seat: me, what: "money", amount: 3 }]);
        const t = go(r.state, me, { t: "decide", id: d.id, choice: { kind: "incomeEffect", item: "sponsor:220" } });
        expect(t.state.players[me].money).toBe(money + 3);
        const rest = t.state.pending.find((x) => x.kind === "incomeEffects" && x.seat === me)!;
        expect(rest).toMatchObject({ items: ["money", "left:2"] });
        const u = settleIncome(t.state);
        expect(u.players[me].money).toBe(money + 3 + 5 + 5);
        expect(u.phase).toBe("actions");
    });

    it("只有钱一样的不问", () => {
        const s = breakReady("m571-income-one");
        const me = s.turn!;
        expect(incomeItems(s, me)).toEqual(["money"]);
        const r = go(s, me, { t: "endTurn" });
        expect(r.state.pending.filter((x) => x.kind === "incomeEffects" && x.seat === me)).toEqual([]);
    });
});

describe("推广牌：281 游戏厅", () => {
    it("收入：吸引力每 10 点 1 元", () => {
        const s = breakReady("m571-arcade", { promo: true });
        const me = s.turn!;
        owns(s, me, "281");
        s.players[me].appeal = 34;
        expect(previewIncomeItem(s, me, "sponsor:281").gains).toMatchObject([{ what: "money", amount: 3 }]);
    });

    it("终局：吸引力比你少的每个人 +2 吸引力，排在最前面", () => {
        const s = started(3, "m571-arcade-end", { promo: true });
        const me = s.turn!;
        owns(s, me, "281");
        s.players.forEach((q, i) => (q.appeal = i === me ? 30 : i === (me + 1) % 3 ? 10 : 40));
        const items = finalBreakdown(s, me);
        expect(items[0]).toMatchObject({ source: "281", count: 1, appeal: 2 });
    });
});

describe("推广牌：282 推销团队", () => {
    it("打出时：从牌库翻到第一张人物赞助商进手牌，前面的弃掉；它自己也是人物赞助商，自己的触发在先后那一排里", () => {
        const s = started(2, "m571-promo", { promo: true });
        const me = s.turn!;
        const p = s.players[me];
        give(s, me, "282");
        p.money = 50;
        putCard(s, me, "sponsors", 4);
        expect(sponsorById("201")!.type).not.toBe("HUMAN");
        for (const id of ["425", "201", "202"]) takeOut(s, id);
        s.board.deck.unshift("425", "201", "202");
        const items = sponsorPlayItems(s, me, sponsorById("282")!);
        expect(items).toEqual(["effect", "sponsor:282"]);
        expect(previewPlayItem(s, me, "282", "sponsor:282").gains).toMatchObject([
            { what: "money", amount: 2 },
            { what: "appeal", amount: 1 },
        ]);
        const money = p.money;
        const r = go(s, me, { t: "sponsors", x: 0, play: { card: "282", from: "hand" } });
        const q = r.state.players[me];
        expect(q.hand).toContain("202");
        expect(r.state.board.discard.slice(-2)).toEqual(["425", "201"]);
        expect(q.money).toBe(money + 2);
    });

    it("别人打出人物赞助商：主人马上 +2 元 +1 吸引力", () => {
        const s = started(2, "m571-promo-other", { promo: true });
        const me = s.turn!;
        const other = ((me + 1) % 2) as Seat;
        owns(s, other, "282");
        give(s, me, "217"); // 工程师：人物赞助商，没有条件
        s.players[me].money = 50;
        putCard(s, me, "sponsors", 4);
        const [money, appeal] = [s.players[other].money, s.players[other].appeal];
        const r = go(s, me, { t: "sponsors", x: 0, play: { card: "217", from: "hand" } });
        expect(r.state.players[other].money).toBe(money + 2);
        expect(r.state.players[other].appeal).toBe(appeal + 1);
    });
});

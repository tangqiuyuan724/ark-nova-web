// M4-5：偷窃、毒液、缠绕、催眠；毒液、缠绕标记；收入和能力的先后自己挑（12-17 22:46）
import { describe, expect, it } from "vitest";
import {
    applyMove,
    checkInvariants,
    eventsForViewer,
    getLegalMoves,
    HIDDEN,
    seatsToAct,
    strengthOf,
    toPlayerView,
    validateMove,
    validateUndo,
    type GameState,
    type AnimalPlay,
    type Move,
    type Seat,
} from "../../src/ark/index.js";
import { addAnimal, putCard, started } from "../helpers.js";
import { animalMove, playAnimal } from "./play.js";

const go = (s: GameState, seat: Seat, move: Move) => {
    const err = validateMove(s, seat, move);
    if (err !== null) throw new Error(`${err}：${JSON.stringify(move)}`);
    const r = applyMove(s, seat, move);
    expect(checkInvariants(r.state)).toEqual([]);
    return r;
};
const other = (s: GameState): Seat => ((s.turn! + 1) % s.players.length) as Seat;
const pendingOf = (s: GameState, kind: string) => s.pending.filter((d) => d.kind === kind);

describe("毒液", () => {
    it("鸭嘴兽（毒液 1）：吸引力比你高（不算鸭嘴兽自己加的 4）、到 5 的人，最左边 1 张卡放毒液；比你低、不到 5 的不放", () => {
        const s = started(3, "venom");
        const me = s.turn!;
        const [a, b] = [((me + 1) % 3) as Seat, ((me + 2) % 3) as Seat];
        s.players[me].appeal = 5; // 加上鸭嘴兽是 9
        s.players[a].appeal = 7; // 比 5 高：受影响
        s.players[b].appeal = 4; // 不到 5：不受影响
        const r = playAnimal(s, "449");
        expect(r.state.players[a].actionSlots[0].venom).toBe(true);
        expect(r.state.players[a].actionSlots.filter((c) => c.venom)).toHaveLength(1);
        expect(r.state.players[b].actionSlots.some((c) => c.venom)).toBe(false);
        expect(r.events).toContainEqual(expect.objectContaining({ type: "tokensPlaced", seat: a, kind: "venom", cards: [r.state.players[a].actionSlots[0].type] }));
    });

    it("身上有毒液：用那张卡做行动就拿掉、不用付钱；没用就回合结束付 2 元；付不起不能结束回合；拿 X 标记也算；休息拿掉", () => {
        const s = started(2, "venom-pay");
        const seat = s.turn!;
        const p = s.players[seat];
        p.actionSlots[0].venom = true;
        const venomCard = p.actionSlots[0].type;
        // 用那张卡（X 标记行动）：拿掉，不付
        const x = go(s, seat, { t: "xToken", card: venomCard }).state;
        expect(x.players[seat].actionSlots.some((c) => c.venom)).toBe(false);
        const money = x.players[seat].money;
        expect(go(x, seat, { t: "endTurn" }).state.players[seat].money).toBe(money);
        // 用别的卡：要付 2 元
        const cardsAt = p.actionSlots.findIndex((c) => c.type === "cards");
        if (cardsAt === 0) p.actionSlots.push(p.actionSlots.shift()!); // 卡牌卡不要在毒液那格
        p.actionSlots[0].venom = true;
        const t = go(s, seat, { t: "cards", x: 0 }).state;
        const settled = t.pending.length ? t : t;
        if (settled.pending.length === 0) {
            const before = settled.players[seat].money;
            const r = go(settled, seat, { t: "endTurn" });
            expect(r.state.players[seat].money).toBe(before - 2);
            expect(r.events).toContainEqual({ type: "venomPaid", seat, amount: 2 });
            // 付不起
            settled.players[seat].money = 1;
            expect(validateMove(settled, seat, { t: "endTurn" })).toBe("venom-unpaid");
        }
    });
});

describe("毒液付不起", () => {
    it("做完行动钱不到 2 元：结束不了回合，但还是轮到他（能撤销）；随机电脑的候选避开这种行动", () => {
        const s0 = started(2, "venom-stuck");
        const me = s0.turn!;
        const v = other(s0);
        s0.players[v].appeal = 9;
        let s = playAnimal(s0, "449").state;
        s = go(s, me, { t: "endTurn" }).state;
        s.players[v].money = 1;
        const venomCard = s.players[v].actionSlots.find((c) => c.venom)!.type;
        // 候选里没有做完就卡住的行动
        for (const m of getLegalMoves(s, v)) {
            const after = applyMove(s, v, m).state;
            if (after.pending.length === 0) expect(validateMove(after, v, { t: "endTurn" })).not.toBe("venom-unpaid");
        }
        const other2 = s.players[v].actionSlots.find((c) => !c.venom && c.type === "cards") ? "cards" : null;
        if (other2 && venomCard !== "cards") {
            const stuck = go(s, v, { t: "cards", x: 0 }).state;
            if (stuck.pending.length === 0) {
                expect(validateMove(stuck, v, { t: "endTurn" })).toBe("venom-unpaid");
                expect(seatsToAct(stuck)).toContain(v);
            }
        }
    });
});

describe("缠绕", () => {
    it("印度岩蟒：吸引力、保护点都比你高的人最右边 2 张卡放缠绕；只高一样的 1 张", () => {
        const s = started(3, "constrict");
        const me = s.turn!;
        const [a, b] = [((me + 1) % 3) as Seat, ((me + 2) % 3) as Seat];
        addAnimal(s, me, "487", 1); // 两个爬行图标
        addAnimal(s, me, "473", 1);
        s.players[me].appeal = 2;
        s.players[me].conservation = 1;
        s.players[a].appeal = 8;
        s.players[a].conservation = 3; // 两样都高
        s.players[b].appeal = 8;
        s.players[b].conservation = 0; // 只高吸引力
        const r = playAnimal(s, "474");
        expect(r.state.players[a].actionSlots.map((c) => !!c.constriction)).toEqual([false, false, false, true, true]);
        expect(r.state.players[b].actionSlots.map((c) => !!c.constriction)).toEqual([false, false, false, false, true]);
    });

    it("用有缠绕的卡强度 −2；到了 1、2 号位不花 X 标记做不了；用完拿掉", () => {
        const s = started(2, "constrict-use");
        const seat = s.turn!;
        putCard(s, seat, "cards", 1);
        s.players[seat].actionSlots[1].constriction = true;
        s.players[seat].xTokens = 2;
        expect(strengthOf(s, seat, "cards", 0)).toBe(0);
        expect(validateMove(s, seat, { t: "cards", x: 0 })).toBe("too-weak");
        expect(getLegalMoves(s, seat).some((m) => m.t === "cards")).toBe(false);
        const r = go(s, seat, { t: "cards", x: 1 });
        expect(r.events).toContainEqual(expect.objectContaining({ type: "action", card: "cards", strength: 1 }));
        expect(r.state.players[seat].actionSlots.some((c) => c.constriction)).toBe(false);
    });

    it("倍数标记做两次：两次都 −2，做完才拿掉缠绕", () => {
        const s = started(2, "constrict-mult");
        const seat = s.turn!;
        putCard(s, seat, "cards", 4);
        const c = s.players[seat].actionSlots[4];
        c.constriction = true;
        c.multipliers = 1;
        const r = go(s, seat, { t: "cards", x: 0 });
        expect(r.events).toContainEqual(expect.objectContaining({ type: "action", card: "cards", strength: 3 }));
        expect(r.state.players[seat].actionSlots[4].constriction).toBe(true);
        // 第一次抽完要弃的先弃
        let st = r.state;
        for (const d of st.pending.filter((x) => x.kind === "discardCards")) st = go(st, seat, getLegalMoves(st, seat).find((m) => m.t === "decide" && m.id === d.id)!).state;
        const r2 = go(st, seat, { t: "cards", x: 0 });
        expect(r2.events).toContainEqual(expect.objectContaining({ type: "action", card: "cards", strength: 3 }));
        expect(r2.state.players[seat].actionSlots.some((x) => x.constriction)).toBe(false);
    });
});

describe("偷窃", () => {
    it("巴巴利猕猴（偷窃 1）：吸引力最高的人在你的回合里选；你要等他选完才能结束回合；钱够、有牌两样都能选", () => {
        const s = started(2, "pilfer");
        const me = s.turn!;
        const v = other(s);
        s.players[me].partnerZoos.push("africa");
        s.players[v].appeal = 9;
        s.players[v].money = 10;
        const r = playAnimal(s, "456");
        const d = pendingOf(r.state, "pilfer");
        expect(d).toMatchObject([{ seat: v, thief: me }]);
        expect(seatsToAct(r.state)).toContain(v);
        expect(validateMove(r.state, me, { t: "endTurn" })).toBe("decision-pending");
        const choices = getLegalMoves(r.state, v).filter((m) => m.t === "decide");
        expect(choices.map((m) => (m.t === "decide" && m.choice.kind === "pilfer" ? m.choice.give : null)).sort()).toEqual(["card", "money"]);
        const money = r.state.players[me].money;
        const paid = go(r.state, v, { t: "decide", id: d[0].id, choice: { kind: "pilfer", give: "money" } }).state;
        expect(paid.players[me].money).toBe(money + 5);
        expect(paid.players[v].money).toBe(5);
        expect(validateMove(paid, me, { t: "endTurn" })).toBeNull();
    });

    it("给牌：随机抽 1 张给小偷；只有两个当事人看得到是哪张；这一步撤销不了", () => {
        const s = started(3, "pilfer-card");
        const me = s.turn!;
        const v = ((me + 1) % 3) as Seat;
        const third = ((me + 2) % 3) as Seat;
        s.players[me].partnerZoos.push("africa");
        s.players[v].appeal = 9;
        s.players[v].money = 0; // 钱不够：只能给牌
        const r = playAnimal(s, "456");
        const d = pendingOf(r.state, "pilfer")[0];
        expect(validateMove(r.state, v, { t: "decide", id: d.id, choice: { kind: "pilfer", give: "money" } })).toBe("wrong-choice");
        const hand = r.state.players[v].hand.length;
        const t = go(r.state, v, { t: "decide", id: d.id, choice: { kind: "pilfer", give: "card" } });
        expect(t.state.players[v].hand).toHaveLength(hand - 1);
        const e = t.events.find((x) => x.type === "pilfered")!;
        expect(e).toMatchObject({ from: v, to: me });
        expect(eventsForViewer(t.events, third).find((x) => x.type === "pilfered")).toMatchObject({ card: HIDDEN });
        expect(eventsForViewer(t.events, me).find((x) => x.type === "pilfered")).not.toMatchObject({ card: HIDDEN });
        expect(validateUndo(t.state, v, { seat: v, events: t.events })).toBe("reveals-info");
        // 视图里也看不到被偷的那个人的决定内容之外的东西
        expect(toPlayerView(t.state, third).players[me].hand.every((c) => c === HIDDEN)).toBe(true);
    });

    it("没手牌只能给钱，钱不到 5 就全给；吸引力不到 5、最高的是自己都没效果；并列时你挑", () => {
        const s = started(3, "pilfer-edge");
        const me = s.turn!;
        const [a, b] = [((me + 1) % 3) as Seat, ((me + 2) % 3) as Seat];
        s.players[me].partnerZoos.push("africa");
        s.players[a].appeal = 9;
        s.players[b].appeal = 9; // 并列
        const r = playAnimal(s, "456");
        const pick = pendingOf(r.state, "pickPlayer");
        expect(pick).toMatchObject([{ seat: me, options: [a, b].sort(), purpose: "pilfer" }]);
        r.state.board.discard.push(...r.state.players[b].hand.splice(0)); // 没手牌（牌放进弃牌堆，牌数不变）
        r.state.players[b].money = 3;
        const t = go(r.state, me, { t: "decide", id: pick[0].id, choice: { kind: "pickPlayer", seat: b } }).state;
        const d = pendingOf(t, "pilfer")[0];
        expect(d.seat).toBe(b);
        const done = go(t, b, { t: "decide", id: d.id, choice: { kind: "pilfer", give: "money" } }).state;
        expect(done.players[b].money).toBe(0);

        const low = started(2, "pilfer-low");
        low.players[low.turn!].partnerZoos.push("africa");
        low.players[other(low)].appeal = 4;
        expect(pendingOf(playAnimal(low, "456").state, "pilfer")).toEqual([]);
        const self = started(2, "pilfer-self");
        self.players[self.turn!].partnerZoos.push("africa");
        self.players[self.turn!].appeal = 20;
        self.players[other(self)].appeal = 8;
        expect(pendingOf(playAnimal(self, "456").state, "pilfer")).toEqual([]);
    });

    it("日本猕猴（偷窃 2）：吸引力最高的、保护点最高的各偷一次（同一个人就偷两次）", () => {
        const s = started(2, "pilfer2");
        const me = s.turn!;
        const v = other(s);
        s.players[me].partnerZoos.push("asia"); // 亚洲图标
        s.players[v].appeal = 9;
        s.players[v].conservation = 2;
        const r = playAnimal(s, "458");
        expect(pendingOf(r.state, "pilfer")).toHaveLength(2);
    });
});

describe("催眠", () => {
    it("极北蝰（催眠 3）：行动做完以后，用吸引力最高那个人 1~3 号位上一张卡做行动；他的那一面、我的 X；做完他那张卡挪到他的 1 号位", () => {
        const s = started(2, "hypnosis");
        const me = s.turn!;
        const v = other(s);
        s.players[me].partnerZoos.push("europe");
        s.players[v].appeal = 9;
        // 对象的卡牌卡在 3 号位、翻到 II 面；我的是 I 面
        putCard(s, v, "cards", 2, true);
        const r = playAnimal(s, "485");
        const d = pendingOf(r.state, "hypnosis");
        expect(d).toMatchObject([{ seat: me, target: v, slots: 3 }]);
        // 对象 4、5 号位的卡不行
        const far = r.state.players[v].actionSlots[3].type;
        const farMove = (far === "build" ? { t: "build", x: 0, builds: [], hypnosis: true } : { t: far, x: 0, hypnosis: true }) as Move;
        expect(validateMove(r.state, me, farMove)).not.toBeNull();
        const legal = getLegalMoves(r.state, me);
        expect(legal.some((m) => m.t === "cards" && m.hypnosis)).toBe(true);
        expect(legal.every((m) => m.t === "decide" || ("hypnosis" in m && m.hypnosis))).toBe(true);
        const t = go(r.state, me, { t: "cards", x: 0, hypnosis: true, draw: { deck: 1, slots: [] } });
        expect(t.events).toContainEqual(expect.objectContaining({ type: "action", card: "cards", strength: 3 }));
        expect(t.events).toContainEqual({ type: "hypnotized", seat: me, target: v, card: "cards" });
        expect(t.state.players[v].actionSlots[0].type).toBe("cards");
        expect(pendingOf(t.state, "hypnosis")).toEqual([]);
    });

    it("可以不做；对象卡上的缠绕对你一样 −2，用完拿掉", () => {
        const s = started(2, "hypnosis-skip");
        const me = s.turn!;
        const v = other(s);
        s.players[me].partnerZoos.push("europe");
        s.players[v].appeal = 9;
        putCard(s, v, "cards", 2);
        s.players[v].actionSlots[2].constriction = true;
        const r = playAnimal(s, "485");
        const d = pendingOf(r.state, "hypnosis")[0];
        const skip = go(r.state, me, { t: "decide", id: d.id, choice: { kind: "hypnosis" } }).state;
        expect(validateMove(skip, me, { t: "endTurn" })).toBeNull();
        const t = go(r.state, me, { t: "cards", x: 0, hypnosis: true });
        expect(t.events).toContainEqual(expect.objectContaining({ type: "action", card: "cards", strength: 1 }));
        expect(t.state.players[v].actionSlots.some((c) => c.constriction)).toBe(false);
    });
});

describe("收入和能力的先后自己挑（12-17 22:46）", () => {
    it("鸭嘴兽：先毒液后加吸引力、先吸引力后毒液都行；对象一样（不算自己加的）；写错的不行", () => {
        const s = started(2, "order");
        const me = s.turn!;
        const v = other(s);
        s.players[me].appeal = 5;
        s.players[v].appeal = 7;
        const move = animalMove(s, "449") as Extract<Move, { t: "animals" }> & { play: AnimalPlay };
        const first = applyMove(s, me, { ...move, play: { ...move.play, order: ["ability:0", "appeal"] } });
        const kinds = first.events.filter((e) => e.type === "ability" || (e.type === "gain" && e.what === "appeal")).map((e) => e.type);
        expect(kinds).toEqual(["ability", "gain"]);
        expect(first.state.players[v].actionSlots[0].venom).toBe(true);
        const second = applyMove(s, me, { ...move, play: { ...move.play, order: ["appeal", "ability:0"] } });
        expect(second.state.players[v].actionSlots[0].venom).toBe(true);
        expect(validateMove(s, me, { ...move, play: { ...move.play, order: ["reputation"] } })).toBe("wrong-choice");
        expect(validateMove(s, me, { ...move, play: { ...move.play, order: ["appeal", "appeal"] } })).toBe("wrong-choice");
    });
});

describe("随机打整局：牵涉别人的也不卡住", () => {
    it("3 人局 15 局，每步不变量都对；毒液、缠绕、偷窃都出现过", async () => {
        const { createGame, pickRandomMove } = await import("../../src/ark/index.js");
        const seen = new Set<string>();
        for (let g = 0; g < 15; g++) {
            let s = createGame({ playerCount: 3 }, `m45-${g}`);
            let a = g * 7919 + 3;
            const random = () => {
                a = (a * 1103515245 + 12345) % 2147483648;
                return a / 2147483648;
            };
            for (let i = 0; i < 1500 && s.phase !== "ended"; i++) {
                const seat = seatsToAct(s)[0];
                const moves = getLegalMoves(s, seat);
                expect(moves.length, `第 ${g} 局第 ${i} 步座位 ${seat} 没有能走的`).toBeGreaterThan(0);
                const r = applyMove(s, seat, pickRandomMove(moves, random));
                for (const e of r.events) {
                    if (e.type === "tokensPlaced") seen.add(e.kind);
                    if (e.type === "pilfered") seen.add("pilfer");
                    if (e.type === "hypnotized") seen.add("hypnosis");
                    if (e.type === "venomPaid") seen.add("venomPaid");
                }
                s = r.state;
                expect(checkInvariants(s)).toEqual([]);
            }
        }
        for (const k of ["venom", "constriction", "pilfer"]) expect(seen.has(k), k).toBe(true);
    }, 180_000);
});

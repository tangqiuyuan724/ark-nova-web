// 打动物的几样一样一样点着结算（12-18 00:53）：先点的马上结算，剩下的排成 animalEffects 决定
import { describe, expect, it } from "vitest";
import { animalEffectItems, ANIMALS, applyMove, checkInvariants, decisionWait, getLegalMoves, validateMove, type GameState, type Move, type Seat } from "../src/ark/index.js";
import { putCard, started, takeOut } from "./helpers.js";
import { animalMove } from "./abilities/play.js";

const go = (s: GameState, seat: Seat, move: Move) => {
    const err = validateMove(s, seat, move);
    if (err !== null) throw new Error(`${err}：${JSON.stringify(move)}`);
    const r = applyMove(s, seat, move);
    expect(checkInvariants(r.state)).toEqual([]);
    return r;
};
const withFirst = (m: Move, first: string): Move => (m.t === "animals" && m.play ? { ...m, play: { ...m.play, first } } : m);
const pouchIndex = (id: string) => (ANIMALS.find((a) => a.id === id)!.abilities ?? []).findIndex((a) => a.keyword === "POUCH");

describe("一样一样点", () => {
    it("群集动物不算一样", () => {
        const a = ANIMALS.find((x) => (x.abilities ?? []).some((b) => b.keyword === "FLOCK_ANIMAL"))!;
        expect(animalEffectItems(a).some((i) => a.abilities![Number(i.split(":")[1])]?.keyword === "FLOCK_ANIMAL")).toBe(false);
    });

    it("先点的马上结算，剩下 2 样以上排成决定；再点一样只剩一样时自动结算", () => {
        const a = ANIMALS.find((x) => x.source === "Base" && !(x.requirements ?? []).length && animalEffectItems(x).length >= 3 && animalEffectItems(x)[0] === "appeal")!;
        const s = started(2, "steps-1");
        const me = s.turn!;
        const r = go(s, me, withFirst(animalMove(s, a.id), "appeal"));
        expect(r.events).toContainEqual(expect.objectContaining({ type: "gain", what: "appeal" }));
        const d = r.state.pending.find((x) => x.kind === "animalEffects")!;
        if (d.kind !== "animalEffects") throw new Error();
        expect(d.items).toEqual(animalEffectItems(a).slice(1));
        expect(d.ownAppeal).toBe(a.appeal);
        const moves = getLegalMoves(r.state, me).filter((m) => m.t === "decide" && m.id === d.id);
        expect(moves).toHaveLength(d.items.length);
        if (d.items.length === 2) {
            const t = go(r.state, me, moves[1]);
            expect(t.state.pending.some((x) => x.kind === "animalEffects")).toBe(false);
        }
    });

    it("和 order 不能一起写；不是这只动物的不行", () => {
        const a = ANIMALS.find((x) => x.source === "Base" && !(x.requirements ?? []).length && animalEffectItems(x).length >= 2)!;
        const s = started(2, "steps-2");
        const me = s.turn!;
        const m = animalMove(s, a.id);
        if (m.t !== "animals" || !m.play) throw new Error();
        expect(validateMove(s, me, { ...m, play: { ...m.play, first: "nope" } })).toBe("wrong-choice");
        expect(validateMove(s, me, { ...m, play: { ...m.play, first: animalEffectItems(a)[0], order: [animalEffectItems(a)[0]] } })).toBe("wrong-choice");
    });

    it("点育儿袋：放哪几张的决定排在剩下几样前面，做完才能点下一样", () => {
        const a = ANIMALS.find((x) => x.id === "448")!; // 要 1 个澳洲图标：先摆一只澳洲动物
        const s = started(2, "steps-3");
        const me = s.turn!;
        const aus = ANIMALS.find((x) => x.source === "Base" && x.id !== "448" && x.tags.includes("australia"))!;
        takeOut(s, aus.id);
        s.players[me].animals.push({ card: aus.id, housing: "standard", tokens: 0, shared: true });
        const r = go(s, me, withFirst(animalMove(s, a.id), `ability:${pouchIndex(a.id)}`));
        const kinds = r.state.pending.filter((x) => x.seat === me).map((x) => x.kind);
        const fx = r.state.pending.find((x) => x.kind === "animalEffects")!;
        expect(kinds.indexOf("animalEffects")).toBeGreaterThan(0);
        expect(decisionWait(r.state, fx)).toBe("ability");
        // 答完育儿袋才能点下一样
        const pouch = r.state.pending.find((x) => x.seat === me && x.kind !== "animalEffects")!;
        const ans = getLegalMoves(r.state, me).find((m) => m.t === "decide" && m.id === pouch.id)!;
        const t = go(r.state, me, ans);
        expect(decisionWait(t.state, t.state.pending.find((x) => x.kind === "animalEffects")!)).toBe(null);
    });
});

describe("动物 II 强度 5 先开始（12-18 02:08）", () => {
    it("不写 play：+1 声望马上拿，排一个打动物的决定（能打几只就几只），展示区按新的声望算", () => {
        const s = started(2, "steps-start");
        const me = s.turn!;
        putCard(s, me, "animals", 4, true);
        const rep = s.players[me].reputation;
        expect(getLegalMoves(s, me)).toContainEqual({ t: "animals", x: 0 });
        const r = go(s, me, { t: "animals", x: 0 });
        expect(r.state.players[me].reputation).toBe(rep + 1);
        const d = r.state.pending.find((x) => x.kind === "playAnimal");
        expect(d).toMatchObject({ remaining: 2 });
        // 不打也行
        const t = go(r.state, me, { t: "decide", id: d!.id, choice: { kind: "playAnimal", play: null } });
        expect(t.state.pending.filter((x) => x.seat === me)).toEqual([]);
    });
});

describe("打动物要等别的带出来的（12-18 11:18）", () => {
    it("动物 II 强度 5 先 +1 声望碰到声望轨的「抽 1 张」：抽完才能挑动物", () => {
        const s = started(2, "steps-rep-bonus");
        const me = s.turn!;
        putCard(s, me, "cards", 0, true); // 卡牌卡升级了声望才能过 9
        putCard(s, me, "animals", 4, true);
        // 声望从 9 加到 10（10 格是抽 1 张，声望轨的奖励）
        s.players[me].reputation = 9;
        const r = go(s, me, { t: "animals", x: 0 });
        const draw = r.state.pending.find((x) => x.seat === me && x.kind === "drawCards");
        const play = r.state.pending.find((x) => x.seat === me && x.kind === "playAnimal")!;
        expect(draw).toBeDefined();
        expect(decisionWait(r.state, play)).toBe("actionNotDone");
        const ans = getLegalMoves(r.state, me).filter((m) => m.t === "decide");
        expect(ans.every((m) => m.t === "decide" && m.id === draw!.id)).toBe(true);
    });
});

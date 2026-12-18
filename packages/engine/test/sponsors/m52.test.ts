// M5-2：你自己的动物园打出图标时（17 张）；放进打牌的"先后"那一排；伙伴动物园、大学也算打出图标
import { describe, expect, it } from "vitest";
import {
    animalPlayItems,
    ANIMALS,
    animalById,
    applyMove,
    checkInvariants,
    gainPartnerZoo,
    gainUniversity,
    getLegalMoves,
    HIDDEN,
    iconCount,
    playedIcons,
    toPlayerView,
    triggerChip,
    validateMove,
    type GameState,
    type AnimalPlay,
    type Move,
    type Seat,
    type Tag,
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

/** 基础版里有这个图标、没有打出条件的动物；能挑到没有能力的就挑没有能力的（结果干净） */
function plainAnimal(tag: Tag, not: Tag[] = []): string {
    const ok = ANIMALS.filter((x) => x.source === "Base" && playedIcons(x.id).includes(tag) && !not.some((t) => playedIcons(x.id).includes(t)) && !(x.requirements ?? []).length);
    const a = ok.find((x) => !(x.abilities ?? []).length) ?? ok[0];
    if (!a) throw new Error(`没有 ${tag} 的动物`);
    return a.id;
}

describe("不用选的：加东西", () => {
    it("企鹅池：自己打鸟 +2 吸引力；别人打鸟不算", () => {
        const bird = plainAnimal("bird");
        const s = started(2, "m52-penguin");
        const me = s.turn!;
        owns(s, me, "244");
        owns(s, other(s), "244" === "244" ? "245" : "245"); // 对手有水族馆，鸟不触发它
        const appeal = s.players[me].appeal;
        const r = playAnimal(s, bird);
        expect(r.state.players[me].appeal).toBe(appeal + (animalById(bird)!.appeal ?? 0) + 2);
        expect(r.events).toContainEqual(expect.objectContaining({ type: "gain", seat: me, what: "appeal", amount: 2, why: "赞助商 244" }));

        const s2 = started(2, "m52-penguin-other");
        owns(s2, other(s2), "244");
        const a2 = s2.players[other(s2)].appeal;
        expect(playAnimal(s2, bird).state.players[other(s2)].appeal).toBe(a2);
    });

    it("先后：赞助商的触发是一项（sponsor:244），可以排在牌自己的吸引力前面；写错的不行", () => {
        const bird = plainAnimal("bird");
        const s = started(2, "m52-order");
        const me = s.turn!;
        owns(s, me, "244");
        const items = animalPlayItems(s, me, animalById(bird)!);
        expect(items).toContain("sponsor:244");
        expect(triggerChip("244", bird)).toEqual({ gain: "appeal", amount: 2 });
        const mv = animalMove(s, bird) as Extract<Move, { t: "animals" }> & { play: AnimalPlay };
        const first = go(s, me, { ...mv, play: { ...mv.play, order: ["sponsor:244"] } });
        const gains = first.events.filter((e) => e.type === "gain" && e.what === "appeal");
        expect(gains[0]).toMatchObject({ why: "赞助商 244" });
        expect(validateMove(s, me, { ...mv, play: { ...mv.play, order: ["sponsor:245"] } })).toBe("wrong-choice");
    });

    it("发言人自己的研究图标也触发自己：打出来 +1 声望（12-18 00:10 定的）", () => {
        const s = started(2, "m52-202");
        const me = s.turn!;
        putCard(s, me, "sponsors", 4);
        s.players[me].money = 50;
        s.players[me].universities.push("science1reputation2"); // 打出条件：1 个研究图标
        give(s, me, "202");
        const rep = s.players[me].reputation;
        const r = go(s, me, { t: "sponsors", x: 0, play: { card: "202", from: "hand" } });
        expect(r.state.players[me].reputation).toBe(rep + 1);
    });

    it("大学、伙伴动物园也算打出图标：科学博物馆拿到双研究大学 +2 保护点；亚洲伙伴动物园让亚洲专家能免费建休憩亭", () => {
        const s = started(2, "m52-gain");
        const me = s.turn!;
        owns(s, me, "204", "213");
        const cp = s.players[me].conservation;
        const events: never[] = [];
        s.board.universities.push("science2");
        gainUniversity(s, me, "science2", events);
        expect(s.players[me].conservation).toBe(cp + 2);
        gainPartnerZoo(s, me, "asia", events);
        expect(pendingOf(s, "placeBuilding")).toMatchObject([{ seat: me, card: "213", keyword: "FREE_PAVILION", buildings: ["pavilion"], remaining: 1 }]);
    });

    it("猕猴公园：灵长 → 1 个 X 标记；狒狒岩：灵长 → +2 吸引力", () => {
        const primate = plainAnimal("primate");
        const s = started(2, "m52-primate");
        const me = s.turn!;
        owns(s, me, "248", "247");
        s.players[me].xTokens = 0;
        const r = playAnimal(s, primate);
        expect(r.state.players[me].xTokens).toBe(1);
        expect(r.events).toContainEqual(expect.objectContaining({ why: "赞助商 247", amount: 2 }));
    });
});

describe("要选的：借用动物能力那套", () => {
    it("欧洲专家：可以免费建 1 格饲养区（空的那面朝上），也可以不建", () => {
        const eu = plainAnimal("europe");
        const s = started(2, "m52-211");
        const me = s.turn!;
        owns(s, me, "211");
        const r = playAnimal(s, eu);
        const d = pendingOf(r.state, "placeBuilding")[0];
        expect(d).toMatchObject({ card: "211", buildings: ["enclosure1"] });
        const spot = getLegalMoves(r.state, me).find((m) => m.t === "decide" && m.choice.kind === "placeBuilding" && m.choice.hexes)!;
        const t = go(r.state, me, spot);
        expect(t.state.players[me].buildings.at(-1)).toMatchObject({ type: "enclosure1", occupied: false });
        const skip = go(r.state, me, { t: "decide", id: d.id, choice: { kind: "placeBuilding" } });
        expect(pendingOf(skip.state, "placeBuilding")).toEqual([]);
    });

    it("澳洲专家：育儿袋 1，压在这张赞助商牌下面，+2 吸引力；别人看不到压的是什么", () => {
        const au = plainAnimal("australia");
        const s = started(2, "m52-212");
        const me = s.turn!;
        owns(s, me, "212");
        const r = playAnimal(s, au);
        const d = pendingOf(r.state, "tuckCards")[0];
        expect(d).toMatchObject({ card: "212", keyword: "POUCH", max: 1 });
        const card = r.state.players[me].hand[0];
        const appeal = r.state.players[me].appeal;
        const t = go(r.state, me, { t: "decide", id: d.id, choice: { kind: "tuckCards", cards: [card] } });
        expect(t.state.players[me].sponsorUnder).toEqual({ "212": [card] });
        expect(t.state.players[me].appeal).toBe(appeal + 2);
        expect(toPlayerView(t.state, other(t.state)).players[me].sponsorUnder).toEqual({ "212": [HIDDEN] });
    });

    it("非洲专家：机灵（行动做完以后挪一张行动卡到 1 号位）", () => {
        const af = plainAnimal("africa");
        const s = started(2, "m52-214");
        owns(s, s.turn!, "214");
        const r = playAnimal(s, af);
        expect(pendingOf(r.state, "moveActionCard")).toMatchObject([{ card: "214", keyword: "CLEVER" }]);
    });

    it("横斑林鸮小屋：鸟 → 抽 2 留 1", () => {
        const bird = plainAnimal("bird");
        const s = started(2, "m52-249");
        owns(s, s.turn!, "249");
        const r = playAnimal(s, bird);
        expect(pendingOf(r.state, "chooseCards")).toMatchObject([{ card: "249", keep: 1 }]);
        expect((pendingOf(r.state, "chooseCards")[0] as { options: string[] }).options).toHaveLength(2);
    });

    it("海龟池：爬行 → 日光浴 2；斑鬣狗园：食肉 → 狩猎 X（X = 食肉图标数）", () => {
        const rep = plainAnimal("reptile");
        const s = started(2, "m52-250");
        owns(s, s.turn!, "250");
        expect(pendingOf(playAnimal(s, rep).state, "sellCards")).toMatchObject([{ card: "250", max: 2 }]);

        const pred = plainAnimal("predator");
        const s2 = started(2, "m52-252");
        const me = s2.turn!;
        owns(s2, me, "252"); // 斑鬣狗园自己有 1 个食肉图标
        const r = playAnimal(s2, pred);
        const x = iconCount(r.state.players[me], "predator");
        const looked = r.events.find((e) => e.type === "lookedAtCards" && e.card === "252");
        expect(looked && looked.type === "lookedAtCards" ? looked.cards.length : 0).toBe(x);
    });

    it("霍加狓马厩：食草 → 拿掉 1 个标记、付等级的钱打 1 张赞助商；标记用完不再问", () => {
        const herb = plainAnimal("herbivore");
        const s = started(2, "m52-253");
        const me = s.turn!;
        owns(s, me, "253");
        s.players[me].sponsorTokens = { "253": 1 };
        give(s, me, "220");
        const r = playAnimal(s, herb);
        const d = pendingOf(r.state, "sponsorForMoney")[0];
        expect(d).toMatchObject({ seat: me, token: "253" });
        const money = r.state.players[me].money;
        const t = go(r.state, me, { t: "decide", id: d.id, choice: { kind: "sponsorForMoney", play: { card: "220", from: "hand" } } });
        expect(t.state.players[me].sponsorTokens).toEqual({ "253": 0 });
        expect(t.state.players[me].money).toBe(money - 4 + 3); // 联邦资助金打出时 +3（12-18 卡面核对）
        expect(t.state.players[me].sponsors).toContain("220");

        const s2 = started(2, "m52-253-empty");
        owns(s2, s2.turn!, "253");
        s2.players[s2.turn!].sponsorTokens = { "253": 0 };
        expect(animalPlayItems(s2, s2.turn!, animalById(herb)!)).not.toContain("sponsor:253");
    });
});

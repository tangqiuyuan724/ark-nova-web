// M7-2 珊瑚礁住客和海洋世界的 14 个动物能力
import { describe, expect, it } from "vitest";
import {
    ANIMALS,
    adjacentTerrain,
    animalById,
    animalPlayItems,
    applyMove,
    candidatePlacements,
    checkInvariants,
    getLegalMoves,
    isAbilityAutomated,
    meetsConditions,
    pickRandomMove,
    seatsToAct,
    sponsorById,
    validateMove,
    validatePlacement,
    reputationRange,
    type Applied,
    type BuildingType,
    type GameState,
    type HexId,
    type Move,
    type Seat,
} from "../../src/ark/index.js";
import { addAnimal, addBuilding, give, putCard, seeded, started, takeOut, toDisplay } from "../helpers.js";
import { answer, deckTop, tryAnswer } from "../abilities/play.js";

const marine = (seed: string) => started(2, seed, { marine: true });

/** 合法地放一个水族馆（挨着水；要挨着岩石就找挨着岩石的） */
function placeAquarium(s: GameState, seat: Seat, type: BuildingType): HexId[] {
    const p = s.players[seat];
    const have = p.buildings.find((b) => b.type === type);
    if (have) return have.hexes;
    if (p.buildings.length === 0) addBuilding(s, seat, "kiosk");
    const ok = candidatePlacements(p, type).filter((h) => validatePlacement(p, type, h, false) === null);
    const hexes = ok.find((h) => adjacentTerrain(p, h).rock > 0) ?? ok[0];
    if (!hexes) throw new Error(`放不下 ${type}`);
    p.buildings.push({ type, hexes });
    return hexes;
}

/** 打一只海洋动物（住大水族馆）；first 给了就先结算这一样，不然照默认顺序全做 */
function playSea(s: GameState, id: string, opts: { first?: string; upgraded?: boolean } = {}): Applied {
    const seat = s.turn!;
    const p = s.players[seat];
    placeAquarium(s, seat, "smallAquarium");
    const at = placeAquarium(s, seat, "largeAquarium")[0];
    if (!p.hand.includes(id)) give(s, seat, id);
    p.money = Math.max(p.money, 200);
    putCard(s, seat, "animals", 1, opts.upgraded ?? false);
    const move: Move = { t: "animals", x: 0, play: { card: id, from: "hand", at, ...(opts.first ? { first: opts.first } : {}) } };
    const err = validateMove(s, seat, move);
    if (err !== null) throw new Error(`打不了 ${id}：${err}`);
    const r = applyMove(s, seat, move);
    expect(checkInvariants(r.state)).toEqual([]);
    return r;
}

/** 在大水族馆里先放一只（占 1 个） */
const inZoo = (s: GameState, seat: Seat, id: string) => {
    placeAquarium(s, seat, "largeAquarium");
    addAnimal(s, seat, id, 1, "largeAquarium", 1);
};

const gains = (r: Applied, what: string) => r.events.filter((e) => e.type === "gain" && e.what === what).reduce((n, e) => n + (e.type === "gain" ? e.amount : 0), 0);
const marineDecision = (s: GameState) => s.pending.find((d) => d.kind === "marine") as Extract<GameState["pending"][number], { kind: "marine" }> | undefined;

describe("珊瑚礁住客（M7-2）", () => {
    it("打一只珊瑚礁住客：动物园里每只珊瑚礁住客、连同它自己的珊瑚礁效果都在那一排里", () => {
        const s = marine("m72-reef");
        const me = s.turn!;
        inZoo(s, me, "530"); // 小丑鱼：珊瑚礁 +2 吸引力
        inZoo(s, me, "535"); // 鼻鲨虾虎鱼：助益（自己没有珊瑚礁效果）
        const items = animalPlayItems(s, me, animalById("540")!);
        expect(items).toEqual(expect.arrayContaining(["reef:530", "reef:540"]));
        expect(items).not.toContain("reef:535");
        const before = s.players[me];
        const r = playSea(s, "540"); // 珍珠鲀：珊瑚礁 +1 声望
        const p = r.state.players[me];
        expect(p.appeal).toBe(before.appeal + 2 + (animalById("540")!.appeal ?? 0));
        expect(r.events.filter((e) => e.type === "ability" && e.reef).map((e) => (e.type === "ability" ? e.card : ""))).toEqual(["530", "540"]);
        expect(gains(r, "reputation")).toBeGreaterThanOrEqual(1);
    });

    it("不是珊瑚礁住客的海洋动物不触发；助益自己没效果但会让别的触发", () => {
        const s = marine("m72-helpful");
        const me = s.turn!;
        inZoo(s, me, "530");
        expect(animalPlayItems(s, me, animalById("532")!).some((i) => i.startsWith("reef:"))).toBe(false); // 浮游动物
        expect(animalPlayItems(s, me, animalById("535")!).filter((i) => i.startsWith("reef:"))).toEqual(["reef:530"]);
    });

    it("一样一样点：先点珊瑚礁的那一样，剩下的排成决定", () => {
        const s = marine("m72-first");
        const me = s.turn!;
        inZoo(s, me, "530");
        const r = playSea(s, "540", { first: "reef:530" });
        expect(gains(r, "appeal")).toBe(2);
        const d = r.state.pending.find((x) => x.kind === "animalEffects");
        expect(d && d.kind === "animalEffects" && d.items).toContain("reef:540");
    });

    it("珊瑚礁效果借用动物能力：钱、创造力、刨挖、在声望范围内拿牌", () => {
        const s = marine("m72-reefab");
        const me = s.turn!;
        s.players[me].reputation = 3;
        inZoo(s, me, "534"); // 蓝环章鱼：+3 元
        inZoo(s, me, "538"); // 魔鬼蓑鲉：创造力 → 1 个 X
        s.players[me].camouflage = 1; // 537 要大学图标：用伪装少这个条件
        const x = s.players[me].xTokens;
        const r = playSea(s, "537", { first: "reef:534" }); // 黑带扳机鲀：珊瑚礁是声望范围内拿 1 张
        expect(gains(r, "money")).toBe(3);
        let st = r.state;
        // 剩下的按排的点
        const d = st.pending.find((q) => q.kind === "animalEffects")!;
        st = applyMove(st, me, { t: "decide", id: d.id, choice: { kind: "animalEffect", item: "reef:538" } } as Move).state;
        expect(st.players[me].xTokens).toBe(Math.min(5, x + 1));
        const d2 = st.pending.find((q) => q.kind === "animalEffects")!;
        st = applyMove(st, me, { t: "decide", id: d2.id, choice: { kind: "animalEffect", item: "reef:537" } } as Move).state;
        expect(st.pending.some((q) => q.kind === "takeFromDisplay")).toBe(true);
    });
});

describe("海洋世界的动物能力（M7-2）", () => {
    it("14 个能力都自动结算了", () => {
        for (const k of ["MARK", "TRADE", "SYMBIOSIS", "HELPFUL", "GLIDE", "SHARK_ATTACK", "CAMOUFLAGE", "SCUBA_DIVE", "MARKETING", "ADAPT", "MONKEY_GANG", "SEA_ANIMAL_MAGNET", "EXTRA_SHIFT", "CUT_DOWN"])
            expect(isAbilityAutomated(k), k).toBe(true);
    });

    it("标示：别人拿走那张我拿 2 元；被弃掉的进我的手牌；第一只珊瑚礁动物只触发一次", () => {
        const s = marine("m72-mark");
        const me = s.turn!;
        const you = s.turnOrder.find((x) => x !== me)!;
        toDisplay(s, 0, "401");
        toDisplay(s, 1, "402");
        expect(animalPlayItems(s, me, animalById("529")!).filter((i) => i.startsWith("ability:") || i.startsWith("reef:"))).toEqual(["reef:529"]);
        let r = playSea(s, "529", { first: "reef:529" }); // 海葵：珊瑚礁标示（只触发一次）
        let st = r.state;
        const d = marineDecision(st)!;
        expect(d.keyword).toBe("MARK");
        expect(d.options).toContain("slot:0");
        r = answer(st, "marine", { kind: "marine", option: "slot:0" });
        st = r.state;
        expect(st.board.marks).toEqual([{ card: "401", seat: me }]);
        expect(st.pending.filter((q) => q.kind === "animalEffects")).toEqual([]);
        // 401 被对手拿走；再打一只珊瑚礁动物（530）再次触发 529 的珊瑚礁标示，结算拿 2 元并标示 slot:1
        st.board.display[0] = null;
        st.players[you].hand.push("401");
        st.acted = false;
        r = playSea(st, "530", { first: "reef:529" });
        st = r.state;
        expect(gains(r, "money")).toBe(2);
        expect(marineDecision(st)!.options).not.toContain("slot:0");
        st = answer(st, "marine", { kind: "marine", option: "slot:1" }).state;
        expect(st.board.marks).toEqual([{ card: "402", seat: me }]);
        // 402 被弃掉：进我的手牌
        st.board.display[1] = null;
        st.board.discard.push("402");
        st.pending = [];
        const end = applyMove(st, me, { t: "endTurn" });
        expect(end.state.players[me].hand).toContain("402");
        expect(end.state.board.discard).not.toContain("402");
        expect(end.state.board.marks).toBeUndefined();
    });

    it("交易：1 个 X 换 5 元，或者 5 元换 1 个 X", () => {
        const s = marine("m72-trade");
        const me = s.turn!;
        s.players[me].xTokens = 1;
        const r = playSea(s, "531", { first: "reef:531" });
        const d = marineDecision(r.state)!;
        expect(d.options).toEqual(["x2money", "money2x"]);
        const m = r.state.players[me].money;
        const a = answer(r.state, "marine", { kind: "marine", option: "x2money" });
        expect(a.state.players[me].xTokens).toBe(0);
        expect(a.state.players[me].money).toBe(m + 5);
        const b = answer(r.state, "marine", { kind: "marine", option: "money2x" });
        expect(b.state.players[me].xTokens).toBe(2);
        expect(b.state.players[me].money).toBe(m - 5);
    });

    it("鲨鱼袭击：弃声望范围内的动物，拿它们吸引力的一半（向下取整）", () => {
        const s = marine("m72-shark");
        const me = s.turn!;
        s.players[me].reputation = 1;
        const range = reputationRange(s, me);
        toDisplay(s, 0, "401");
        toDisplay(s, 1, "402");
        toDisplay(s, 2, "403");
        const r = playSea(s, "544", { first: "reef:544" }); // 加勒比真鲨：鲨鱼袭击 1
        const d = marineDecision(r.state)!;
        expect(d.options).toEqual(["slot:0", "slot:1", "slot:2"].slice(0, range));
        const appeal = r.state.players[me].appeal;
        const a = answer(r.state, "marine", { kind: "marine", option: "slot:0" });
        expect(a.state.board.display[0]).toBeNull();
        expect(a.state.board.discard).toContain("401");
        expect(a.state.players[me].appeal).toBe(appeal + Math.floor((animalById("401")!.appeal ?? 0) / 2));
    });

    it("滑翔：弃手牌，每个海洋类图标选 +1 声望 / +2 吸引力 / 免费贩售亭；可以随时停", () => {
        const s = marine("m72-glide");
        const me = s.turn!;
        s.players[me].reputation = 3; // 罗盘水母要声望 3
        s.board.discard.push(...s.players[me].hand);
        s.players[me].hand = [];
        give(s, me, "530"); // 1 个海洋类
        give(s, me, "401"); // 没有
        const r = playSea(s, "550", { first: "ability:0" }); // 罗盘水母：滑翔 2
        let st = r.state;
        let d = marineDecision(st)!;
        expect(d.options).toEqual(expect.arrayContaining(["card:530", "card:401"]));
        st = answer(st, "marine", { kind: "marine", option: "card:530" }).state;
        d = marineDecision(st)!;
        expect(d.step).toBe("reward");
        expect(tryAnswer(st, "marine", { kind: "marine", option: null })).toBe("wrong-choice"); // 拿什么这一步不能停
        const appeal = st.players[me].appeal;
        st = answer(st, "marine", { kind: "marine", option: "appeal" }).state;
        expect(st.players[me].appeal).toBe(appeal + 2);
        d = marineDecision(st)!;
        expect(d.step).toBeUndefined();
        expect(d.remaining).toBe(1);
        st = answer(st, "marine", { kind: "marine", option: null }).state;
        expect(marineDecision(st)).toBeUndefined();
        expect(st.players[me].hand).toContain("401");
    });

    it("加班：协会板上的 1 个工人回笔记本", () => {
        const s = marine("m72-shift");
        const me = s.turn!;
        const p = s.players[me];
        p.camouflage = 1; // 苏眉鱼要大学图标：用伪装少这个条件
        p.workers.active -= 1;
        p.workers.onBoard += 1;
        p.workersOnTask.project = 1;
        const r = playSea(s, "542", { first: "reef:542" }); // 苏眉鱼：加班
        const d = marineDecision(r.state)!;
        expect(d.options).toEqual(["task:project"]);
        const a = answer(r.state, "marine", { kind: "marine", option: "task:project" });
        const q = a.state.players[me];
        expect(q.workers.onBoard).toBe(0);
        expect(q.workersOnTask.project).toBe(0);
        expect(q.workers.active).toBe(r.state.players[me].workers.active + 1);
    });

    it("削减：拆掉一个空的标准饲养区，退回造它的钱", () => {
        const s = marine("m72-cut");
        const me = s.turn!;
        inZoo(s, me, "532"); // 海洋类图标（锯鳐要 1 个）
        const hexes = addBuilding(s, me, "enclosure3", false);
        addBuilding(s, me, "enclosure2", true); // 有动物的不能拆
        const r = playSea(s, "545", { first: "ability:0" });
        const d = marineDecision(r.state)!;
        expect(d.options).toContain(`hex:${hexes[0]}`);
        const full = s.players[me].buildings.find((b) => b.type === "enclosure2" && b.occupied)!;
        expect(d.options).not.toContain(`hex:${full.hexes[0]}`);
        const m = r.state.players[me].money;
        const a = answer(r.state, "marine", { kind: "marine", option: `hex:${hexes[0]}` });
        expect(a.state.players[me].buildings.some((b) => b.hexes[0] === hexes[0])).toBe(false);
        expect(a.state.players[me].money).toBe(m + 6);
    });

    it("共生：用动物园里另一只海洋动物的一个能力（不是珊瑚礁效果）", () => {
        const s = marine("m72-sym");
        const me = s.turn!;
        inZoo(s, me, "531"); // 交易
        inZoo(s, me, "530"); // 没有能力
        s.players[me].xTokens = 1;
        const r = playSea(s, "547", { first: "ability:0" }); // 地中海彩虹鱼：共生（要挨着岩石）
        const d = marineDecision(r.state)!;
        expect(d.keyword).toBe("SYMBIOSIS");
        expect(d.options).toEqual(["ab:531:0"]);
        const a = answer(r.state, "marine", { kind: "marine", option: "ab:531:0" });
        expect(marineDecision(a.state)?.keyword).toBe("TRADE");
    });

    it("伪装：这回合再打动物可以少 1 个条件，用了就没了，回合结束清掉", () => {
        const s = marine("m72-camo");
        const me = s.turn!;
        const r = playSea(s, "548", { first: "ability:0" }); // 海马：伪装
        const st = r.state;
        expect(st.players[me].camouflage).toBe(1);
        expect(meetsConditions(st, me, animalById("537")!, false)).toBe(true); // 要大学，没有
        expect(meetsConditions(st, me, animalById("542")!, false)).toBe(true);
        st.pending = [];
        const end = applyMove(st, me, { t: "endTurn" }).state;
        expect(end.players[me].camouflage).toBeUndefined();
    });

    it("蛙潜：翻 X 张（海洋类 + 爬行类），留 1 张赞助商，别的弃掉", () => {
        const s = marine("m72-scuba");
        const me = s.turn!;
        deckTop(s, ["401", "201"]);
        const r = playSea(s, "552", { first: "ability:0" }); // 绿海龟：海洋类 + 爬行类 = 2
        expect(r.state.players[me].hand).toContain("201");
        expect(r.state.board.discard).toContain("401");
        expect(sponsorById("201")).toBeDefined();
    });

    it("适应：抽 N 张终局计分卡，再弃 N 张", () => {
        const s = marine("m72-adapt");
        const me = s.turn!;
        const had = [...s.players[me].finalScoring];
        const top = s.board.finalScoringDeck[0];
        const r = playSea(s, "553", { first: "ability:0" }); // 坦巴基鱼：适应 1
        const d = r.state.pending.find((q) => q.kind === "chooseCards");
        expect(d && d.kind === "chooseCards" && d.keep).toBe(had.length);
        const a = answer(r.state, "chooseCards", { kind: "chooseCards", cards: [top, had[0]] });
        expect(a.state.players[me].finalScoring.sort()).toEqual([top, had[0]].sort());
        expect(a.state.board.finalScoringDeck.at(-1)).toBe(had[1]);
    });

    it("猴子帮：翻到第一张灵长类进手牌，前面的塞回牌库底", () => {
        const s = marine("m72-monkey");
        const me = s.turn!;
        const primate = ANIMALS.find((a) => a.tags.includes("primate") && a.id !== "559")!.id;
        const p = s.players[me];
        give(s, me, "559");
        deckTop(s, ["201", primate]); // 201 是赞助商（没有灵长类）
        p.money = 200;
        putCard(s, me, "animals", 1);
        // 要挨着 1 格岩石的 3 格饲养区
        const ok = candidatePlacements(p, "enclosure3").find((h) => adjacentTerrain(p, h).rock > 0)!;
        p.buildings.push({ type: "enclosure3", hexes: [...ok], occupied: false });
        const move = getLegalMoves(s, me).find((m) => m.t === "animals" && m.play?.card === "559");
        expect(move).toBeDefined();
        expect(p.hand).not.toContain(primate);
        const r = applyMove(s, me, { ...(move as Extract<Move, { t: "animals" }>), play: { ...(move as Extract<Move, { t: "animals" }>).play!, first: "ability:0" } });
        expect(r.state.players[me].hand).toContain(primate);
        expect(r.state.board.deck.at(-1)).toBe("201");
        expect(r.state.board.discard).not.toContain("201");
    });

    it("海洋魅力：展示区里带海洋类图标的都拿进手牌", () => {
        const s = marine("m72-magnet");
        const me = s.turn!;
        toDisplay(s, 5, "530");
        toDisplay(s, 0, "401");
        const r = playSea(s, "532");
        expect(r.state.players[me].hand).toContain("530");
        expect(r.state.board.display[5]).toBeNull();
        expect(r.state.board.display[0]).toBe("401");
    });

    it("营销：排一个付钱打赞助商", () => {
        const s = marine("m72-marketing");
        const r = playSea(s, "551", { first: "ability:1" }); // 红海龟：蛙潜、营销
        expect(r.state.pending.some((d) => d.kind === "sponsorForMoney")).toBe(true);
    });

    it("罗盘水母要声望 3", () => {
        const s = marine("m72-rep3");
        const me = s.turn!;
        s.players[me].reputation = 2;
        expect(meetsConditions(s, me, animalById("550")!, false)).toBe(false);
        s.players[me].reputation = 3;
        expect(meetsConditions(s, me, animalById("550")!, false)).toBe(true);
    });

    it("带海洋世界随机走到底：打得出的海洋动物没有手动结算", () => {
        for (const seed of [1, 2, 3]) {
            let s = started(2, `m72-walk-${seed}`, { marine: true });
            const rng = seeded(seed);
            for (let step = 0; step < 4000 && s.phase !== "ended"; step++) {
                const who = seatsToAct(s)[0];
                if (who === undefined) break;
                const moves = getLegalMoves(s, who);
                if (moves.length === 0) break;
                const m = pickRandomMove(moves, rng);
                const r = applyMove(s, who, m);
                for (const e of r.events) if (e.type === "manual" && "keywords" in e) throw new Error(JSON.stringify(e));
                s = r.state;
            }
            expect(checkInvariants(s)).toEqual([]);
        }
    }, 120000);
});

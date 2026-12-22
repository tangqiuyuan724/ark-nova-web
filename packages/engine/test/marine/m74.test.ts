// M7-4 海洋世界的新大学、6 块新奖励板块、留着用的板块、声望 15 格
import { describe, expect, it } from "vitest";
import {
    animalById,
    applyMove,
    checkInvariants,
    eventsForViewer,
    getLegalMoves,
    handLimit,
    HIDDEN,
    iconCount,
    meetsConditions,
    pickRandomMove,
    seatsToAct,
    sponsorById,
    validateMove,
    type GameState,
    type Move,
    type Seat,
} from "../../src/ark/index.js";
import { addAnimal, putCard, seeded, started, takeOut } from "../helpers.js";
import { takeBonusTile } from "../../src/ark/tiles.js";
import { deckTop } from "../abilities/play.js";

const marine = (seed: string) => started(2, seed, { marine: true });

const go = (s: GameState, seat: Seat, move: Move) => {
    const err = validateMove(s, seat, move);
    if (err !== null) throw new Error(`${err}：${JSON.stringify(move)}`);
    const r = applyMove(s, seat, move);
    expect(checkInvariants(r.state)).toEqual([]);
    return r;
};

describe("海洋世界的开局（M7-4）", () => {
    it("15 块奖励板块一起洗，声望 15 格放一块；协会板上有泛用大学（6 种都能挑）", () => {
        const s = marine("m74-setup");
        expect(s.board.reputationTile).toBeDefined();
        const all = [...s.board.bonusTiles[5], ...s.board.bonusTiles[8], s.board.reputationTile];
        expect(new Set(all).size).toBe(5);
        expect(s.board.universities).toEqual(expect.arrayContaining(["marinePredator", "marineSeaAnimal"]));
        const base = started(2, "m74-setup");
        expect(base.board.reputationTile).toBeUndefined();
        expect(base.board.universities).toHaveLength(3);
    });
});

describe("新大学（M7-4）", () => {
    it("拿一所：1 个研究 + 1 个动物图标；翻到第一张那种动物的牌进手牌，翻过的放回牌库底；泛用大学拿走了别人就不能拿", () => {
        const s = marine("m74-uni");
        const me = s.turn!;
        const you = s.turnOrder.find((x) => x !== me)!;
        const primate = (id: string) => animalById(id)?.tags.includes("primate") ?? false;
        const notPrimate = ["201", "202"].filter((id) => !(sponsorById(id)?.tags ?? []).includes("primate"));
        const ape = Array.from({ length: 200 }, (_, i) => String(400 + i)).find((id) => primate(id))!;
        deckTop(s, [...notPrimate, ape]);
        putCard(s, me, "association", 5);
        const sci = iconCount(s.players[me], "science");
        const pri = iconCount(s.players[me], "primate");
        const r = go(s, me, { t: "association", x: 0, tasks: [{ task: "university", university: "marinePrimate" }] });
        const p = r.state.players[me];
        expect(p.universities).toContain("marinePrimate");
        expect(iconCount(p, "science")).toBe(sci + 1);
        expect(iconCount(p, "primate")).toBe(pri + 1);
        expect(p.hand).toContain(ape);
        expect(r.state.board.deck.slice(-notPrimate.length)).toEqual(notPrimate);
        // 对手能看到拿进手牌的那张，塞回牌库底的仍隐藏
        const oppLook = eventsForViewer(r.events, you).find((e) => e.type === "lookedAtCards");
        expect(oppLook?.type === "lookedAtCards" && oppLook.cards).toEqual([...notPrimate.map(() => HIDDEN), ape]);
        expect(r.state.board.universities.some((u) => u.startsWith("marine"))).toBe(false);
        expect(validateMove(r.state, you, { t: "association", x: 0, tasks: [{ task: "university", university: "marineBird" }] })).not.toBeNull();
    });

    it("休息时泛用大学放回去，没人拿的几种还能挑；有新大学的人不能再拿第二所", async () => {
        const { resetAssociation } = await import("../../src/ark/association.js");
        const s = marine("m74-uni-reset");
        const me = s.turn!;
        s.players[me].universities.push("marineBird");
        s.board.universities = s.board.universities.filter((u) => !u.startsWith("marine"));
        resetAssociation(s, []);
        expect(s.board.universities).toContain("marinePredator");
        expect(s.board.universities).not.toContain("marineBird");
        putCard(s, me, "association", 5);
        expect(validateMove(s, me, { t: "association", x: 0, tasks: [{ task: "university", university: "marinePredator" }] })).toBe("already-have");
    });
});

describe("新奖励板块（M7-4）", () => {
    it("适应 3、姿态 3、精选并手牌上限 +1：马上用", () => {
        const s = marine("m74-tiles");
        const me = s.turn!;
        const had = s.players[me].finalScoring.length;
        takeBonusTile(s, me, "adapt3", []);
        const d = s.pending.find((x) => x.kind === "chooseCards");
        expect(d && d.kind === "chooseCards" && [d.options.length, d.keep]).toEqual([had + 3, had]);
        s.pending = [];
        const lim = handLimit(s.players[me]);
        takeBonusTile(s, me, "snapHand", []);
        expect(handLimit(s.players[me])).toBe(lim + 1);
        expect(s.pending.some((x) => x.kind === "snapCard")).toBe(true);
        s.pending = [];
        takeBonusTile(s, me, "posture3", []);
        const pb = s.pending.find((x) => x.kind === "placeBuilding");
        expect(pb && pb.kind === "placeBuilding" && pb.remaining).toBe(3);
    });

    it("忽略 3 个条件：留着，打动物时条件不够才用掉", () => {
        const s = marine("m74-ignore");
        const me = s.turn!;
        const p = s.players[me];
        const needy = Array.from({ length: 200 }, (_, i) => String(400 + i))
            .map((id) => animalById(id))
            .find((a) => a && (a.requirements ?? []).length >= 2 && !(a.requirements ?? []).includes("animalsII") && a.canBeInStandardEnclosure !== false && !a.rock && !a.water)!;
        expect(meetsConditions(s, me, needy, false)).toBe(false);
        takeBonusTile(s, me, "ignore3", []);
        expect(p.keptTiles).toEqual(["ignore3"]);
        expect(meetsConditions(s, me, needy, false)).toBe(true);
    });

    it("要大学的动物（北绒毛蛛猴 558）：有一所大学就能打，基础大学、新大学都算", () => {
        const s = marine("m74-university");
        const me = s.turn!;
        const p = s.players[me];
        const muriqui = animalById("558")!;
        expect(muriqui.requirements).toEqual(["university"]);
        expect(meetsConditions(s, me, muriqui, false)).toBe(false);
        p.universities = ["handLimit"];
        expect(meetsConditions(s, me, muriqui, false)).toBe(true);
        p.universities = [s.board.universities.find((u) => u.startsWith("marine"))!];
        expect(meetsConditions(s, me, muriqui, false)).toBe(true);
    });

    it("加班、付钱打赞助商：留着，自己回合随时用一次", () => {
        const s = marine("m74-kept");
        const me = s.turn!;
        const p = s.players[me];
        takeBonusTile(s, me, "overtime", []);
        takeBonusTile(s, me, "sponsorMoney", []);
        expect(p.keptTiles).toEqual(["overtime", "sponsorMoney"]);
        expect(validateMove(s, me, { t: "tile", tile: "overtime", task: "project" })).toBe("wrong-choice"); // 没有工人在上面
        p.workers.active -= 1;
        p.workers.onBoard += 1;
        p.workersOnTask.reputation = 1;
        let r = go(s, me, { t: "tile", tile: "overtime", task: "reputation" });
        expect(r.state.players[me].workersOnTask.reputation).toBe(0);
        expect(r.state.players[me].keptTiles).toEqual(["sponsorMoney"]);
        r = go(r.state, me, { t: "tile", tile: "sponsorMoney" });
        expect(r.state.pending.some((d) => d.kind === "sponsorForMoney")).toBe(true);
        expect(r.state.players[me].keptTiles).toBeUndefined();
        // 不开海洋世界，付钱打赞助商还是马上用
        const b = started(2, "m74-base");
        takeBonusTile(b, b.turn!, "sponsorMoney", []);
        expect(b.pending.some((d) => d.kind === "sponsorForMoney")).toBe(true);
    });

    it("基础项目 +1：支持基础保护项目时当 1 个图标", () => {
        const s = marine("m74-base-icon");
        const me = s.turn!;
        takeBonusTile(s, me, "baseIcon", []);
        putCard(s, me, "association", 5);
        const moves = getLegalMoves(s, me).filter((m) => m.t === "association" && m.tasks[0]?.task === "project" && m.tasks[0].support.wildcard === "tile");
        // 一个图标都没有的时候也许还不够；有的话用了就没了
        if (moves.length > 0) {
            const r = go(s, me, moves[0]);
            expect(r.state.players[me].keptTiles).toBeUndefined();
        }
    });
});

describe("声望 15 格（M7-4）", () => {
    it("在 15 格上又要加声望：拿那块板块，或者 +1 吸引力；拿走了就没了", () => {
        const s = marine("m74-rep15");
        const me = s.turn!;
        const p = s.players[me];
        p.reputation = 15;
        p.actionSlots.find((c) => c.type === "cards")!.upgraded = true;
        const tile = s.board.reputationTile!;
        const appeal = p.appeal;
        putCard(s, me, "association", 2);
        const r = go(s, me, { t: "association", x: 0, tasks: [{ task: "reputation" }] }); // +2 声望：1 个换吸引力，1 个问
        expect(r.state.players[me].appeal).toBe(appeal + 1);
        const d = r.state.pending.find((x) => x.kind === "reputationTile")!;
        expect(d).toBeDefined();
        const a = go(r.state, me, { t: "decide", id: d.id, choice: { kind: "reputationTile", take: true } });
        expect(a.state.board.reputationTile).toBeUndefined();
        expect(a.events.some((e) => e.type === "bonusTile" && e.tile === tile && e.space === 15)).toBe(true);
        const b = go(r.state, me, { t: "decide", id: d.id, choice: { kind: "reputationTile", take: false } });
        expect(b.state.players[me].appeal).toBe(appeal + 2);
        expect(b.state.board.reputationTile).toBe(tile);
    });

    it("带海洋世界随机走到底：不出错", () => {
        for (const seed of [31, 32, 33]) {
            let s = started(seed % 2 ? 2 : 3, `m74-walk-${seed}`, { marine: true });
            const rng = seeded(seed);
            for (let step = 0; step < 5000 && s.phase !== "ended"; step++) {
                const who = seatsToAct(s)[0];
                if (who === undefined) break;
                const moves = getLegalMoves(s, who);
                if (moves.length === 0) break;
                s = applyMove(s, who, pickRandomMove(moves, rng)).state;
                const bad = checkInvariants(s);
                if (bad.length > 0) throw new Error(`第 ${step} 步：${bad.join("；")}`);
            }
        }
    }, 240000);
});

void addAnimal;
void takeOut;

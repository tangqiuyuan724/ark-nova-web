// M2-4：协会行动在桌面上点——协会板上能点的任务、能支持的项目牌，和引擎的合法走法一致；捐赠格、声望轨分段对得上。
import {
    applyMove,
    createGame,
    DONATION_COSTS,
    getLegalMoves,
    isKeepDecision,
    pickRandomMove,
    reputationFolder,
    seatsToAct,
    validateMove,
    type ContinentTag,
    type GameState,
    type Move,
    type Seat,
    type UniversityId,
} from "@ark/engine";
import { beforeEach, describe, expect, it } from "vitest";

import { leaveGame, newGame, setStorage, useLocalGame } from "../src/local/localGame";
import { clearAct, modeForDecision, setAct, startAction, useAct } from "../src/local/table/actMode";
import {
    answerDonate,
    askingDonate,
    doTask,
    draftTask,
    finishAssoc,
    freeTokens,
    pickProject,
    projectCardCheck,
    projectSources,
    taskState,
    type AssocAct,
} from "../src/local/table/assocMode";
import { REPUTATION_SEGMENTS } from "../src/local/table/Tracks";

function started(seed: string): GameState {
    let s = createGame({ playerCount: 2 }, seed);
    while (s.phase === "setup") {
        const d = s.pending.filter(isKeepDecision)[0];
        s = applyMove(s, d.seat, { t: "keepCards", keep: d.options.slice(0, 4) }).state;
    }
    return s;
}

function rng(seed: number) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function walk(seed: number, steps: number, check: (s: GameState, seat: Seat) => void) {
    let s = started(`assoc-${seed}`);
    const random = rng(seed);
    let n = 0;
    for (let i = 0; i < steps && s.phase !== "ended"; i++) {
        const seat = seatsToAct(s)[0];
        if (s.phase === "actions" && seat === s.turn && !s.acted && s.pending.length === 0) {
            check(s, seat);
            n++;
        }
        s = applyMove(s, seat, pickRandomMove(getLegalMoves(s, seat), random)).state;
    }
    return n;
}

const mode = (seat: Seat): AssocAct => ({ kind: "association", seat, x: 0, decision: null, remaining: null, done: [], donated: false, askDonate: false, draft: null });
const legalAssoc = (s: GameState, seat: Seat) =>
    getLegalMoves(s, seat).filter((m): m is Extract<Move, { t: "association" }> => m.t === "association" && !m.donate && m.tasks.length === 1);

beforeEach(clearAct);

describe("协会板上能点的和引擎一致", () => {
    it("声望、伙伴动物园、大学：能点 ⇔ 引擎列的不花 X、只做这 1 项的协会行动", () => {
        let some = 0;
        const n = walk(21, 700, (s, seat) => {
            const legal = legalAssoc(s, seat).map((m) => JSON.stringify(m.tasks[0]));
            const m = mode(seat);
            const mine = [
                { task: "reputation" as const },
                ...(["africa", "americas", "asia", "australia", "europe"] as ContinentTag[]).map((continent) => ({ task: "partnerZoo" as const, continent })),
                ...(["handLimit", "science2", "science1reputation2"] as UniversityId[]).map((university) => ({ task: "university" as const, university })),
            ]
                .filter((t) => taskState(s, m, t).err === null)
                .map((t) => JSON.stringify(t));
            expect(new Set(mine)).toEqual(new Set(legal.filter((x) => !x.includes('"project"'))));
            some += mine.length;
        });
        expect(n).toBeGreaterThan(20);
        expect(some).toBeGreaterThan(0);
    });

    it("保护项目：能点的牌 ⇔ 引擎列的支持走法里出现的（牌、从哪来）", () => {
        let some = 0;
        walk(22, 900, (s, seat) => {
            const m = mode(seat);
            const legal = new Set(
                legalAssoc(s, seat).flatMap((mv) => {
                    const t = mv.tasks[0];
                    return t.task === "project" ? [`${t.support.card}@${t.support.from}`] : [];
                }),
            );
            const mine = new Set(projectSources(s, seat).filter((x) => projectCardCheck(s, m, x.card, x.from) === null).map((x) => `${x.card}@${x.from}`));
            expect(mine).toEqual(legal);
            some += mine.size;
        });
        expect(some).toBeGreaterThan(0);
    });
});

describe("点了就做（12-17）", () => {
    const g = () => useLocalGame.getState();
    /** 本地试玩开一局、留完牌；association：协会卡放在第几格（强度）、升没升级 */
    function table(strength: number, upgraded: boolean) {
        setStorage(null);
        leaveGame();
        newGame({ playerCount: 2, names: ["甲", "乙"], seed: "assoc-click" });
        let st = g().state!;
        while (st.phase === "setup") {
            const d = st.pending.filter(isKeepDecision)[0];
            st = applyMove(st, d.seat, { t: "keepCards", keep: d.options.slice(0, 4) }).state;
        }
        const seat = st.turn!;
        const p = st.players[seat];
        const slots = p.actionSlots.filter((c) => c.type !== "association");
        const card = p.actionSlots.find((c) => c.type === "association")!;
        card.upgraded = upgraded;
        slots.splice(strength - 1, 0, card);
        p.actionSlots = slots;
        p.money = 50;
        p.workers = { active: 4, lying: 0, onBoard: 0 };
        useLocalGame.setState({ state: st, steps: [] });
        return seat;
    }
    const more = () => g().state!.pending.find((d) => d.kind === "moreAssociation");

    it("I 面：点声望马上做，退出模式，不排接着做", () => {
        const seat = table(5, false);
        startAction(seat, "association");
        doTask(g().state!, { task: "reputation" });
        expect(g().steps.at(-1)?.move).toEqual({ t: "association", x: 0, tasks: [{ task: "reputation" }] });
        expect(useAct.getState().mode).toBeNull();
        expect(more()).toBeUndefined();
    });

    it("II 面：做完一项接着做，只亮还能做的；强度用完了问捐不捐；捐完结束", () => {
        const seat = table(5, true);
        startAction(seat, "association");
        doTask(g().state!, { task: "reputation" });
        expect(more()).toMatchObject({ remaining: 3, done: ["reputation"] });
        setAct(modeForDecision(g().state!, seat)); // 桌面上自动接上（ZooTable 做的）
        let m = useAct.getState().mode as AssocAct;
        expect(m).toMatchObject({ kind: "association", remaining: 3, done: ["reputation"] });
        expect(taskState(g().state!, m, { task: "reputation" }).err).toBe("same-task-twice");
        expect(taskState(g().state!, m, { task: "university", university: g().state!.board.universities[0] }).err).toBe("task-too-strong");
        expect(askingDonate(g().state!, m)).toBe(false);
        const zoo = g().state!.board.partnerZoos[0];
        doTask(g().state!, { task: "partnerZoo", continent: zoo });
        expect(g().state!.players[seat].partnerZoos).toContain(zoo);
        setAct(modeForDecision(g().state!, seat));
        m = useAct.getState().mode as AssocAct;
        expect(m.remaining).toBe(0);
        expect(askingDonate(g().state!, m)).toBe(true);
        const before = g().state!.players[seat].conservation;
        answerDonate(true);
        expect(g().state!.players[seat].conservation).toBe(before + 1);
        expect(more()).toBeUndefined();
    });

    it("II 面：点了结束，钱够先问捐不捐，不捐就结束", () => {
        const seat = table(5, true);
        startAction(seat, "association");
        doTask(g().state!, { task: "reputation" });
        setAct(modeForDecision(g().state!, seat));
        finishAssoc(g().state!);
        expect((useAct.getState().mode as AssocAct).askDonate).toBe(true);
        expect(more()).toBeDefined();
        answerDonate(false);
        expect(more()).toBeUndefined();
    });

    it("挑项目：标记好几个时先停在挑档、挑标记；同一张再点取消", () => {
        const s = started("assoc-draft");
        const seat = s.turn!;
        const card = s.board.baseProjects[0].card;
        setAct(mode(seat));
        pickProject(s, card, "board");
        const m = useAct.getState().mode as AssocAct;
        expect(m.draft?.card).toBe(card);
        expect(draftTask(m.draft)).toBeNull(); // 7 个标记都在，没替你选
        expect(freeTokens(s, seat)).toHaveLength(7);
        pickProject(s, card, "board");
        expect((useAct.getState().mode as AssocAct).draft).toBeNull();
    });
});

describe("板子上的位置", () => {
    it("声望轨每一段正好是那一格展示区的声望（0~15 不重不漏）", () => {
        REPUTATION_SEGMENTS.forEach((seg, i) => seg.forEach((r) => expect(reputationFolder(r)).toBe(i + 1)));
        expect(REPUTATION_SEGMENTS.flat()).toEqual(Array.from({ length: 16 }, (_, i) => i));
    });

    it("捐赠：2 人局 4 格、3/4 人局 7 格", () => {
        expect(DONATION_COSTS[2]).toHaveLength(4);
        expect(DONATION_COSTS[3]).toHaveLength(7);
    });
});

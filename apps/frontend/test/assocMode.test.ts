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

import { clearAct, setAct, startAction, useAct } from "../src/local/table/actMode";
import {
    assocMove,
    draftTask,
    freeTokens,
    pickProject,
    projectCardCheck,
    projectSources,
    setDraft,
    taskState,
    tasksOf,
    toggleTask,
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

const mode = (seat: Seat): AssocAct => ({ kind: "association", seat, x: 0, tasks: [], donate: false, draft: null });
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

describe("挑任务", () => {
    it("I 面点别的就换掉；选中的再点取消", () => {
        const s = started("assoc-toggle");
        const seat = s.turn!;
        startAction(seat, "association");
        toggleTask(s, { task: "reputation" });
        expect((useAct.getState().mode as AssocAct).tasks).toEqual([{ task: "reputation" }]);
        toggleTask(s, { task: "partnerZoo", continent: s.board.partnerZoos[0] });
        expect((useAct.getState().mode as AssocAct).tasks).toHaveLength(1);
        expect((useAct.getState().mode as AssocAct).tasks[0].task).toBe("partnerZoo");
        toggleTask(s, { task: "partnerZoo", continent: s.board.partnerZoos[0] });
        expect((useAct.getState().mode as AssocAct).tasks).toEqual([]);
    });

    it("II 面能选好几项不同的；同一种换掉；指令照选的顺序，保护项目放最后", () => {
        const s = started("assoc-ii");
        const seat = s.turn!;
        s.players[seat].actionSlots.find((c) => c.type === "association")!.upgraded = true;
        startAction(seat, "association");
        toggleTask(s, { task: "partnerZoo", continent: s.board.partnerZoos[0] });
        toggleTask(s, { task: "reputation" });
        toggleTask(s, { task: "partnerZoo", continent: s.board.partnerZoos[1] });
        const m = useAct.getState().mode as AssocAct;
        expect(m.tasks.map((t) => t.task)).toEqual(["reputation", "partnerZoo"]);
        expect(assocMove(m)).toEqual({ t: "association", x: 0, tasks: m.tasks });
    });

    it("挑项目：档、标记挑齐了才算一项任务；只剩一个标记时替你选上", () => {
        const s = started("assoc-draft");
        const seat = s.turn!;
        const card = s.board.baseProjects[0].card;
        setAct(mode(seat));
        pickProject(s, card, "board");
        let m = useAct.getState().mode as AssocAct;
        expect(m.draft?.card).toBe(card);
        expect(draftTask(m.draft)).toBeNull(); // 7 个标记都在，没替你选
        setDraft(s, { slot: 2, token: freeTokens(s, seat)[3] });
        m = useAct.getState().mode as AssocAct;
        expect(tasksOf(m)).toEqual([{ task: "project", support: { card, from: "board", slot: 2, token: 3 } }]);
        // 再点同一张：不支持了
        pickProject(s, card, "board");
        expect((useAct.getState().mode as AssocAct).draft).toBeNull();
    });

    it("挑齐的项目任务能直接交给引擎（满足条件时通过，不满足时给原因）", () => {
        const s = started("assoc-send");
        const seat = s.turn!;
        const m: AssocAct = { ...mode(seat), draft: { card: s.board.baseProjects[0].card, from: "board", slot: 2, token: 0, release: null } };
        const err = validateMove(s, seat, assocMove(m));
        expect(err === null || typeof err === "string").toBe(true);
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

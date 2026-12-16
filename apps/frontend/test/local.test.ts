// M2-1：本地试玩的数据（执行、撤销、存档重放、随机走）和中文描述。
import { eventsForViewer, getLegalMoves, seatsToAct, type GameEvent, type Move } from "@ark/engine";
import { beforeEach, describe, expect, it } from "vitest";

import { describeEvent, describeMove } from "../src/local/describe";
import {
    actorOf,
    leaveGame,
    newGame,
    resume,
    runAutoNow,
    savedGame,
    send,
    setStorage,
    undo,
    useLocalGame,
} from "../src/local/localGame";
import { promptOf } from "../src/local/prompt";
import { scoreFromVp, scoreOf, SCORE_END } from "../src/local/score";
import { createGame, markersMet, victoryPoints } from "@ark/engine";

/** 假的浏览器存储 */
function fakeStorage() {
    const m = new Map<string, string>();
    return {
        getItem: (k: string) => m.get(k) ?? null,
        setItem: (k: string, v: string) => void m.set(k, v),
        removeItem: (k: string) => void m.delete(k),
        raw: m,
    };
}

const names = ["狐獴", "考拉", "水獭", "企鹅"];
const g = () => useLocalGame.getState();

beforeEach(() => {
    setStorage(fakeStorage());
    leaveGame();
});

describe("本地对局的数据", () => {
    it("开局：局面、没有步数、存档里有开局设置", () => {
        newGame({ playerCount: 2, names: names.slice(0, 2), seed: "t1" });
        expect(g().state!.phase).toBe("setup");
        expect(g().steps).toEqual([]);
        expect(savedGame()).toMatchObject({ moves: 0, stale: false, start: { seed: "t1", playerCount: 2 } });
    });

    it("引擎不认的指令：不执行，提示条写中文原因", () => {
        newGame({ playerCount: 2, names: names.slice(0, 2), seed: "t2" });
        const ok = send(0, { t: "endTurn" });
        expect(ok).toBe(false);
        expect(g().notice).toEqual({ kind: "error", text: "现在不是做这个的时候" });
        expect(g().steps).toHaveLength(0);
    });

    it("执行一步、撤销一步：回到执行前的局面", () => {
        newGame({ playerCount: 2, names: names.slice(0, 2), seed: "t3" });
        const before = g().state!;
        const seat = seatsToAct(before)[0];
        expect(send(seat, getLegalMoves(before, seat)[0])).toBe(true);
        expect(g().steps).toHaveLength(1);
        expect(savedGame()!.moves).toBe(1);
        undo();
        expect(g().state).toBe(before);
        expect(g().steps).toHaveLength(0);
        expect(savedGame()!.moves).toBe(0);
    });

    it("存档重放：刷新以后接着打，局面一模一样", () => {
        newGame({ playerCount: 3, names: names.slice(0, 3), seed: "t4" });
        runAutoNow("break");
        const state = g().state!;
        const n = g().steps.length;
        expect(n).toBeGreaterThan(10);
        leaveGame();
        expect(g().state).toBeNull();
        expect(resume()).toBe(true);
        expect(g().steps).toHaveLength(n);
        expect(JSON.stringify(g().state)).toBe(JSON.stringify(state));
        expect(g().notice?.kind).toBe("info");
    });

    it("存档里有一步重放不了：停在它前面，提示出来", () => {
        const store = fakeStorage();
        setStorage(store);
        newGame({ playerCount: 2, names: names.slice(0, 2), seed: "t5" });
        runAutoNow("step");
        runAutoNow("step");
        const file = JSON.parse(store.raw.get("ark-local-v1")!);
        file.moves.push({ seat: 0, move: { t: "endTurn" } });
        store.raw.set("ark-local-v1", JSON.stringify(file));
        expect(resume()).toBe(true);
        expect(g().steps).toHaveLength(2);
        expect(g().notice?.kind).toBe("error");
        expect(g().notice?.text).toContain("第 3 步");
    });

    it("随机走到休息完：停在休息刚结束的地方", () => {
        newGame({ playerCount: 2, names: names.slice(0, 2), seed: "t6" });
        runAutoNow("break");
        const last = g().steps[g().steps.length - 1];
        expect(last.events.some((e) => e.type === "breakStage" && e.stage === "done")).toBe(true);
        expect(g().state!.phase).toBe("actions");
    });

    it("替谁操作：某个人的视角下只有轮到他时能操作；上帝视角下挑一个能操作的人", () => {
        newGame({ playerCount: 3, names: names.slice(0, 3), seed: "t7" });
        const s = g().state!;
        expect(seatsToAct(s).sort()).toEqual([0, 1, 2]); // 开局大家同时选
        expect(actorOf(s, "all", null)).toBe(seatsToAct(s)[0]);
        expect(actorOf(s, "all", 2)).toBe(2);
        expect(actorOf(s, 1, null)).toBe(1);
        runAutoNow("step");
        runAutoNow("step");
        runAutoNow("step");
        const t = g().state!;
        const other = t.turnOrder.find((x) => x !== t.turn)!;
        expect(actorOf(t, other, null)).toBeNull();
        expect(actorOf(t, t.turn!, null)).toBe(t.turn);
    });
});

describe("中文描述", () => {
    const bad = /undefined|NaN|\[object|null/;

    it("随机打完一整局：每条指令、每个事件都写得出中文；别人的视角下看不到别人抽到的牌", () => {
        newGame({ playerCount: 3, names: names.slice(0, 3), seed: "describe" });
        runAutoNow("end");
        expect(g().state!.phase).toBe("ended");
        const seen = new Set<string>();
        for (const step of g().steps) {
            const m = describeMove(step.move);
            expect(m, JSON.stringify(step.move)).not.toMatch(bad);
            expect(m.length).toBeGreaterThan(0);
            for (const viewer of [null, 0, 1, 2] as const) {
                const events: GameEvent[] = viewer === null ? step.events : eventsForViewer(step.events, viewer);
                for (const e of events) {
                    seen.add(e.type);
                    const text = describeEvent(e, names);
                    if (text !== null) expect(text, JSON.stringify(e)).not.toMatch(bad);
                    if (viewer !== null && e.type === "drewCards" && e.seat !== viewer) expect(text).toMatch(/抽了 \d+ 张/);
                }
            }
        }
        // 一局里常见的事件都走到了
        for (const t of ["action", "built", "animalPlayed", "drewCards", "income", "break", "gameEndTriggered", "finalScore", "gameEnded"]) {
            expect(seen.has(t), t).toBe(true);
        }
    });

    it("每种指令的样子都写得出来（包括随机走不常走到的）", () => {
        const moves: Move[] = [
            { t: "build", x: 2, builds: [{ building: "enclosure2", hexes: ["1,2", "2,2"] }, { building: "unique243", hexes: ["0,0"] }] },
            { t: "cards", x: 0, snap: 3 },
            { t: "cards", x: 1, draw: { deck: 1, slots: [0, 2] } },
            { t: "association", x: 0, tasks: [{ task: "partnerZoo", continent: "asia" }, { task: "university", university: "science2" }], donate: true },
            { t: "association", x: 0, tasks: [{ task: "project", support: { card: "101", from: 2, slot: 1, token: 3, release: "401" } }] },
            { t: "sponsors", x: 0, breakMoney: true },
            { t: "manual", op: { op: "money", delta: -3 } },
            { t: "manual", op: { op: "build", building: "kiosk", hexes: ["3,3"] } },
            { t: "decide", id: "d1", choice: { kind: "finalScore", scoringCards: 3, conservation: 1, appeal: 2 } },
            { t: "decide", id: "d1", choice: { kind: "conservationTile", tile: null } },
        ];
        for (const m of moves) expect(describeMove(m)).not.toMatch(bad);
        expect(describeMove(moves[0])).toBe("建造（花 2 个 X 标记）：2 格饲养区 (1,2)(2,2)；狐獴窝 (0,0)");
    });
});

describe("提示条", () => {
    it("开局、行动、打完", () => {
        newGame({ playerCount: 2, names: names.slice(0, 2), seed: "prompt" });
        let s = g().state!;
        expect(promptOf(s, 0, names).text).toBe("从发的 8 张里留 4 张");
        runAutoNow("step");
        runAutoNow("step");
        s = g().state!;
        expect(promptOf(s, s.turn, names)).toMatchObject({ who: s.turn, text: "选一个主行动" });
        expect(promptOf(s, null, names)).toMatchObject({ who: s.turn, text: "的回合，等 TA 操作" });
        runAutoNow("end");
        s = g().state!;
        expect(promptOf(s, null, names).text).toMatch(/^游戏结束，.+第一$/);
    });
});

describe("分数（一个数字）", () => {
    it("开局：先手 −14，第二位 −13，第三位 −12，第四位 −11", () => {
        const s = createGame({ playerCount: 4 }, "score");
        expect(s.turnOrder.map((seat) => scoreOf(s.players[seat]))).toEqual([-14, -13, -12, -11]);
    });
    it("保护点：前 10 个每个 2 分，第 11 个起每个 3 分；吸引力每个 1 分", () => {
        expect(scoreOf({ appeal: 0, conservation: 10 })).toBe(-14 + 20);
        expect(scoreOf({ appeal: 0, conservation: 12 })).toBe(-14 + 20 + 6);
        expect(scoreOf({ appeal: 30, conservation: 5 })).toBe(-14 + 10 + 30);
    });
    it("到 100 就是两个标记碰上（触发结束）；分数 = 100 + 胜利分", () => {
        for (let cp = 0; cp <= 30; cp++) {
            for (let appeal = 0; appeal <= 120; appeal += 7) {
                expect(scoreOf({ appeal, conservation: cp }) >= SCORE_END).toBe(markersMet(appeal, cp));
                expect(scoreOf({ appeal, conservation: cp })).toBe(scoreFromVp(victoryPoints(appeal, cp)));
            }
        }
    });
});

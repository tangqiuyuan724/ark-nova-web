// M1-5：协会行动 I / II、工人、四项任务、捐赠、保护项目（打出、支持、放归野外、繁育计划）、地图两边的奖励、2 人局挡住的格子。
import { describe, expect, it } from "vitest";
import {
    applyMove,
    checkInvariants,
    createGame,
    getLegalMoves,
    pickRandomMove,
    seatsToAct,
    validateMove,
    type AssociationTask,
    type GameState,
    type Move,
    type PlayerCount,
    type ProjectSupport,
} from "../src/ark/index.js";
import { addAnimal, addBuilding, give, putCard, seeded, settle, showBaseProjects, started, takeOut, toDisplay, walkSeeds } from "./helpers.js";

/** 协会卡放在强度 strength 的位置，钱多给一点，4 个工人都能用 */
function assocAt(strength: number, upgraded = false, n: PlayerCount = 2): GameState {
    const s = started(n, "association");
    const p = s.players[s.turn!];
    putCard(s, s.turn!, "association", strength - 1, upgraded);
    p.money = 100;
    p.workers = { active: 4, lying: 0, onBoard: 0 };
    return s;
}

const me = (s: GameState) => s.players[s.turn!];
const assoc = (tasks: AssociationTask[], x = 0, donate?: boolean): Move => ({ t: "association", x, tasks, ...(donate ? { donate } : {}) });
const err = (s: GameState, m: Move) => validateMove(s, s.turn!, m);
const go = (s: GameState, m: Move) => applyMove(s, s.turn!, m);
const rep: AssociationTask = { task: "reputation" };
const project = (support: ProjectSupport): AssociationTask => ({ task: "project", support });
/** 新的一回合：主行动没做过，协会卡挪回原来的位置。fresh：像休息过一样，工人都收回 */
function nextAction(s: GameState, strength: number, upgraded = false, fresh = false) {
    s.acted = false;
    putCard(s, s.turn!, "association", strength - 1, upgraded);
    if (fresh) {
        const p = s.players[s.turn!];
        p.workers = { active: p.workers.active + p.workers.onBoard, lying: p.workers.lying, onBoard: 0 };
        p.workersOnTask = { reputation: 0, partnerZoo: 0, university: 0, project: 0 };
    }
}

describe("开局的协会板", () => {
    it("5 个伙伴动物园、3 所大学都在；还没人捐过", () => {
        const s = createGame({ playerCount: 3 }, "a");
        expect(s.board.partnerZoos).toEqual(["africa", "americas", "asia", "australia", "europe"]);
        expect(s.board.universities).toEqual(["handLimit", "science2", "science1reputation2"]);
        expect(s.board.donations).toBe(0);
        expect(s.board.projects).toEqual([]);
        expect(s.board.baseProjects.every((x) => x.tokens.every((t) => t === null))).toBe(true);
    });

    it("2 人局：三张基础项目分别挡住左、中、右一档", () => {
        const s = createGame({ playerCount: 2 }, "a");
        expect(s.board.baseProjects.map((x) => x.tokens)).toEqual([
            ["blocked", null, null],
            [null, "blocked", null],
            [null, null, "blocked"],
        ]);
    });
});

describe("协会 I（规则书第 14 页）", () => {
    it("声望任务要强度 2：+2 声望，放 1 个工人；卡挪到 1 号位", () => {
        expect(err(assocAt(1), assoc([rep]))).toBe("task-too-strong");
        const s = assocAt(2);
        const r = go(s, assoc([rep]));
        const p = r.state.players[s.turn!];
        expect(p.reputation).toBe(3);
        expect(p.workers).toEqual({ active: 3, lying: 0, onBoard: 1 });
        expect(p.workersOnTask.reputation).toBe(1);
        expect(p.actionSlots[0].type).toBe("association");
        expect(checkInvariants(r.state)).toEqual([]);
    });

    it("I 面只能做 1 项、不能捐", () => {
        const s = assocAt(5);
        expect(err(s, assoc([rep, { task: "partnerZoo", continent: "africa" }]))).toBe("too-many-tasks");
        expect(err(s, assoc([rep], 0, true))).toBe("needs-association-ii");
        expect(err(s, assoc([]))).toBe("nothing-to-do");
    });

    it("同一项任务已经有 1 个工人：要放 2 个；有 3 个就做不了；工人不够也做不了", () => {
        let s = assocAt(2);
        s = go(s, assoc([rep])).state;
        nextAction(s, 2);
        let r = go(s, assoc([rep]));
        expect(r.state.players[s.turn!].workersOnTask.reputation).toBe(3);
        expect(r.state.players[s.turn!].workers.active).toBe(1);
        s = settle(r.state); // 声望到 5：升级一张行动卡（M1-7 的声望轨奖励）
        nextAction(s, 2);
        expect(err(s, assoc([rep]))).toBe("task-full");
        expect(err(s, assoc([{ task: "partnerZoo", continent: "asia" }]))).toBe("task-too-strong");
        nextAction(s, 3);
        expect(err(s, assoc([{ task: "partnerZoo", continent: "asia" }]))).toBeNull(); // 别的任务还能放 1 个

        const t = assocAt(2);
        me(t).workers = { active: 1, lying: 3, onBoard: 0 };
        t.board.breakRemaining = 9;
        const t2 = go(t, assoc([rep])).state;
        nextAction(t2, 2);
        expect(err(t2, assoc([rep]))).toBe("no-workers");
    });
});

describe("伙伴动物园（规则书第 14 页、地图右边）", () => {
    it("拿走后协会板上就没了，别人这一轮拿不到；自己不能拿第二个同一洲的", () => {
        const s = assocAt(3);
        const r = go(s, assoc([{ task: "partnerZoo", continent: "africa" }]));
        expect(r.state.players[s.turn!].partnerZoos).toEqual(["africa"]);
        expect(r.state.board.partnerZoos).not.toContain("africa");
        const t = r.state;
        nextAction(t, 3);
        expect(err(t, assoc([{ task: "partnerZoo", continent: "africa" }]))).toBe("already-have");
        // 别人
        const other = (t.turn! + 1) % 2;
        t.turn = other;
        t.acted = false;
        t.players[other].workers = { active: 4, lying: 0, onBoard: 0 };
        putCard(t, other, "association", 2);
        expect(validateMove(t, other, assoc([{ task: "partnerZoo", continent: "africa" }]))).toBe("not-available");
    });

    it("第 2 个升级一张行动卡（排成决定）；第 3 个要协会 II，唤醒一个工人（最后一个躺着的还 +2 保护点）；第 4 个 +2 保护点；没有第 5 个", () => {
        const s = assocAt(5, true);
        const seat = s.turn!;
        me(s).workers = { active: 3, lying: 1, onBoard: 0 };
        me(s).partnerZoos = ["africa"];
        s.board.partnerZoos = ["americas", "asia", "australia", "europe"];
        let r = go(s, assoc([{ task: "partnerZoo", continent: "asia" }]));
        const d = r.state.pending.find((x) => x.kind === "upgradeAction")!;
        expect(d).toBeDefined();
        expect(validateMove(r.state, seat, { t: "decide", id: d.id, choice: { kind: "upgradeAction", card: "association" } })).toBe("already-upgraded");
        r = applyMove(r.state, seat, { t: "decide", id: d.id, choice: { kind: "upgradeAction", card: "build" } });
        expect(r.state.players[seat].actionSlots.find((c) => c.type === "build")!.upgraded).toBe(true);

        let t = settle(r.state); // 协会 II 还剩 2 级：接着做的决定，答"不做了"
        nextAction(t, 5, true, true);
        r = go(t, assoc([{ task: "partnerZoo", continent: "europe" }]));
        // 第 3 个伙伴动物园唤醒了一个工人；这正好是最后一个躺着的，露出工人格第 3 格的 +2 保护点
        expect(r.state.players[seat].workers.lying).toBe(0);
        expect(r.state.players[seat].conservation).toBe(2);

        t = settle(r.state); // 保护点到 2：升级或唤醒工人（M1-7）
        nextAction(t, 5, true, true);
        r = go(t, assoc([{ task: "partnerZoo", continent: "americas" }]));
        expect(r.state.players[seat].conservation).toBe(2 + 2); // 第 4 个伙伴动物园 +2

        t = settle(r.state);
        nextAction(t, 5, true);
        t.players[seat].workers = { active: 4, lying: 0, onBoard: 0 };
        t.players[seat].workersOnTask.partnerZoo = 0;
        expect(err(t, assoc([{ task: "partnerZoo", continent: "australia" }]))).toBe("too-many-partner-zoos");
    });

    it("I 面不能拿第 3 个", () => {
        const s = assocAt(3);
        me(s).partnerZoos = ["africa", "asia"];
        s.board.partnerZoos = ["americas", "australia", "europe"];
        expect(err(s, assoc([{ task: "partnerZoo", continent: "europe" }]))).toBe("needs-association-ii");
    });
});

describe("大学（协会板图、地图右边）", () => {
    it("手牌上限那所 +1 声望；1 科研那所 +2 声望；科研图标算进动物园", () => {
        let s = assocAt(4);
        let r = go(s, assoc([{ task: "university", university: "handLimit" }]));
        expect(r.state.players[s.turn!].reputation).toBe(2);
        s = assocAt(4);
        r = go(s, assoc([{ task: "university", university: "science1reputation2" }]));
        expect(r.state.players[s.turn!].reputation).toBe(3);
    });

    it("第 2 所升级一张行动卡；第 3 所 +2 保护点", () => {
        const s = assocAt(4);
        me(s).universities = ["handLimit"];
        s.board.universities = ["science2", "science1reputation2"];
        const r = go(s, assoc([{ task: "university", university: "science2" }]));
        expect(r.state.pending.map((d) => d.kind)).toEqual(["upgradeAction"]);
        const t = assocAt(4);
        me(t).universities = ["handLimit", "science2"];
        t.board.universities = ["science1reputation2"];
        const r2 = go(t, assoc([{ task: "university", university: "science1reputation2" }]));
        expect(r2.state.players[t.turn!].conservation).toBe(2);
    });

    it("要 2 个科研图标的动物（小熊猫 434）：有了 2 个科研的大学就能打", () => {
        const s = assocAt(4);
        const seat = s.turn!;
        give(s, seat, "434");
        const two = addBuilding(s, seat, "enclosure2");
        const panda: Move = { t: "animals", x: 0, play: { card: "434", from: "hand", at: two[0] } };
        putCard(s, seat, "animals", 2);
        expect(err(s, panda)).toBe("condition-not-met");
        putCard(s, seat, "association", 3);
        const t = go(s, assoc([{ task: "university", university: "science2" }])).state;
        t.acted = false;
        putCard(t, seat, "animals", 2);
        expect(err(t, panda)).toBeNull();
    });
});

describe("协会 II 一项一项做（12-17）", () => {
    const more = (s: GameState) => s.pending.find((d) => d.kind === "moreAssociation");
    const answer = (s: GameState, choice: { task: AssociationTask | null; donate?: boolean }) => {
        const d = more(s)!;
        return go(s, { t: "decide", id: d.id, choice: { kind: "moreAssociation", ...choice } });
    };

    it("I 面做完 1 项就结束，不排接着做的决定", () => {
        const r = go(assocAt(5), assoc([rep]));
        expect(more(r.state)).toBeUndefined();
    });

    it("II 面：做完一项排\"接着做\"，还剩几级、做过哪种；接着做别的、不能重复同一种、强度不能超", () => {
        const s = assocAt(5, true);
        s.board.partnerZoos = ["asia"];
        const r = go(s, assoc([rep]));
        expect(more(r.state)).toMatchObject({ remaining: 3, done: ["reputation"], donated: false });
        expect(validateMove(r.state, r.state.turn!, { t: "endTurn" })).toBe("decision-pending");
        const id = more(r.state)!.id;
        const tryIt = (task: AssociationTask) => validateMove(r.state, r.state.turn!, { t: "decide", id, choice: { kind: "moreAssociation", task } });
        expect(tryIt(rep)).toBe("same-task-twice");
        expect(tryIt({ task: "university", university: "science2" })).toBe("task-too-strong");
        expect(tryIt({ task: "partnerZoo", continent: "asia" })).toBeNull();
        // 接着拿伙伴动物园：强度用完了，只剩捐赠能做，所以还排着（只能捐或者不做了）
        const r2 = answer(r.state, { task: { task: "partnerZoo", continent: "asia" } });
        expect(me(r2.state).partnerZoos).toContain("asia");
        expect(more(r2.state)).toMatchObject({ remaining: 0, done: ["reputation", "partnerZoo"], donated: false });
        const legal = getLegalMoves(r2.state, r2.state.turn!).filter((m) => m.t === "decide" && m.choice.kind === "moreAssociation");
        expect(legal).toHaveLength(2); // 捐 1 次、不做了
        expect(checkInvariants(r2.state)).toEqual([]);
    });

    it("捐 1 次：付钱 +1 保护点，捐完就结束；钱不够不能捐", () => {
        const s = assocAt(5, true);
        const r = go(s, assoc([rep]));
        const money = me(r.state).money;
        const cons = me(r.state).conservation;
        const r2 = answer(r.state, { task: null, donate: true });
        expect(me(r2.state).money).toBeLessThan(money);
        expect(me(r2.state).conservation).toBe(cons + 1);
        expect(r2.state.board.donations).toBe(1);
        expect(more(r2.state)).toBeUndefined();

        const poor = go(assocAt(5, true), assoc([rep]));
        me(poor.state).money = 0;
        const id = more(poor.state)!.id;
        expect(validateMove(poor.state, poor.state.turn!, { t: "decide", id, choice: { kind: "moreAssociation", task: null, donate: true } })).toBe("not-enough-money");
    });

    it("没有能接着做的任务、钱也不够捐：不排决定", () => {
        const s = assocAt(2, true);
        me(s).money = 0;
        const r = go(s, assoc([rep]));
        expect(more(r.state)).toBeUndefined();
    });

    it("这次任务带出来的决定答完之前不能接着做（12-17 22:02）：接着做在合法走法里没有，答了报还有没做完的决定；答完就能接着做", () => {
        const r = go(assocAt(5, true), assoc([rep]));
        const seat = r.state.turn!;
        const id = more(r.state)!.id;
        // 假装这一项任务带出来一个"保护点奖励"（比如支持项目到了保护点 5 格）
        r.state.pending.unshift({ id: "dx", seat, kind: "conservationTile", space: 5 });
        const stop: Move = { t: "decide", id, choice: { kind: "moreAssociation", task: null } };
        expect(validateMove(r.state, seat, stop)).toBe("decision-pending");
        expect(getLegalMoves(r.state, seat).some((m) => m.t === "decide" && m.id === id)).toBe(false);
        expect(getLegalMoves(r.state, seat).some((m) => m.t === "decide" && m.id === "dx")).toBe(true);
        const r2 = go(r.state, { t: "decide", id: "dx", choice: { kind: "conservationTile", tile: null } });
        expect(validateMove(r2.state, seat, stop)).toBeNull();
        expect(getLegalMoves(r2.state, seat).some((m) => m.t === "decide" && m.id === id)).toBe(true);
    });

    it("一条指令里带捐赠（以前的写法）：捐完就结束，不排接着做（12-17 22:02）", () => {
        const s = assocAt(5, true);
        s.board.partnerZoos = ["asia"];
        const r = go(s, assoc([rep], 0, true));
        expect(r.state.board.donations).toBe(1);
        expect(more(r.state)).toBeUndefined();
    });

    it("不做了：决定拿掉，能结束回合", () => {
        const r = go(assocAt(5, true), assoc([rep]));
        const r2 = answer(r.state, { task: null });
        expect(more(r2.state)).toBeUndefined();
        expect(validateMove(r2.state, r2.state.turn!, { t: "endTurn" })).toBeNull();
    });
});

describe("协会 II、捐赠（规则书第 16 页、协会板图）", () => {
    it("规则书的例子：强度 6（5 号位 + 1 个 X 标记）拿大学 + 声望，再捐 5 元 +1 保护点", () => {
        const s = assocAt(5, true, 3);
        me(s).xTokens = 1;
        s.board.donations = 1; // 第一格 2 元已经有人捐过
        const r = go(s, assoc([{ task: "university", university: "science2" }, rep], 1, true));
        const p = r.state.players[s.turn!];
        expect(p.workers.onBoard).toBe(2);
        expect(p.money).toBe(100 - 5);
        expect(p.conservation).toBe(1);
        expect(r.state.board.donations).toBe(2);
        expect(r.events).toContainEqual({ type: "donated", seat: s.turn!, cost: 5 });
    });

    it("任务强度加起来不能超过行动强度；同一项不能做两次", () => {
        const s = assocAt(5, true);
        expect(err(s, assoc([{ task: "university", university: "science2" }, rep]))).toBe("task-too-strong");
        expect(err(s, assoc([rep, rep]))).toBe("same-task-twice");
        expect(err(s, assoc([{ task: "partnerZoo", continent: "asia" }, rep]))).toBeNull();
    });

    it("捐赠价格：3、4 人局 2、5、5、7、7、10、10，之后 12；2 人局挡住左边一列：2、5、7、10，之后 12", () => {
        const prices = (n: PlayerCount) => {
            const out: number[] = [];
            let s = assocAt(5, true, n);
            for (let i = 0; i < 9; i++) {
                s.acted = false;
                putCard(s, s.turn!, "association", 4, true);
                s.players[s.turn!].workers = { active: 4, lying: 0, onBoard: 0 };
                s.players[s.turn!].workersOnTask.reputation = 0;
                s.players[s.turn!].reputation = 1;
                const r = go(s, assoc([rep], 0, true));
                out.push((r.events.find((e) => e.type === "donated") as { cost: number }).cost);
                s = settle(r.state); // 保护点走过 2、5、8 的奖励
                s.players[s.turn!].money = 100;
            }
            return out;
        };
        expect(prices(4)).toEqual([2, 5, 5, 7, 7, 10, 10, 12, 12]);
        expect(prices(3)).toEqual([2, 5, 5, 7, 7, 10, 10, 12, 12]);
        expect(prices(2)).toEqual([2, 5, 7, 10, 12, 12, 12, 12, 12]);
    });

    it("钱不够捐就不行", () => {
        const s = assocAt(5, true);
        me(s).money = 1;
        expect(err(s, assoc([rep], 0, true))).toBe("not-enough-money");
    });
});

describe("保护项目（规则书第 15 页）", () => {
    /** 场上放一张非洲基础项目（5 / 4 / 2 个非洲图标），2 人局没挡的版本 */
    function withAfrica(n: PlayerCount = 3) {
        const s = assocAt(5, false, n);
        showBaseProjects(s, ["103"]);
        return s;
    }

    it("非洲项目：2 个非洲图标能支持第 3 档，+2 保护点；从地图左边拿 12 元那格的标记，马上拿 12 元", () => {
        const s = withAfrica();
        const seat = s.turn!;
        const sup = (slot: number, token = 5): AssociationTask => project({ card: "103", from: "board", slot, token });
        expect(err(s, assoc([sup(2)]))).toBe("condition-not-met-project");
        addAnimal(s, seat, "405", 1);
        expect(err(s, assoc([sup(2)]))).toBe("condition-not-met-project");
        addAnimal(s, seat, "404", 2);
        expect(err(s, assoc([sup(1)]))).toBe("condition-not-met-project"); // 第 2 档要 4 个
        const r = go(s, assoc([sup(2)]));
        const p = r.state.players[seat];
        expect(p.conservation).toBe(2);
        expect(p.money).toBe(100 + 12);
        expect(p.leftTaken).toEqual([5]);
        expect(r.state.board.baseProjects[0].tokens).toEqual([null, null, seat]);
        expect(checkInvariants(r.state)).toEqual([]);
    });

    it("一个项目每人只能支持一次；别人占了的那档不能再支持；左边同一格标记不能拿两次", () => {
        const s = withAfrica();
        const seat = s.turn!;
        for (const [id, size] of [["405", 1], ["404", 2], ["406", 2], ["407", 1], ["408", 3]] as const) addAnimal(s, seat, id, size);
        s.board.baseProjects[0].tokens = [null, seat === 0 ? 1 : 0, seat];
        const kept = s.board.baseProjects[0].tokens;
        showBaseProjects(s, ["103", "101"]);
        s.board.baseProjects[0].tokens = kept;
        me(s).leftTaken = [5];
        expect(err(s, assoc([project({ card: "103", from: "board", slot: 0, token: 0 })]))).toBe("already-supported");
        s.board.baseProjects[0].tokens = [null, seat === 0 ? 1 : 0, null];
        expect(err(s, assoc([project({ card: "103", from: "board", slot: 1, token: 0 })]))).toBe("slot-taken");
        expect(err(s, assoc([project({ card: "103", from: "board", slot: 2, token: 5 })]))).toBe("token-taken");
    });

    it("2 人局挡住的那档不能支持", () => {
        const s = assocAt(5);
        const seat = s.turn!;
        s.board.baseProjects[0] = { card: "103", tokens: ["blocked", null, null] };
        for (const [id, size] of [["405", 1], ["404", 2], ["406", 2], ["407", 1], ["408", 3]] as const) addAnimal(s, seat, id, size);
        expect(err(s, assoc([project({ card: "103", from: "board", slot: 0, token: 0 })]))).toBe("slot-taken");
    });

    it("左边紫色的奖励：拿牌（展示区任意一格）、免费 2 格饲养区排成决定；5 元、+1 保护点马上拿", () => {
        const s = withAfrica();
        const seat = s.turn!;
        addAnimal(s, seat, "405", 1);
        addAnimal(s, seat, "404", 2);
        const r0 = go(s, assoc([project({ card: "103", from: "board", slot: 2, token: 0 })]));
        expect(r0.state.pending.filter((d) => d.kind === "takeFromDisplay")).toMatchObject([{ kind: "takeFromDisplay", range: 6 }]);
        const r1 = go(s, assoc([project({ card: "103", from: "board", slot: 2, token: 1 })]));
        const d = r1.state.pending.find((x) => x.kind === "freeEnclosure")!;
        const moves = getLegalMoves(r1.state, seat).filter((m) => m.t === "decide" && m.id === d.id);
        expect(moves.length).toBeGreaterThan(0);
        const r1b = applyMove(r1.state, seat, moves[0]);
        expect(r1b.state.players[seat].buildings.at(-1)!.type).toBe("enclosure2");
        expect(r1b.state.players[seat].money).toBe(r1.state.players[seat].money); // 不要钱（除非盖到了放置奖励）或更多
        const r2 = go(s, assoc([project({ card: "103", from: "board", slot: 2, token: 2 })]));
        expect(r2.state.players[seat].money).toBe(100 + 5);
        const r3 = go(s, assoc([project({ card: "103", from: "board", slot: 2, token: 3 })]));
        expect(r3.state.players[seat].conservation).toBe(2 + 1);
    });

    it("从手牌打新项目：放到上方最左边、马上支持；2 人局上方最多 2 张，多的最右边那张进弃牌堆", () => {
        const s = assocAt(5);
        const seat = s.turn!;
        give(s, seat, "128"); // 水域：5 / 4 / 2 个水图标
        addAnimal(s, seat, "423", 3); // 新西兰海狮：要 1 格水
        addAnimal(s, seat, "478", 1, "standard"); // 中华水龙：要 1 格水
        takeOut(s, "129");
        takeOut(s, "130");
        s.board.projects = [
            { card: "129", tokens: [null, null, null] },
            { card: "130", tokens: [null, null, null] },
        ];
        const r = go(s, assoc([project({ card: "128", from: "hand", slot: 2, token: 4 })]));
        expect(r.state.board.projects.map((x) => x.card)).toEqual(["128", "129"]);
        expect(r.state.board.discard).toContain("130");
        expect(r.state.board.projects[0].tokens).toEqual([null, null, seat]);
        expect(r.state.players[seat].hand).not.toContain("128");
        expect(r.events).toContainEqual(expect.objectContaining({ type: "projectPlayed", card: "128", discarded: "130" }));
        expect(checkInvariants(r.state)).toEqual([]);
    });

    it("规则书的例子：放归野外。3 格的欧洲动物放第 2 档：吸引力退回、饲养区翻回空、动物进弃牌堆，+4 保护点；打出这张牌 +1 声望", () => {
        const s = assocAt(5);
        const seat = s.turn!;
        give(s, seat, "113"); // 巴伐利亚森林国家公园：欧洲，5 / 4 / 3
        addAnimal(s, seat, "443", 3); // 马鹿：3 格、欧洲、吸引力 5
        me(s).appeal = 10;
        const sup = (slot: number, release?: string): AssociationTask => project({ card: "113", from: "hand", slot, token: 6, release });
        expect(err(s, assoc([sup(1)]))).toBe("condition-not-met-project");
        expect(err(s, assoc([sup(0, "443")]))).toBe("condition-not-met-project"); // 第 1 档要 ≥ 4 格
        const r = go(s, assoc([sup(1, "443")]));
        const p = r.state.players[seat];
        expect(p.animals).toEqual([]);
        expect(p.appeal).toBe(10 - 5);
        expect(p.conservation).toBe(4);
        expect(p.reputation).toBe(1 + 1);
        expect(p.xTokens).toBe(3); // 左边最下面那格：3 个 X 标记
        expect(p.buildings.filter((b) => b.occupied)).toEqual([]);
        expect(r.state.board.discard).toContain("443");
        expect(checkInvariants(r.state)).toEqual([]);
    });

    it("繁育计划：要 1 只鸟和同大洲的伙伴动物园", () => {
        const s = assocAt(5);
        const seat = s.turn!;
        give(s, seat, "123"); // 鸟类繁育计划
        addAnimal(s, seat, "497", 2); // 小红鹳：鸟、非洲
        const sup: AssociationTask = project({ card: "123", from: "hand", slot: 0, token: 0 });
        expect(err(s, assoc([sup]))).toBe("condition-not-met-project");
        me(s).partnerZoos = ["asia"];
        expect(err(s, assoc([sup]))).toBe("condition-not-met-project");
        me(s).partnerZoos = ["africa"];
        const r = go(s, assoc([sup]));
        expect(r.state.players[seat].conservation).toBe(2);
        expect(r.state.players[seat].reputation).toBe(3);
    });

    it("协会 II 能从声望范围内的展示区打新项目，多付格子号的钱", () => {
        const s = assocAt(5, true);
        const seat = s.turn!;
        me(s).reputation = 4;
        toDisplay(s, 2, "128");
        addAnimal(s, seat, "423", 3);
        addAnimal(s, seat, "478", 1);
        const r = go(s, assoc([project({ card: "128", from: 2, slot: 2, token: 4 })]));
        expect(r.state.players[seat].money).toBe(100 - 3);
        expect(r.state.board.display[2]).toBeNull();
        const s1 = assocAt(5);
        toDisplay(s1, 0, "128");
        expect(err(s1, assoc([project({ card: "128", from: 0, slot: 2, token: 4 })]))).toBe("not-upgraded");
    });
});

describe("休息第 ③ 步", () => {
    it("工人都收回；协会板补齐，所有人都有了的不补", () => {
        const s = assocAt(3);
        const seat = s.turn!;
        const other = (seat + 1) % 2;
        s.players[other].partnerZoos = ["europe"];
        me(s).partnerZoos = ["europe"];
        s.board.partnerZoos = ["africa", "americas", "asia", "australia"];
        s.board.breakRemaining = 0;
        s.board.breakCalledBy = seat;
        let r = go(s, assoc([{ task: "partnerZoo", continent: "asia" }]));
        expect(r.state.board.partnerZoos).not.toContain("asia");
        const up = r.state.pending.find((d) => d.kind === "upgradeAction")!; // 第 2 个伙伴动物园：升级一张行动卡
        r = applyMove(r.state, seat, { t: "decide", id: up.id, choice: { kind: "upgradeAction", card: "cards" } });
        r = applyMove(r.state, seat, { t: "endTurn" });
        const after = settle(r.state); // 休息里要选的（弃到手牌上限、收入里的）都答掉
        expect(after.phase).toBe("actions");
        const p = after.players[seat];
        expect(p.workers.onBoard).toBe(0);
        expect(p.workers.active).toBe(4);
        expect(p.workersOnTask.partnerZoo).toBe(0);
        expect(after.board.partnerZoos).toEqual(["africa", "americas", "asia", "australia"]); // 欧洲两人都有了
        expect(checkInvariants(after)).toEqual([]);
    });
});

describe("随机走（加上协会行动）", () => {
    it.each([2, 3, 4] as PlayerCount[])("%i 人局：随机电脑走 600 步，每步都过不变量，做过协会任务", (n) => {
        let tasks = 0;
        let supports = 0;
        for (const seed of walkSeeds([1, 2])) {
            const random = seeded(seed * 31 + n);
            let s = createGame({ playerCount: n }, `assoc-walk-${n}-${seed}`);
            for (let step = 0; step < 600; step++) {
                if (s.phase === "ended") break; // 打完了（M1-8 起随机对局会打到终局）
                const seat = seatsToAct(s)[0];
                const moves = getLegalMoves(s, seat);
                expect(moves.length).toBeGreaterThan(0);
                const r = applyMove(s, seat, pickRandomMove(moves, random));
                tasks += r.events.filter((e) => e.type === "associationTask").length;
                supports += r.events.filter((e) => e.type === "projectSupported").length;
                s = r.state;
                const problems = checkInvariants(s);
                if (problems.length > 0) throw new Error(`第 ${step} 步：${problems.join("；")}`);
            }
        }
        expect(tasks).toBeGreaterThan(10);
        void supports;
    });
});

describe("地图奖励一套用到底（别的地图印的位置不一样也能用）", () => {
    it("每一种地图奖励都能拿：要选的排成决定，其余马上加", async () => {
        const { MAP_BONUSES, takeMapBonus } = await import("../src/ark/index.js");
        for (const bonus of MAP_BONUSES) {
            const s = started(2, "bonus");
            const seat = s.turn!;
            const before = JSON.stringify(s.players[seat]);
            takeMapBonus(s, seat, bonus, "测试", []);
            const changed = JSON.stringify(s.players[seat]) !== before || s.pending.length > 0;
            expect(changed, bonus).toBe(true);
            expect(checkInvariants(s), bonus).toEqual([]);
        }
    });

    it("一张假的地图：右边第 1 个伙伴动物园印着 12 元、第 1 所大学印着 3 个 X 标记、第 1 个工人格印着升级——照地图数据拿", async () => {
        const { ZOO_MAPS } = await import("../src/ark/index.js");
        ZOO_MAPS.test = {
            ...ZOO_MAPS.mA,
            id: "test",
            partnerZooSpaces: ["money12", null, null, null],
            universitySpaces: ["xToken3", null, null],
            workerSpaces: ["upgrade", null, null],
        };
        try {
            const s = assocAt(5, true);
            const seat = s.turn!;
            me(s).map = "test";
            me(s).workers = { active: 3, lying: 1, onBoard: 0 };
            const r = go(s, assoc([{ task: "partnerZoo", continent: "asia" }]));
            expect(r.state.players[seat].money).toBe(100 + 12);
            const t = assocAt(4);
            me(t).map = "test";
            const r2 = go(t, assoc([{ task: "university", university: "science2" }]));
            expect(r2.state.players[t.turn!].xTokens).toBe(3);
            const u = assocAt(4);
            me(u).map = "test";
            me(u).workers = { active: 1, lying: 3, onBoard: 0 };
            const { activateWorker } = await import("../src/ark/index.js");
            activateWorker(u, u.turn!, "测试", []);
            expect(u.pending.map((d) => d.kind)).toEqual(["upgradeAction"]);
        } finally {
            delete ZOO_MAPS.test;
        }
    });
});

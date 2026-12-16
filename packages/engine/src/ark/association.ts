// 协会行动（规则书第 14~16 页、协会板图）。
//  - I 面：做 1 项任务，任务强度 ≤ 行动强度
//  - II 面：做 1 项或几项不同的任务，任务强度加起来 ≤ 行动强度；还可以捐 1 次（这次至少做了 1 项任务、不要工人）；
//    新的保护项目可以从声望范围内的展示区打（多付格子号的钱）；第 3、4 个伙伴动物园要 II 面
//  - 工人：这项任务上还没有自己的工人放 1 个；已经有 1 个要放 2 个；有 3 个就做不了。休息时收回（breakTrack.ts）
//  - 任务：声望（2）+2 声望；伙伴动物园（3）；大学（4）；保护项目（5）
import { CONTINENT_TAGS } from "./icons.js";
import { takeMapBonus } from "./bonuses.js";
import { clone } from "./clone.js";
import { DONATION_AFTER, DONATION_COSTS, MAX_PARTNER_ZOOS, PARTNER_ZOO_NEEDS_II_FROM, REPUTATION_TASK, TASK_STRENGTH } from "./constants.js";
import { zooMap } from "./content/maps/index.js";
import type { ContinentTag } from "./content/index.js";
import { supportProject, validateSupport } from "./projects.js";
import { gainConservation, gainReputation } from "./resources.js";
import { beginMainAction, endMainAction, isUpgraded, strengthOf, validateMainAction } from "./turn.js";
import type { AssociationTask, AssociationTaskType, GameEvent, GameState, RuleError, Seat, UniversityId } from "./types.js";

export const ALL_UNIVERSITIES: readonly UniversityId[] = ["handLimit", "science2", "science1reputation2"];

/** 下一次捐赠多少钱 */
export function donationCost(state: GameState): number {
    return DONATION_COSTS[state.options.playerCount][state.board.donations] ?? DONATION_AFTER;
}

/** 这项任务要放几个工人：0 = 做不了 */
export function workersNeeded(state: GameState, seat: Seat, task: AssociationTaskType): number {
    const n = state.players[seat].workersOnTask[task];
    if (n >= 3) return 0;
    return n === 0 ? 1 : 2;
}

export function validateAssociation(state: GameState, seat: Seat, x: number, tasks: AssociationTask[], donate?: boolean): RuleError | null {
    const err = validateMainAction(state, seat, x);
    if (err !== null) return err;
    if (!Array.isArray(tasks) || tasks.length === 0) return "nothing-to-do";
    const upgraded = isUpgraded(state, seat, "association");
    if (!upgraded && (tasks.length > 1 || donate === true)) return tasks.length > 1 ? "too-many-tasks" : "needs-association-ii";
    if (new Set(tasks.map((t) => t.task)).size !== tasks.length) return "same-task-twice";
    const strength = strengthOf(state, seat, "association", x);
    if (tasks.reduce((s, t) => s + TASK_STRENGTH[t.task], 0) > strength) return "task-too-strong";
    // 在拷贝上真的做一遍：前一项任务的结果（声望变高、范围变大……）会影响后一项
    const copy = clone(state);
    beginMainAction(copy, seat, "association", x, []);
    return runAssociation(copy, seat, upgraded, tasks, donate === true, []);
}

export function applyAssociation(state: GameState, seat: Seat, x: number, tasks: AssociationTask[], donate?: boolean): GameEvent[] {
    const events: GameEvent[] = [];
    const upgraded = isUpgraded(state, seat, "association");
    beginMainAction(state, seat, "association", x, events);
    const err = runAssociation(state, seat, upgraded, tasks, donate === true, events);
    if (err !== null) throw new Error(`协会行动做不了：${err}`);
    endMainAction(state, seat, "association");
    return events;
}

function runAssociation(state: GameState, seat: Seat, upgraded: boolean, tasks: AssociationTask[], donate: boolean, events: GameEvent[]): RuleError | null {
    const p = state.players[seat];
    for (const t of tasks) {
        const workers = workersNeeded(state, seat, t.task);
        if (workers === 0) return "task-full";
        if (p.workers.active < workers) return "no-workers";
        const err = checkTask(state, seat, t, upgraded);
        if (err !== null) return err;
        p.workers.active -= workers;
        p.workers.onBoard += workers;
        p.workersOnTask[t.task] += workers;
        events.push({ type: "associationTask", seat, task: t.task, workers });
        doTask(state, seat, t, events);
    }
    if (donate) {
        const cost = donationCost(state);
        if (p.money < cost) return "not-enough-money";
        p.money -= cost;
        state.board.donations += 1;
        events.push({ type: "donated", seat, cost });
        gainConservation(state, seat, 1, "捐赠", events);
    }
    return null;
}

function checkTask(state: GameState, seat: Seat, t: AssociationTask, upgraded: boolean): RuleError | null {
    const p = state.players[seat];
    switch (t.task) {
        case "reputation":
            return null;
        case "partnerZoo":
            return checkPartnerZoo(state, seat, t.continent, upgraded);
        case "university":
            return checkUniversity(state, seat, t.university);
        case "project":
            return validateSupport(state, seat, t.support, upgraded);
    }
}

function doTask(state: GameState, seat: Seat, t: AssociationTask, events: GameEvent[]) {
    switch (t.task) {
        case "reputation":
            return gainReputation(state, seat, REPUTATION_TASK, "协会：声望", events);
        case "partnerZoo":
            return gainPartnerZoo(state, seat, t.continent, events);
        case "university":
            return gainUniversity(state, seat, t.university, events);
        case "project":
            return supportProject(state, seat, t.support, events);
    }
}

/** 能不能拿这个伙伴动物园（协会任务、奖励板块共用）。associationUpgraded：第 3、4 个要协会 II */
export function checkPartnerZoo(state: GameState, seat: Seat, continent: ContinentTag, associationUpgraded: boolean): RuleError | null {
    const p = state.players[seat];
    if (!(CONTINENT_TAGS as readonly string[]).includes(continent)) return "wrong-choice";
    if (p.partnerZoos.includes(continent)) return "already-have";
    if (!state.board.partnerZoos.includes(continent)) return "not-available";
    if (p.partnerZoos.length >= MAX_PARTNER_ZOOS) return "too-many-partner-zoos";
    if (p.partnerZoos.length >= PARTNER_ZOO_NEEDS_II_FROM && !associationUpgraded) return "needs-association-ii";
    return null;
}

export function checkUniversity(state: GameState, seat: Seat, university: UniversityId): RuleError | null {
    const p = state.players[seat];
    if (!ALL_UNIVERSITIES.includes(university)) return "wrong-choice";
    if (p.universities.includes(university)) return "already-have";
    if (!state.board.universities.includes(university)) return "not-available";
    return null;
}

/** 拿一个伙伴动物园：板上拿走，放到地图右边最下面的空格，那格印着奖励就拿 */
export function gainPartnerZoo(state: GameState, seat: Seat, continent: ContinentTag, events: GameEvent[]) {
    const p = state.players[seat];
    state.board.partnerZoos = state.board.partnerZoos.filter((c) => c !== continent);
    const index = p.partnerZoos.length;
    p.partnerZoos.push(continent);
    events.push({ type: "partnerZoo", seat, continent });
    const bonus = zooMap(p.map).partnerZooSpaces[index];
    if (bonus) takeMapBonus(state, seat, bonus, `第 ${index + 1} 个伙伴动物园`, events);
}

/** 拿一所大学：板上拿走，大学自己的声望，地图右边那格印着奖励就拿 */
export function gainUniversity(state: GameState, seat: Seat, university: UniversityId, events: GameEvent[]) {
    const p = state.players[seat];
    state.board.universities = state.board.universities.filter((u) => u !== university);
    const index = p.universities.length;
    p.universities.push(university);
    events.push({ type: "university", seat, university });
    if (university === "handLimit") gainReputation(state, seat, 1, "大学", events);
    if (university === "science1reputation2") gainReputation(state, seat, 2, "大学", events);
    const bonus = zooMap(p.map).universitySpaces[index];
    if (bonus) takeMapBonus(state, seat, bonus, `第 ${index + 1} 所大学`, events);
}

/** 休息第 ③ 步：工人都收回；协会板上的伙伴动物园、大学补齐（每种一个；所有人都有了的不用补） */
export function resetAssociation(state: GameState, events: GameEvent[]) {
    for (const p of state.players) {
        p.workers.active += p.workers.onBoard;
        p.workers.onBoard = 0;
        p.workersOnTask = { reputation: 0, partnerZoo: 0, university: 0, project: 0 };
    }
    const everyone = <T>(has: (p: (typeof state.players)[number]) => T[], x: T) => state.players.every((p) => has(p).includes(x));
    state.board.partnerZoos = (CONTINENT_TAGS as ContinentTag[]).filter((c) => !everyone((p) => p.partnerZoos, c));
    state.board.universities = ALL_UNIVERSITIES.filter((u) => !everyone((p) => p.universities, u));
    events.push({ type: "associationReset", partnerZoos: [...state.board.partnerZoos], universities: [...state.board.universities] });
}

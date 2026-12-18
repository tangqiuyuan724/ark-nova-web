// 协会行动（规则书第 14~16 页、协会板图）。
//  - I 面：做 1 项任务，任务强度 ≤ 行动强度
//  - II 面：做 1 项或几项不同的任务，任务强度加起来 ≤ 行动强度；还可以捐 1 次（这次至少做了 1 项任务、不要工人）；
//    新的保护项目可以从声望范围内的展示区打（多付格子号的钱）；第 3、4 个伙伴动物园要 II 面
//  - 工人：这项任务上还没有自己的工人放 1 个；已经有 1 个要放 2 个；有 3 个就做不了。休息时收回（breakTrack.ts）
//  - 任务：声望（2）+2 声望；伙伴动物园（3）；大学（4）；保护项目（5）
//  - II 面一项一项做（12-17）：指令里先做一项（以前一次带好几项、带捐赠的写法也还认），做完排一个 moreAssociation 决定：
//    接着做别的任务、捐 1 次、或者不做了。还有能做的任务、或者还能捐，才排这个决定。
//    这次任务带出来的决定（保护点奖励、免费饲养区……）都答完才能接着做；捐了就结束（12-17 22:02，decide.ts 的 decisionWait）
import { CONTINENT_TAGS, iconCount, UNIVERSITY_SCIENCE_ICONS } from "./icons.js";
import { iconsPlayed } from "./effects/sponsors/index.js";
import { owns, VETERINARIAN_PROJECT_STRENGTH, WILDCARD_SPONSORS } from "./effects/sponsors/rules.js";
import { animalById, projectById, sponsorById } from "./content/index.js";
import { revealUntil } from "./mapAbilities.js";
import { takeMapBonus } from "./bonuses.js";
import { clone } from "./clone.js";
import { DONATION_AFTER, DONATION_COSTS, MAX_PARTNER_ZOOS, PARTNER_ZOO_NEEDS_II_FROM, REPUTATION_MAX, REPUTATION_TASK, TASK_STRENGTH } from "./constants.js";
import { zooMap } from "./content/maps/index.js";
import type { ContinentTag, Tag } from "./content/index.js";
import { supportProject, validateSupport } from "./projects.js";
import { gainConservation, gainReputation, reputationCap } from "./resources.js";
import { beginMainAction, endMainAction, isUpgraded, strengthOf, validateMainAction } from "./turn.js";
import type { AssociationTask, AssociationTaskType, Decision, DecisionChoice, GameEvent, GameState, ProjectSupport, RuleError, Seat, UniversityId } from "./types.js";
import { ALL_BASE_UNIVERSITIES, isMarineUniversity, MARINE_UNIVERSITIES, MARINE_UNIVERSITY_TAG } from "./marineBoard.js";

export const ALL_UNIVERSITIES: readonly UniversityId[] = [...ALL_BASE_UNIVERSITIES, ...MARINE_UNIVERSITIES];

/** 下一次捐赠多少钱；给了 seat 就算上出版物（273，M7-3）：每个研究图标少 1 元，最少 0 */
export function donationCost(state: GameState, seat?: Seat): number {
    const base = DONATION_COSTS[state.options.playerCount][state.board.donations] ?? DONATION_AFTER;
    if (seat === undefined || !state.players[seat].sponsors.includes("273")) return base;
    return Math.max(0, base - iconCount(state.players[seat], "science"));
}

/** 捐一次（已经查过钱够）：付钱、捐赠轨往前一格、+1 保护点；记下这个人捐了几次（欧洲会议 268 终局要数，M7-3） */
export function donate(state: GameState, seat: Seat, events: GameEvent[]) {
    const p = state.players[seat];
    const cost = donationCost(state, seat);
    p.money -= cost;
    state.board.donations += 1;
    p.donations = (p.donations ?? 0) + 1;
    events.push({ type: "donated", seat, cost });
    gainConservation(state, seat, 1, "捐赠", events);
}

/** 这项任务要放几个工人：0 = 做不了 */
export function workersNeeded(state: GameState, seat: Seat, task: AssociationTaskType): number {
    const n = state.players[seat].workersOnTask[task];
    if (n >= 3) return 0;
    return n === 0 ? 1 : 2;
}

export function validateAssociation(state: GameState, seat: Seat, x: number, tasks: AssociationTask[], donate?: boolean): RuleError | null {
    const err = validateMainAction(state, seat, x, "association");
    if (err !== null) return err;
    if (!Array.isArray(tasks) || tasks.length === 0) return "nothing-to-do";
    const upgraded = isUpgraded(state, seat, "association");
    if (!upgraded && (tasks.length > 1 || donate === true)) return tasks.length > 1 ? "too-many-tasks" : "needs-association-ii";
    if (new Set(tasks.map((t) => t.task)).size !== tasks.length) return "same-task-twice";
    const strength = strengthOf(state, seat, "association", x);
    if (tasks.reduce((s, t) => s + taskStrength(state, seat, t.task), 0) > strength) return "task-too-strong";
    // 在拷贝上真的做一遍：前一项任务的结果（声望变高、范围变大……）会影响后一项
    const copy = clone(state);
    beginMainAction(copy, seat, "association", x, []);
    return runAssociation(copy, seat, upgraded, tasks, donate === true, []);
}

export function applyAssociation(state: GameState, seat: Seat, x: number, tasks: AssociationTask[], donate?: boolean): GameEvent[] {
    const events: GameEvent[] = [];
    const upgraded = isUpgraded(state, seat, "association");
    const strength = strengthOf(state, seat, "association", x);
    beginMainAction(state, seat, "association", x, events);
    const err = runAssociation(state, seat, upgraded, tasks, donate === true, events);
    if (err !== null) throw new Error(`协会行动做不了：${err}`);
    // 捐了就结束，不再接着做（12-17 22:02；以前一条指令里带捐赠的写法捐完还能接着做任务）
    if (upgraded && donate !== true) {
        const used = tasks.reduce((s, t) => s + taskStrength(state, seat, t.task), 0);
        queueMoreAssociation(state, seat, strength - used, tasks.map((t) => t.task), false);
    }
    endMainAction(state, seat, "association");
    return events;
}

/** 一项任务要的强度：兽医（203）让保护项目只要 4（M5-3） */
export function taskStrength(state: GameState, seat: Seat, task: AssociationTaskType): number {
    if (task === "project" && owns(state.players[seat], "203")) return VETERINARIAN_PROJECT_STRENGTH;
    return TASK_STRENGTH[task];
}

// ---------- 协会 II 接着做（moreAssociation 决定） ----------

type MoreDecision = Extract<Decision, { kind: "moreAssociation" }>;
type MoreChoice = Extract<DecisionChoice, { kind: "moreAssociation" }>;

/** 协会板上、手牌里（II 面还有展示区）现在能做的每一项任务的候选（还没查强度、工人） */
export function associationTaskCandidates(state: GameState, seat: Seat, upgraded: boolean): AssociationTask[] {
    const tasks: AssociationTask[] = [{ task: "reputation" }];
    for (const continent of state.board.partnerZoos) tasks.push({ task: "partnerZoo", continent });
    for (const university of state.board.universities) tasks.push({ task: "university", university });
    for (const support of projectSupportOptions(state, seat, upgraded)) tasks.push({ task: "project", support });
    return tasks;
}

/** 接着做的这一项行不行：没做过这种、强度够、工人够、任务本身能做 */
export function validateMoreTask(state: GameState, seat: Seat, d: MoreDecision, t: AssociationTask): RuleError | null {
    if (d.done.includes(t.task)) return "same-task-twice";
    if (taskStrength(state, seat, t.task) > d.remaining) return "task-too-strong";
    const copy = clone(state);
    return runAssociation(copy, seat, true, [t], false, []);
}

/** 接着做还能做哪几项（具体到哪个伙伴动物园、哪张项目牌哪一档） */
export function moreAssociationTasks(state: GameState, seat: Seat, d: Pick<MoreDecision, "remaining" | "done">): AssociationTask[] {
    const full = { ...d, id: "", seat, kind: "moreAssociation" as const, donated: true };
    return associationTaskCandidates(state, seat, true).filter(
        (t) => !d.done.includes(t.task) && taskStrength(state, seat, t.task) <= d.remaining && validateMoreTask(state, seat, full, t) === null,
    );
}

/** 还有能做的任务、或者还能捐，排一个"接着做"的决定 */
function queueMoreAssociation(state: GameState, seat: Seat, remaining: number, done: AssociationTaskType[], donated: boolean) {
    const canDonate = !donated && state.players[seat].money >= donationCost(state, seat);
    if (!canDonate && moreAssociationTasks(state, seat, { remaining, done }).length === 0) return;
    state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "moreAssociation", remaining, done: [...done], donated });
}

export function validateMoreAssociation(state: GameState, seat: Seat, d: MoreDecision, choice: MoreChoice): RuleError | null {
    if (choice.task !== null && choice.task !== undefined) {
        if (choice.donate === true) return "wrong-choice"; // 捐赠单独回答
        return validateMoreTask(state, seat, d, choice.task);
    }
    if (choice.donate === true) {
        if (d.donated) return "wrong-choice";
        return state.players[seat].money >= donationCost(state, seat) ? null : "not-enough-money";
    }
    return null;
}

export function applyMoreAssociation(state: GameState, seat: Seat, d: MoreDecision, choice: MoreChoice, events: GameEvent[]) {
    if (choice.task !== null && choice.task !== undefined) {
        const err = runAssociation(state, seat, true, [choice.task], false, events);
        if (err !== null) throw new Error(`协会行动做不了：${err}`);
        queueMoreAssociation(state, seat, d.remaining - taskStrength(state, seat, choice.task.task), [...d.done, choice.task.task], d.donated);
        return;
    }
    if (choice.donate === true) runAssociation(state, seat, true, [], true, events);
}

function runAssociation(state: GameState, seat: Seat, upgraded: boolean, tasks: AssociationTask[], doDonate: boolean, events: GameEvent[]): RuleError | null {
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
    if (doDonate) {
        if (p.money < donationCost(state, seat)) return "not-enough-money";
        donate(state, seat, events);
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
    // 海洋世界的新大学（M7-4）：每人最多一所
    if (isMarineUniversity(university) && p.universities.some(isMarineUniversity)) return "already-have";
    if (!state.board.universities.includes(university)) return "not-available";
    return null;
}

/** 支持保护项目的候选（左边的标记只列最上面那个还在的，再加一个最下面那个，免得太多） */
export function projectSupportOptions(state: GameState, seat: Seat, upgraded: boolean): ProjectSupport[] {
    const p = state.players[seat];
    const left = zooMap(p.map).leftSide.map((_, i) => i).filter((i) => !p.leftTaken.includes(i));
    if (left.length === 0) return [];
    const tokens = [...new Set([left[0], left[left.length - 1]])];
    const sources: { card: string; from: ProjectSupport["from"] }[] = [
        ...state.board.baseProjects.map((x) => ({ card: x.card, from: "board" as const })),
        ...state.board.projects.map((x) => ({ card: x.card, from: "board" as const })),
        ...p.hand.filter((c) => projectById(c) !== undefined).map((card) => ({ card, from: "hand" as const })),
    ];
    if (upgraded) {
        state.board.display.forEach((c, i) => {
            if (c !== null && projectById(c) !== undefined) sources.push({ card: c, from: i });
        });
    }
    const out: ProjectSupport[] = [];
    for (const src of sources) {
        const card = projectById(src.card)!;
        const releases = card.type === "Release" ? p.animals.map((a) => a.card) : [undefined];
        // 基础项目还能用万能图标的赞助商（215 / 218，牌上还有标记）多算 1 个图标
        const wildcards: (string | undefined)[] = [
            undefined,
            ...(card.type === "Base" ? WILDCARD_SPONSORS.filter((w) => owns(p, w) && (p.sponsorTokens?.[w] ?? 0) >= 1) : []),
            // "基础项目 +1"板块（海洋世界，M7-4）
            ...(card.type === "Base" && (p.keptTiles ?? []).includes("baseIcon") ? ["tile"] : []),
        ];
        for (let slot = 0; slot < card.slots.length; slot++) {
            for (const token of tokens) {
                for (const release of releases) {
                    for (const wildcard of wildcards) out.push({ ...src, slot, token, ...(release ? { release } : {}), ...(wildcard ? { wildcard } : {}) });
                }
            }
        }
    }
    return out;
}

/** 拿一个伙伴动物园：板上拿走，放到地图右边最下面的空格，那格印着奖励就拿 */
export function gainPartnerZoo(state: GameState, seat: Seat, continent: ContinentTag, events: GameEvent[]) {
    const p = state.players[seat];
    state.board.partnerZoos = state.board.partnerZoos.filter((c) => c !== continent);
    const index = p.partnerZoos.length;
    p.partnerZoos.push(continent);
    events.push({ type: "partnerZoo", seat, continent });
    // 伙伴动物园的大洲图标也算打出了图标（12-18 00:10 定的）
    iconsPlayed(state, seat, [continent], events);
    const bonus = zooMap(p.map).partnerZooSpaces[index];
    if (bonus) takeMapBonus(state, seat, bonus, `第 ${index + 1} 个伙伴动物园`, events);
}

/** 拿一所大学：板上拿走，大学自己的声望，地图右边那格印着奖励就拿 */
export function gainUniversity(state: GameState, seat: Seat, university: UniversityId, events: GameEvent[]) {
    const p = state.players[seat];
    // 新大学（M7-4）：泛用大学从板上拿走（6 种都不能拿了），休息时放回来
    state.board.universities = state.board.universities.filter((u) => u !== university && !(isMarineUniversity(university) && isMarineUniversity(u)));
    const index = p.universities.length;
    p.universities.push(university);
    events.push({ type: "university", seat, university });
    // 大学的研究图标也算打出了图标（12-18 00:10 定的）；新大学还有一个动物图标
    const animal = isMarineUniversity(university) ? [MARINE_UNIVERSITY_TAG[university] as Tag] : [];
    iconsPlayed(state, seat, [...Array<Tag>(UNIVERSITY_SCIENCE_ICONS[university]).fill("science"), ...animal], events);
    // 新大学：从牌库一张张翻，第一张带那种动物图标的进手牌，翻过的按顺序放回牌库底
    if (isMarineUniversity(university)) {
        const tag = MARINE_UNIVERSITY_TAG[university];
        revealUntil(state, seat, (c) => (animalById(c)?.tags ?? sponsorById(c)?.tags ?? []).includes(tag), "university", "MARINE_UNIVERSITY", events, "bottom");
    }
    const reputation = university === "handLimit" ? 1 : university === "science1reputation2" ? 2 : 0;
    const bonus = zooMap(p.map).universitySpaces[index];
    // 地图这格是升级行动卡、声望又会卡在 9（卡牌行动卡还没升级）：声望先不加，排成"晚点拿的声望"，
    // 和升级一起摆着让玩家选先后（12-18 11:53）
    const upgradeFirst =
        bonus === "upgrade" &&
        reputation > 0 &&
        p.actionSlots.some((c) => !c.upgraded) &&
        reputationCap(state, seat) < REPUTATION_MAX &&
        p.reputation + reputation > reputationCap(state, seat);
    if (reputation > 0 && !upgradeFirst) gainReputation(state, seat, reputation, "大学", events);
    if (bonus) takeMapBonus(state, seat, bonus, `第 ${index + 1} 所大学`, events);
    if (upgradeFirst) state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "laterReputation", amount: reputation, why: "大学" });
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
    state.board.universities = ALL_BASE_UNIVERSITIES.filter((u) => !everyone((p) => p.universities, u));
    // 海洋世界：泛用大学放回去——旁边还没人拿走的几种又能拿（M7-4）
    if (state.options.marine) {
        const taken = new Set(state.players.flatMap((p) => p.universities));
        state.board.universities.push(...MARINE_UNIVERSITIES.filter((u) => !taken.has(u)));
    }
    events.push({ type: "associationReset", partnerZoos: [...state.board.partnerZoos], universities: [...state.board.universities] });
}

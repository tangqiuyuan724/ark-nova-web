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
import { gainConservation, gainReputation, gainXTokens, reputationCap } from "./resources.js";
import { beginMainAction, cardState, endMainAction, isUpgraded, strengthOf, validateMainAction } from "./turn.js";
import { variantNow, variantOfCard } from "./variants.js";
import { reputationRange } from "./display.js";
import { ACTION_TYPES } from "./constants.js";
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
export function donate(state: GameState, seat: Seat, events: GameEvent[], cost = donationCost(state, seat)) {
    const p = state.players[seat];
    p.money -= cost;
    state.board.donations += 1;
    p.donations = (p.donations ?? 0) + 1;
    events.push({ type: "donated", seat, cost });
    gainConservation(state, seat, 1, "捐赠", events);
}

/**
 * 这项任务要放几个工人：0 = 做不了。照常是 0 → 1 个、1 → 2 个、3 个就满了；
 * 生人协（变体协会 2，M7-5-3）雇来的、多放的会让格子上是 2 个或更多：也当满了（说明里"已经有了 2 个事务员，休息前不能再做"）
 */
export function workersNeeded(state: GameState, seat: Seat, task: AssociationTaskType): number {
    const n = state.players[seat].workersOnTask[task];
    return n === 0 ? 1 : n === 1 ? 2 : 0;
}

// ---------- 变体协会卡（M7-5-3） ----------

/** 伙伴动物园每种几块、大学每种几所（规则书配件表：伙伴动物园 20 块、大学 12 所） */
export const PARTNER_ZOO_COPIES = 4;
export const UNIVERSITY_COPIES = 4;
/** 每人最多几所大学（地图上 3 格基础大学 + 1 格新大学） */
export const MAX_UNIVERSITIES = 4;
/** 生人协 I：雇新工人要的强度（说明："在强度 5 时"）；II：每多放 1 个工人任务强度要求少几 */
export const HIRE_STRENGTH = 5;
export const EXTRA_WORKER_STRENGTH = 2;
/** 果断协 I：强度几才能什么都不做、再做一个行动 */
export const PASS_STRENGTH = 5;

/** 这项任务的工人放在哪一格（雇新工人放在保护项目上） */
export const taskType = (t: AssociationTask): AssociationTaskType => (t.task === "hire" ? "project" : t.task);

const assocVariant = (state: GameState, seat: Seat) => ({ v: variantNow(state, seat, "association"), up: state.variantAction?.upgraded === true });

/** 这项任务实际要的强度：生人协 II 多放的工人每个 −2（不低于 0）；雇新工人是 5 */
export function taskNeed(state: GameState, seat: Seat, t: AssociationTask): number {
    const base = t.task === "hire" ? HIRE_STRENGTH : taskStrength(state, seat, t.task);
    return Math.max(0, base - EXTRA_WORKER_STRENGTH * (t.extra ?? 0));
}

/** 这次协会行动捐赠要多少钱：协 X II 面手上每有 1 个 X 标记少 1 元（不用弃掉） */
export function actionDonationCost(state: GameState, seat: Seat): number {
    const { v, up } = assocVariant(state, seat);
    const cost = donationCost(state, seat);
    return v === 3 && up ? Math.max(0, cost - state.players[seat].xTokens) : cost;
}

/** 供应堆里还有几块这个大洲的伙伴动物园（4 块减去协会板上的、大家已经拿走的） */
export function partnerZooSupply(state: GameState, continent: ContinentTag): number {
    const owned = state.players.reduce((n, p) => n + p.partnerZoos.filter((c) => c === continent).length, 0);
    return PARTNER_ZOO_COPIES - owned - (state.board.partnerZoos.includes(continent) ? 1 : 0);
}

/** 供应堆里还有几所这种大学；新大学（海洋）每种只有 1 所，没人拿过就有 */
export function universitySupply(state: GameState, university: UniversityId): number {
    const owned = state.players.reduce((n, p) => n + p.universities.filter((u) => u === university).length, 0);
    if (isMarineUniversity(university)) return 1; // 新大学：拿过的也能再拿（12-18 20:26）
    return UNIVERSITY_COPIES - owned - (state.board.universities.includes(university) ? 1 : 0);
}

export function validateAssociation(state: GameState, seat: Seat, x: number, tasks: AssociationTask[], donate?: boolean, pass?: boolean): RuleError | null {
    const err = validateMainAction(state, seat, x, "association");
    if (err !== null) return err;
    const upgraded = isUpgraded(state, seat, "association");
    const strength = strengthOf(state, seat, "association", x);
    // 果断协 I（变体 4）：强度 5 可以什么都不做，再做一个行动（不要工人）
    if (pass === true) {
        if (!Array.isArray(tasks) || tasks.length > 0 || donate === true) return "wrong-choice";
        return (cardState(state, seat, "association").variant ?? 0) === 4 && !upgraded && strength >= PASS_STRENGTH ? null : "wrong-choice";
    }
    if (!Array.isArray(tasks) || tasks.length === 0) return "nothing-to-do";
    if (!upgraded && (tasks.length > 1 || donate === true)) return tasks.length > 1 ? "too-many-tasks" : "needs-association-ii";
    if (new Set(tasks.map(taskType)).size !== tasks.length) return "same-task-twice";
    // 在拷贝上真的做一遍：前一项任务的结果（声望变高、范围变大……）会影响后一项
    const copy = clone(state);
    beginMainAction(copy, seat, "association", x, []);
    if (tasks.reduce((s, t) => s + taskNeed(copy, seat, t), 0) > strength) return "task-too-strong";
    return runAssociation(copy, seat, upgraded, tasks, donate === true, []);
}

export function applyAssociation(state: GameState, seat: Seat, x: number, tasks: AssociationTask[], donate?: boolean, pass?: boolean): GameEvent[] {
    const events: GameEvent[] = [];
    const upgraded = isUpgraded(state, seat, "association");
    const strength = strengthOf(state, seat, "association", x);
    beginMainAction(state, seat, "association", x, events);
    if (pass === true) {
        // 果断协 I：卡照常挪到 1 号位，再做一个行动（哪张卡都行，也能改成拿 X 标记，和"果断"一样）
        endMainAction(state, seat, "association");
        state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "extraAction", cards: [...ACTION_TYPES], xToken: true, from: { card: "V:association_4", keyword: "DETERMINATION" } });
        return events;
    }
    const err = runAssociation(state, seat, upgraded, tasks, donate === true, events);
    if (err !== null) throw new Error(`协会行动做不了：${err}`);
    // 协 X I（变体 3）：强度比这项任务要的高（不只是相等），拿 1 个 X 标记
    const { v } = assocVariant(state, seat);
    if (v === 3 && !upgraded && strength > taskNeed(state, seat, tasks[0])) gainXTokens(state, seat, 1, "协 X", events);
    // 捐了就结束，不再接着做（12-17 22:02；以前一条指令里带捐赠的写法捐完还能接着做任务）
    if (upgraded && donate !== true) {
        const used = tasks.reduce((s, t) => s + taskNeed(state, seat, t), 0);
        queueMoreAssociation(state, seat, strength - used, tasks.map(taskType), false);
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
    // 重复协（变体 1）：伙伴动物园（II 面还有大学）从供应堆拿，板上有没有都行（M7-5-3）
    const variant = variantOfCard(state, seat, "association");
    const zoos: ContinentTag[] = variant === 1 ? ([...CONTINENT_TAGS] as ContinentTag[]) : state.board.partnerZoos;
    const universities = variant === 1 && upgraded ? [...ALL_UNIVERSITIES] : state.board.universities;
    for (const continent of zoos) tasks.push({ task: "partnerZoo", continent });
    for (const university of universities) tasks.push({ task: "university", university });
    for (const support of projectSupportOptions(state, seat, upgraded)) tasks.push({ task: "project", support });
    // 生人协 I：雇新工人；II：每项都可以多放 1 个工人（列一种，免得太多）
    if (variant === 2 && !upgraded) tasks.push({ task: "hire" });
    if (variant === 2 && upgraded) tasks.push(...tasks.filter((t, i) => tasks.findIndex((x) => taskType(x) === taskType(t)) === i).map((t) => ({ ...t, extra: 1 })));
    return tasks;
}

/** 接着做的这一项行不行：没做过这种、强度够、工人够、任务本身能做 */
export function validateMoreTask(state: GameState, seat: Seat, d: MoreDecision, t: AssociationTask): RuleError | null {
    if (d.done.includes(taskType(t))) return "same-task-twice";
    if (taskNeed(state, seat, t) > d.remaining) return "task-too-strong";
    const copy = clone(state);
    return runAssociation(copy, seat, true, [t], false, []);
}

/** 接着做还能做哪几项（具体到哪个伙伴动物园、哪张项目牌哪一档） */
export function moreAssociationTasks(state: GameState, seat: Seat, d: Pick<MoreDecision, "remaining" | "done">): AssociationTask[] {
    const full = { ...d, id: "", seat, kind: "moreAssociation" as const, donated: true };
    return associationTaskCandidates(state, seat, true).filter(
        (t) => !d.done.includes(taskType(t)) && taskNeed(state, seat, t) <= d.remaining && validateMoreTask(state, seat, full, t) === null,
    );
}

/** 还有能做的任务、或者还能捐（果断协 II 还能拿牌代替捐赠），排一个"接着做"的决定 */
function queueMoreAssociation(state: GameState, seat: Seat, remaining: number, done: AssociationTaskType[], donated: boolean) {
    const canDonate = !donated && state.players[seat].money >= actionDonationCost(state, seat);
    const { v, up } = assocVariant(state, seat);
    const canTakeCard = !donated && v === 4 && up && done.length > 0;
    if (!canDonate && !canTakeCard && moreAssociationTasks(state, seat, { remaining, done }).length === 0) return;
    state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "moreAssociation", remaining, done: [...done], donated, ...(canTakeCard ? { canTakeCard: true } : {}) });
}

export function validateMoreAssociation(state: GameState, seat: Seat, d: MoreDecision, choice: MoreChoice): RuleError | null {
    if (choice.task !== null && choice.task !== undefined) {
        if (choice.donate === true) return "wrong-choice"; // 捐赠单独回答
        return validateMoreTask(state, seat, d, choice.task);
    }
    if (choice.takeCard === true) {
        if (choice.donate === true || d.donated || d.canTakeCard !== true) return "wrong-choice";
        return null;
    }
    if (choice.donate === true) {
        if (d.donated) return "wrong-choice";
        return state.players[seat].money >= actionDonationCost(state, seat) ? null : "not-enough-money";
    }
    return null;
}

export function applyMoreAssociation(state: GameState, seat: Seat, d: MoreDecision, choice: MoreChoice, events: GameEvent[]) {
    if (choice.task !== null && choice.task !== undefined) {
        const err = runAssociation(state, seat, true, [choice.task], false, events);
        if (err !== null) throw new Error(`协会行动做不了：${err}`);
        queueMoreAssociation(state, seat, d.remaining - taskNeed(state, seat, choice.task), [...d.done, taskType(choice.task)], d.donated);
        return;
    }
    // 果断协 II：拿 1 张牌（牌库或声望范围内）代替捐赠，拿完就结束
    if (choice.takeCard === true) {
        state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "drawCards", remaining: 1, range: reputationRange(state, seat), thenDiscard: 0 });
        return;
    }
    if (choice.donate === true) runAssociation(state, seat, true, [], true, events);
}

function runAssociation(state: GameState, seat: Seat, upgraded: boolean, tasks: AssociationTask[], doDonate: boolean, events: GameEvent[]): RuleError | null {
    const p = state.players[seat];
    const { v, up } = assocVariant(state, seat);
    for (const t of tasks) {
        // 生人协（变体 2）：I 面雇新工人、II 面多放工人，别的卡不行
        if (t.task === "hire" && !(v === 2 && !up)) return "wrong-choice";
        if (t.extra !== undefined && (!(v === 2 && up) || !Number.isInteger(t.extra) || t.extra < 1)) return "wrong-choice";
        const needed = workersNeeded(state, seat, taskType(t));
        if (needed === 0) return "task-full";
        const workers = needed + (t.extra ?? 0);
        if (p.workers.active < workers) return "no-workers";
        // 一项任务上最多 3 个工人（生人协多放的、雇的也算）
        if (p.workersOnTask[taskType(t)] + workers + (t.task === "hire" ? 1 : 0) > 3) return "task-full";
        if (t.task === "hire" && p.workers.lying < 1) return "no-workers";
        const err = checkTask(state, seat, t, upgraded);
        if (err !== null) return err;
        p.workers.active -= workers;
        p.workers.onBoard += workers;
        p.workersOnTask[taskType(t)] += workers;
        events.push({ type: "associationTask", seat, task: taskType(t), workers });
        doTask(state, seat, t, events);
    }
    if (doDonate) {
        const cost = actionDonationCost(state, seat);
        if (p.money < cost) return "not-enough-money";
        donate(state, seat, events, cost);
    }
    return null;
}

function checkTask(state: GameState, seat: Seat, t: AssociationTask, upgraded: boolean): RuleError | null {
    // 重复协（变体 1）：伙伴动物园从供应堆拿；II 面大学也是
    const { v, up } = assocVariant(state, seat);
    switch (t.task) {
        case "reputation":
            return null;
        case "partnerZoo":
            return checkPartnerZoo(state, seat, t.continent, upgraded, v === 1);
        case "university":
            return checkUniversity(state, seat, t.university, v === 1 && up);
        case "project":
            return validateSupport(state, seat, t.support, upgraded);
        case "hire":
            return null;
    }
}

function doTask(state: GameState, seat: Seat, t: AssociationTask, events: GameEvent[]) {
    const { v, up } = assocVariant(state, seat);
    switch (t.task) {
        case "reputation":
            return gainReputation(state, seat, REPUTATION_TASK, "协会：声望", events);
        case "partnerZoo":
            return gainPartnerZoo(state, seat, t.continent, events, v === 1);
        case "university":
            return gainUniversity(state, seat, t.university, events, v === 1 && up);
        case "project":
            return supportProject(state, seat, t.support, events);
        case "hire": {
            // 生人协 I：雇 1 个新工人，和做这项的工人放在一起，休息时一起收回
            const p = state.players[seat];
            p.workers.lying -= 1;
            p.workers.onBoard += 1;
            p.workersOnTask.project += 1;
            events.push({ type: "gain", seat, what: "worker", amount: 1, why: "生人协" });
            return;
        }
    }
}

/** 能不能拿这个伙伴动物园（协会任务、奖励板块共用）。associationUpgraded：第 3、4 个要协会 II */
/** fromSupply：重复协（变体协会 1，M7-5-3）从供应堆拿，已经有的也能再拿 */
export function checkPartnerZoo(state: GameState, seat: Seat, continent: ContinentTag, associationUpgraded: boolean, fromSupply = false): RuleError | null {
    const p = state.players[seat];
    if (!(CONTINENT_TAGS as readonly string[]).includes(continent)) return "wrong-choice";
    if (fromSupply) {
        if (partnerZooSupply(state, continent) <= 0) return "not-available";
    } else {
        if (p.partnerZoos.includes(continent)) return "already-have";
        if (!state.board.partnerZoos.includes(continent)) return "not-available";
    }
    if (p.partnerZoos.length >= MAX_PARTNER_ZOOS) return "too-many-partner-zoos";
    if (p.partnerZoos.length >= PARTNER_ZOO_NEEDS_II_FROM && !associationUpgraded) return "needs-association-ii";
    return null;
}

/**
 * fromSupply：重复协 II（变体协会 1，M7-5-3）从供应堆拿，已经有的也能再拿。
 * 新大学从板旁边拿、泛用大学留着；拿过的新大学也能再拿，"每人最多一所"不管（12-18 20:26 你定的）
 */
export function checkUniversity(state: GameState, seat: Seat, university: UniversityId, fromSupply = false): RuleError | null {
    const p = state.players[seat];
    if (!ALL_UNIVERSITIES.includes(university)) return "wrong-choice";
    if (fromSupply) {
        if (state.options.marine !== true && isMarineUniversity(university)) return "wrong-choice";
        if (universitySupply(state, university) <= 0) return "not-available";
        // 地图上只有 3 个放基础大学的格；连新大学一共最多 4 所
        if (!isMarineUniversity(university) && p.universities.filter((u) => !isMarineUniversity(u)).length >= ALL_BASE_UNIVERSITIES.length) return "too-many-universities";
        if (p.universities.length >= MAX_UNIVERSITIES) return "too-many-universities";
        return null;
    }
    // 海洋世界的新大学（M7-4）：每人最多一所
    if (isMarineUniversity(university) && p.universities.some(isMarineUniversity)) return "already-have";
    if (p.universities.includes(university)) return "already-have";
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
export function gainPartnerZoo(state: GameState, seat: Seat, continent: ContinentTag, events: GameEvent[], fromSupply = false) {
    const p = state.players[seat];
    if (!fromSupply) state.board.partnerZoos = state.board.partnerZoos.filter((c) => c !== continent);
    const index = p.partnerZoos.length;
    p.partnerZoos.push(continent);
    events.push({ type: "partnerZoo", seat, continent });
    // 伙伴动物园的大洲图标也算打出了图标（12-18 00:10 定的）
    iconsPlayed(state, seat, [continent], events);
    const bonus = zooMap(p.map).partnerZooSpaces[index];
    if (bonus) takeMapBonus(state, seat, bonus, `第 ${index + 1} 个伙伴动物园`, events);
}

/** 拿一所大学：板上拿走，大学自己的声望，地图右边那格印着奖励就拿 */
export function gainUniversity(state: GameState, seat: Seat, university: UniversityId, events: GameEvent[], fromSupply = false) {
    const p = state.players[seat];
    // 新大学（M7-4）：泛用大学从板上拿走（6 种都不能拿了），休息时放回来。
    // 重复协 II 从供应堆拿（M7-5-3）：协会板上的不动（新大学拿过的也能再拿，泛用大学留着，12-18 20:26）
    if (!fromSupply) state.board.universities = state.board.universities.filter((u) => u !== university && !(isMarineUniversity(university) && isMarineUniversity(u)));
    const index = p.universities.length;
    p.universities.push(university);
    events.push({ type: "university", seat, university });
    // 大学的研究图标也算打出了图标（12-18 00:10 定的）；新大学还有一个动物图标
    const animal = isMarineUniversity(university) ? [MARINE_UNIVERSITY_TAG[university] as Tag] : [];
    iconsPlayed(state, seat, [...Array<Tag>(UNIVERSITY_SCIENCE_ICONS[university]).fill("science"), ...animal], events);
    // 新大学：从牌库一张张翻，第一张带那种动物图标的进手牌，翻过的按顺序放回牌库底
    if (isMarineUniversity(university)) {
        const tag = MARINE_UNIVERSITY_TAG[university];
        revealUntil(state, seat, (c) => (animalById(c)?.tags ?? sponsorById(c)?.tags ?? []).includes(tag), "university", "MARINE_UNIVERSITY", events, "bottom", true);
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
    // 一种一共 4 块（4 所），都被拿走了就补不上（重复协能拿重复的，M7-5-3）
    const ownedZoos = (c: ContinentTag) => state.players.reduce((n, p) => n + p.partnerZoos.filter((x) => x === c).length, 0);
    const ownedUnis = (u: UniversityId) => state.players.reduce((n, p) => n + p.universities.filter((x) => x === u).length, 0);
    state.board.partnerZoos = (CONTINENT_TAGS as ContinentTag[]).filter((c) => !everyone((p) => p.partnerZoos, c) && ownedZoos(c) < PARTNER_ZOO_COPIES);
    state.board.universities = ALL_BASE_UNIVERSITIES.filter((u) => !everyone((p) => p.universities, u) && ownedUnis(u) < UNIVERSITY_COPIES);
    // 海洋世界：泛用大学放回去——旁边还没人拿走的几种又能拿（M7-4）
    if (state.options.marine) {
        const taken = new Set(state.players.flatMap((p) => p.universities));
        state.board.universities.push(...MARINE_UNIVERSITIES.filter((u) => !taken.has(u)));
    }
    events.push({ type: "associationReset", partnerZoos: [...state.board.partnerZoos], universities: [...state.board.universities] });
}

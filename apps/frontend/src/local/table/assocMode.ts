// 协会行动在桌面上点（M2-4）。
//  - 协会板上点任务：声望（2）、某个伙伴动物园（3）、某所大学（4）；保护项目（5）点项目牌（协会板上的、手牌里的、II 面还有展示区的）
//  - I 面只做 1 项：点别的就换掉；II 面能做好几项不同的，强度加起来 ≤ 行动强度，还能捐 1 次
//  - 保护项目要挑齐：哪张牌 → 哪一档 → 地图左边拿哪个标记 →（放归野外）放走哪只。挑齐了才算一项任务
// 能不能点都拿整条指令问 validateMove，界面不重复写规则；挑项目的档、动物先用引擎的 validateSupport 筛（不用拷贝局面，快）。
import {
    animalById,
    isUpgraded,
    projectById,
    reputationRange,
    strengthOf,
    TASK_STRENGTH,
    validateMove,
    validateSupport,
    zooMap,
    type AssociationTask,
    type AssociationTaskType,
    type ContinentTag,
    type GameState,
    type Move,
    type ProjectSupport,
    type RuleError,
    type Seat,
    type UniversityId,
} from "@ark/engine";

import { setAct, useAct, type ActMode, type SupportDraft } from "./actMode";

export type AssocAct = Extract<ActMode, { kind: "association" }>;

export const assocUpgraded = (state: GameState, seat: Seat) => isUpgraded(state, seat, "association");
export const assocStrength = (state: GameState, m: AssocAct) => strengthOf(state, m.seat, "association", m.x);

/** 挑齐了的保护项目 → 一项任务；没挑齐是 null */
export function draftTask(d: SupportDraft | null): AssociationTask | null {
    if (d === null || d.slot === null || d.token === null) return null;
    const card = projectById(d.card);
    if (card?.type === "Release" && d.release === null) return null;
    const support: ProjectSupport = { card: d.card, from: d.from, slot: d.slot, token: d.token, ...(d.release ? { release: d.release } : {}) };
    return { task: "project", support };
}

/** 这次要做的全部任务（保护项目放最后：先做的声望可能让声望范围变大） */
export function tasksOf(m: AssocAct): AssociationTask[] {
    const p = draftTask(m.draft);
    return p ? [...m.tasks, p] : m.tasks;
}

export function assocMove(m: AssocAct, tasks = tasksOf(m), donate = m.donate): Move {
    return { t: "association", x: m.x, tasks, ...(donate ? { donate: true } : {}) };
}

/** 任务强度用了多少 */
export const usedStrength = (m: AssocAct) => tasksOf(m).reduce((s, t) => s + TASK_STRENGTH[t.task], 0);

/** 加一项任务：I 面换掉原来的；II 面换掉同一种的 */
function withTask(tasks: AssociationTask[], upgraded: boolean, t: AssociationTask): AssociationTask[] {
    if (!upgraded) return [t];
    return [...tasks.filter((x) => x.task !== t.task), t];
}

const same = (a: AssociationTask, b: AssociationTask) => JSON.stringify(a) === JSON.stringify(b);

/** 协会板上的一个任务（声望、某个伙伴动物园、某所大学）现在是什么样：选中了 / 能点 / 点不了（原因） */
export function taskState(state: GameState, m: AssocAct, t: AssociationTask): { on: boolean; err: RuleError | null } {
    if (m.tasks.some((x) => same(x, t))) return { on: true, err: null };
    const upgraded = assocUpgraded(state, m.seat);
    const others = upgraded ? m.tasks : [];
    const draft = upgraded ? draftTask(m.draft) : null;
    const tasks = [...withTask(others, upgraded, t), ...(draft ? [draft] : [])];
    return { on: false, err: validateMove(state, m.seat, assocMove(m, tasks, upgraded && m.donate)) };
}

/** 点协会板上的一个任务：选中的再点取消 */
export function toggleTask(state: GameState, t: AssociationTask) {
    const m = useAct.getState().mode;
    if (m?.kind !== "association") return;
    if (m.tasks.some((x) => same(x, t))) {
        setAct({ ...m, tasks: m.tasks.filter((x) => !same(x, t)) });
        return;
    }
    const upgraded = assocUpgraded(state, m.seat);
    setAct({ ...m, tasks: withTask(m.tasks, upgraded, t), draft: upgraded ? m.draft : null });
}

export function setDonate(donate: boolean) {
    const m = useAct.getState().mode;
    if (m?.kind === "association") setAct({ ...m, donate });
}

// ---------- 保护项目 ----------

/** 地图左边还没拿走的标记格 */
export function freeTokens(state: GameState, seat: Seat): number[] {
    const p = state.players[seat];
    return zooMap(p.map)
        .leftSide.map((_, i) => i)
        .filter((i) => !p.leftTaken.includes(i));
}

/** 能拿来支持的项目牌从哪来：协会板上的、手牌里的、II 面还有声望范围内的展示区 */
export function projectSources(state: GameState, seat: Seat): { card: string; from: SupportDraft["from"] }[] {
    const b = state.board;
    const out: { card: string; from: SupportDraft["from"] }[] = [
        ...b.projects.map((x) => ({ card: x.card, from: "board" as const })),
        ...b.baseProjects.map((x) => ({ card: x.card, from: "board" as const })),
        ...state.players[seat].hand.filter((c) => projectById(c) !== undefined).map((card) => ({ card, from: "hand" as const })),
    ];
    if (assocUpgraded(state, seat)) {
        const range = reputationRange(state, seat);
        b.display.forEach((c, i) => {
            if (c !== null && i < range && projectById(c) !== undefined) out.push({ card: c, from: i });
        });
    }
    return out;
}

/** 放归野外：这一档能放走哪几只 */
export function releaseChoices(state: GameState, seat: Seat, card: string, from: SupportDraft["from"], slot: number, token: number): string[] {
    const upgraded = assocUpgraded(state, seat);
    return state.players[seat].animals
        .map((a) => a.card)
        .filter((release) => validateSupport(state, seat, { card, from, slot, token, release }, upgraded) === null);
}

/** 这张项目牌每一档能不能支持（标记先按第一个空的算；放归野外要有能放走的动物） */
export function slotChecks(state: GameState, seat: Seat, card: string, from: SupportDraft["from"]): (RuleError | null)[] {
    const c = projectById(card);
    const tokens = freeTokens(state, seat);
    if (!c) return [];
    return c.slots.map((_, slot) => {
        if (tokens.length === 0) return "token-taken";
        const token = tokens[0];
        if (c.type === "Release") {
            if (releaseChoices(state, seat, card, from, slot, token).length > 0) return null;
            return validateSupport(state, seat, { card, from, slot, token, release: "" }, assocUpgraded(state, seat)) ?? "condition-not-met-project";
        }
        return validateSupport(state, seat, { card, from, slot, token }, assocUpgraded(state, seat));
    });
}

/** 一个挑齐了的、能做的样子（用来问"保护项目这一项现在加不加得进去"：强度、工人、钱） */
function sampleSupport(state: GameState, seat: Seat, card: string, from: SupportDraft["from"]): ProjectSupport | null {
    const checks = slotChecks(state, seat, card, from);
    const slot = checks.findIndex((e) => e === null);
    if (slot < 0) return null;
    const token = freeTokens(state, seat)[0];
    const release = projectById(card)!.type === "Release" ? releaseChoices(state, seat, card, from, slot, token)[0] : undefined;
    return { card, from, slot, token, ...(release ? { release } : {}) };
}

/** 这张项目牌现在能不能点来支持（能的话返回 null） */
export function projectCardCheck(state: GameState, m: AssocAct, card: string, from: SupportDraft["from"]): RuleError | null {
    const s = sampleSupport(state, m.seat, card, from);
    if (s === null) return slotChecks(state, m.seat, card, from).find((e) => e !== null) ?? "condition-not-met-project";
    const upgraded = assocUpgraded(state, m.seat);
    const tasks: AssociationTask[] = [...(upgraded ? m.tasks : []), { task: "project", support: s }];
    return validateMove(state, m.seat, assocMove(m, tasks, upgraded && m.donate));
}

/** 点了一张项目牌：开始挑（I 面会换掉别的任务）；同一张再点取消 */
export function pickProject(state: GameState, card: string, from: SupportDraft["from"]) {
    const m = useAct.getState().mode;
    if (m?.kind !== "association") return;
    if (m.draft && m.draft.card === card && m.draft.from === from) {
        setAct({ ...m, draft: null });
        return;
    }
    const upgraded = assocUpgraded(state, m.seat);
    const checks = slotChecks(state, m.seat, card, from);
    const ok = checks.flatMap((e, i) => (e === null ? [i] : []));
    const tokens = freeTokens(state, m.seat);
    const draft: SupportDraft = { card, from, slot: ok.length === 1 ? ok[0] : null, token: tokens.length === 1 ? tokens[0] : null, release: null };
    setAct({ ...m, tasks: upgraded ? m.tasks.filter((t) => t.task !== "project") : [], draft: autoRelease(state, m.seat, draft) });
}

/** 放归野外只有一只能放走时，替你选上 */
function autoRelease(state: GameState, seat: Seat, d: SupportDraft): SupportDraft {
    if (projectById(d.card)?.type !== "Release" || d.slot === null) return { ...d, release: null };
    const token = d.token ?? freeTokens(state, seat)[0];
    const r = releaseChoices(state, seat, d.card, d.from, d.slot, token);
    return { ...d, release: d.release !== null && r.includes(d.release) ? d.release : r.length === 1 ? r[0] : null };
}

export function setDraft(state: GameState, patch: Partial<SupportDraft>) {
    const m = useAct.getState().mode;
    if (m?.kind !== "association" || m.draft === null) return;
    setAct({ ...m, draft: autoRelease(state, m.seat, { ...m.draft, ...patch }) });
}

// ---------- 决定：奖励板块拿大学 / 伙伴动物园 ----------

export type BoardPickDecision = { id: string; kind: "takeUniversity" | "takePartnerZoo" };

export function boardPickDecision(state: GameState, seat: Seat | null): BoardPickDecision | null {
    if (seat === null) return null;
    const d = state.pending.find((x) => x.seat === seat && (x.kind === "takeUniversity" || x.kind === "takePartnerZoo"));
    return d ? { id: d.id, kind: d.kind as BoardPickDecision["kind"] } : null;
}

export const takeZooMove = (id: string, continent: ContinentTag | null): Move => ({ t: "decide", id, choice: { kind: "takePartnerZoo", continent } });
export const takeUniMove = (id: string, university: UniversityId | null): Move => ({ t: "decide", id, choice: { kind: "takeUniversity", university } });

/** 任务的中文（面板上列出来） */
export function taskLabel(t: AssociationTask, labels: { zoo: (c: ContinentTag) => string; uni: (u: UniversityId) => string; card: (id: string) => string }): string {
    switch (t.task) {
        case "reputation":
            return "声望 +2";
        case "partnerZoo":
            return `伙伴动物园：${labels.zoo(t.continent)}`;
        case "university":
            return `大学：${labels.uni(t.university)}`;
        case "project":
            return `支持「${labels.card(t.support.card)}」第 ${t.support.slot + 1} 档${t.support.release ? `，放走「${labels.card(t.support.release)}」` : ""}`;
    }
}

export const TASK_NAME: Record<AssociationTaskType, string> = { reputation: "声望", partnerZoo: "伙伴动物园", university: "大学", project: "保护项目" };

/** 动物多大（放归野外的档按大小分） */
export const animalSize = (id: string) => animalById(id)?.size ?? 0;

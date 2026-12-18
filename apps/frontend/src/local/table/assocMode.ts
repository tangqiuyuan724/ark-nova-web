// 协会行动在桌面上点（M2-4；12-17 改成点了就做）。
//  - 协会板上点任务：声望（2）、某个伙伴动物园（3）、某所大学（4）；保护项目（5）点项目牌（协会板上的、手牌里的、II 面还有展示区的）
//  - 点了马上做：I 面做完这一项就结束；II 面做完一项，引擎排一个"接着做"的决定（moreAssociation），
//    桌面上接着高亮还能做的任务（没做过的那几种、强度 ≤ 剩下的），直到没有能做的，再高亮捐赠格问捐不捐
//  - 保护项目要挑齐：哪张牌 → 哪一档 → 地图左边拿哪个标记 →（放归野外）放走哪只。挑齐了马上做
// 能不能点都拿整条指令问 validateMove，界面不重复写规则；挑项目的档、动物先用引擎的 validateSupport 筛（不用拷贝局面，快）。
import {
    WILDCARD_SPONSORS,
    ALL_UNIVERSITIES,
    CONTINENT_TAGS,
    actionDonationCost,
    animalById,
    cardState,
    flipChoices,
    isUpgraded,
    moreAssociationTasks,
    projectById,
    projectSupportItems,
    reputationRange,
    strengthOf,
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

import { send } from "../localGame";
import { sendChecked } from "./confirm";
import { clearStage, stageOrSend } from "./effectStage";
import { projectItemRender } from "./effectText";
import { clearAct, inHypnosis, setAct, useAct, type ActMode, type SupportDraft } from "./actMode";

export type AssocAct = Extract<ActMode, { kind: "association" }>;

export const assocUpgraded = (state: GameState, seat: Seat) => isUpgraded(state, seat, "association");
export const assocStrength = (state: GameState, m: AssocAct) => inHypnosis(state, m, "association", () => strengthOf(state, m.seat, "association", m.x));

/** 放归野外放走这只时能翻回空的饲养区（每个给一格）；不住标准饲养区、和别的动物住一起的是空的（不用翻，12-18 02:33） */
export function releaseEnclosures(state: GameState, seat: Seat, release: string): string[] {
    const p = state.players[seat];
    const a = p.animals.find((x) => x.card === release);
    const card = animalById(release);
    if (!a || !card || a.housing !== "standard" || a.shared) return [];
    return flipChoices(p, card).map((b) => b.hexes[0]);
}

/** 还要在地图上点翻哪个饲养区吗（能翻的不止一个、还没点） */
export const needsEnclosure = (state: GameState, seat: Seat, d: SupportDraft | null): boolean =>
    d !== null && d.release !== null && d.enclosure === undefined && releaseEnclosures(state, seat, d.release).length > 1;

/** 挑齐了的保护项目 → 一项任务；没挑齐是 null */
export function draftTask(d: SupportDraft | null, state?: GameState, seat?: Seat): AssociationTask | null {
    if (d === null || d.slot === null || d.token === null) return null;
    const card = projectById(d.card);
    if (card?.type === "Release" && d.release === null) return null;
    if (state !== undefined && seat !== undefined && needsEnclosure(state, seat, d)) return null;
    const support: ProjectSupport = {
        card: d.card,
        from: d.from,
        slot: d.slot,
        token: d.token,
        ...(d.release ? { release: d.release } : {}),
        ...(d.wildcard ? { wildcard: d.wildcard } : {}),
        ...(d.enclosure ? { enclosure: d.enclosure } : {}),
    };
    return { task: "project", support };
}

/** 做这一项的指令：行动刚开始是协会行动本身；II 面接着做是回答"接着做"的决定 */
export function taskMove(m: AssocAct, t0: AssociationTask): Move {
    const t1: AssociationTask = m.tokenFirst && t0.task === "project" && t0.support.first === undefined ? { ...t0, support: { ...t0.support, order: ["token"] } } : t0;
    // 生人协 II（M7-5-3）：多放的工人
    const t: AssociationTask = m.extraWorkers ? { ...t1, extra: m.extraWorkers } : t1;
    if (m.decision !== null) return { t: "decide", id: m.decision, choice: { kind: "moreAssociation", task: t } };
    return { t: "association", x: m.x, tasks: [t], ...(m.hypnosis ? { hypnosis: true } : {}) };
}

/** 捐 1 次 / 不做了（只有"接着做"的时候有） */
export const donateMove = (m: AssocAct, donate: boolean): Move => ({ t: "decide", id: m.decision!, choice: { kind: "moreAssociation", task: null, ...(donate ? { donate: true } : {}) } });

// ---------- 变体协会卡（M7-5-3） ----------

/** 这次协会行动用的变体（催眠时是对象的那张）和面 */
export function assocVariantOf(state: GameState, m: AssocAct): { v: number; up: boolean } {
    if (m.decision !== null) return { v: state.variantAction?.card === "association" ? state.variantAction.variant : 0, up: state.variantAction?.upgraded === true };
    return inHypnosis(state, m, "association", () => ({ v: cardState(state, m.seat, "association").variant ?? 0, up: isUpgraded(state, m.seat, "association") }));
}

/** 重复协：协会板上没有、从供应堆拿的伙伴动物园 / 大学（能做的才列） */
export function supplyTasks(state: GameState, m: AssocAct): AssociationTask[] {
    const { v, up } = assocVariantOf(state, m);
    if (v !== 1) return [];
    const zoos = (CONTINENT_TAGS as readonly ContinentTag[]).map((continent): AssociationTask => ({ task: "partnerZoo", continent }));
    const unis = up ? ALL_UNIVERSITIES.map((university): AssociationTask => ({ task: "university", university })) : [];
    return [...zoos, ...unis].filter((t) => validateMove(state, m.seat, taskMove(m, t)) === null);
}

/** 果断协 I 强度 5：什么都不做，卡挪到 1 号位，再做一个行动 */
export const passMove = (m: AssocAct): Move => ({ t: "association", x: m.x, tasks: [], pass: true, ...(m.hypnosis ? { hypnosis: true } : {}) });
/** 果断协 II：拿 1 张牌代替捐赠 */
export const takeCardMove = (m: AssocAct): Move => ({ t: "decide", id: m.decision!, choice: { kind: "moreAssociation", task: null, takeCard: true } });
/** 生人协 II：这一项多放几个工人（0 → 1 → 2 → 0） */
export function cycleExtraWorkers() {
    const m = useAct.getState().mode;
    if (m?.kind === "association") setAct({ ...m, extraWorkers: ((m.extraWorkers ?? 0) + 1) % 3 });
}

/** 协会板上的一个任务（声望、某个伙伴动物园、某所大学）现在能不能点（能的话 null） */
export function taskState(state: GameState, m: AssocAct, t: AssociationTask): { on: boolean; err: RuleError | null } {
    return { on: false, err: validateMove(state, m.seat, taskMove(m, t)) };
}

/** 点协会板上的一个任务：马上做 */
export function doTask(state: GameState, t: AssociationTask) {
    const m = useAct.getState().mode;
    if (m?.kind !== "association") return;
    const move = taskMove(m, t);
    if (validateMove(state, m.seat, move) !== null) return;
    // 做完：行动刚开始的退出模式（II 面排出来的"接着做"由桌面自动接上）；接着做的等新的决定来换
    if (send(m.seat, move) && m.decision === null) clearAct();
}

/** 还能接着做的任务（"接着做"的时候；行动刚开始返回 null） */
export function moreTasks(state: GameState, m: AssocAct): AssociationTask[] | null {
    if (m.decision === null || m.remaining === null) return null;
    return moreAssociationTasks(state, m.seat, { remaining: m.remaining, done: m.done });
}

/** 现在问不问捐不捐：接着做的时候，没有能做的任务了（或者点了"结束"），这次还没捐过，钱够 */
export function askingDonate(state: GameState, m: AssocAct): boolean {
    if (m.decision === null || m.donated) return false;
    if (state.players[m.seat].money < actionDonationCost(state, m.seat)) return false;
    return m.askDonate || (moreTasks(state, m)?.length ?? 0) === 0;
}

/** 点了"结束"：还能捐就先问捐不捐，不能捐就结束 */
export function finishAssoc(state: GameState) {
    const m = useAct.getState().mode;
    if (m?.kind !== "association" || m.decision === null) return;
    if (!m.donated && state.players[m.seat].money >= actionDonationCost(state, m.seat) && !m.askDonate) {
        setAct({ ...m, askDonate: true, draft: null });
        return;
    }
    send(m.seat, donateMove(m, false));
}

/** 捐 / 不捐 */
export function answerDonate(donate: boolean) {
    const m = useAct.getState().mode;
    if (m?.kind !== "association" || m.decision === null) return;
    send(m.seat, donateMove(m, donate));
}

export type { AssociationTaskType };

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

/**
 * 这张项目牌每一档能不能支持（标记先按第一个空的算；放归野外要有能放走的动物）。
 * 差一个图标、有全球繁育计划 / 育种计划的标记能补上的，也算能（点了那一档自动用，12-18 02:13）
 */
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
        const err = validateSupport(state, seat, { card, from, slot, token }, assocUpgraded(state, seat));
        return err !== null && slotWildcard(state, seat, card, from, slot) !== undefined ? null : err;
    });
}

/** 这一档要不要用标记当图标：不用就够的是 undefined；要用的给能用的那张赞助商（12-18 02:13 自动用） */
export function slotWildcard(state: GameState, seat: Seat, card: string, from: SupportDraft["from"], slot: number): string | undefined {
    const token = freeTokens(state, seat)[0];
    if (token === undefined) return undefined;
    const up = assocUpgraded(state, seat);
    if (validateSupport(state, seat, { card, from, slot, token }, up) === null) return undefined;
    return wildcardChoices(state, seat, card).find((w) => validateSupport(state, seat, { card, from, slot, token, wildcard: w.card }, up) === null)?.card;
}

/** 支持这张基础项目时能用来当图标的赞助商牌（全球繁育计划 / 育种计划，牌上还有标记，M5-3） */
export function wildcardChoices(state: GameState, seat: Seat, card: string): { card: string; left: number }[] {
    if (projectById(card)?.type !== "Base") return [];
    const p = state.players[seat];
    return WILDCARD_SPONSORS.filter((id) => p.sponsors.includes(id) && (p.sponsorTokens?.[id] ?? 0) > 0).map((id) => ({ card: id, left: p.sponsorTokens![id] }));
}

/** 一个挑齐了的、能做的样子（用来问"保护项目这一项现在加不加得进去"：强度、工人、钱） */
function sampleSupport(state: GameState, seat: Seat, card: string, from: SupportDraft["from"]): ProjectSupport | null {
    const checks = slotChecks(state, seat, card, from);
    const slot = checks.findIndex((e) => e === null);
    if (slot < 0) return null;
    const token = freeTokens(state, seat)[0];
    const release = projectById(card)!.type === "Release" ? releaseChoices(state, seat, card, from, slot, token)[0] : undefined;
    const wildcard = slotWildcard(state, seat, card, from, slot);
    return { card, from, slot, token, ...(release ? { release } : {}), ...(wildcard ? { wildcard } : {}) };
}

/** 这张项目牌现在能不能点来支持（能的话返回 null） */
export function projectCardCheck(state: GameState, m: AssocAct, card: string, from: SupportDraft["from"]): RuleError | null {
    if (m.askDonate) return "wrong-choice";
    const s = sampleSupport(state, m.seat, card, from);
    if (s === null) return slotChecks(state, m.seat, card, from).find((e) => e !== null) ?? "condition-not-met-project";
    return validateMove(state, m.seat, taskMove(m, { task: "project", support: s }));
}

/** 点了一张项目牌：开始挑（I 面会换掉别的任务）；同一张再点取消 */
export function pickProject(state: GameState, card: string, from: SupportDraft["from"]) {
    const m = useAct.getState().mode;
    if (m?.kind !== "association") return;
    if (m.draft && m.draft.card === card && m.draft.from === from) {
        setAct({ ...m, draft: null });
        return;
    }
    const checks = slotChecks(state, m.seat, card, from);
    const ok = checks.flatMap((e, i) => (e === null ? [i] : []));
    const tokens = freeTokens(state, m.seat);
    const slot = ok.length === 1 ? ok[0] : null;
    const draft: SupportDraft = { card, from, slot, token: tokens.length === 1 ? tokens[0] : null, release: null, wildcard: slot !== null ? slotWildcard(state, m.seat, card, from, slot) : undefined };
    setDraftAndMaybeGo(state, { ...m, draft: autoRelease(state, m.seat, draft) });
}

/**
 * 换上挑到一半的项目；挑齐了马上做。
 * 要拿的有好几样（那一档的奖励、地图左边标记的奖励、打出放归野外项目的声望……）：先摆出那一排，点哪样先拿哪样（12-18 14:31）
 */
function setDraftAndMaybeGo(state: GameState, m: AssocAct) {
    const t = draftTask(m.draft, state, m.seat);
    if (t !== null && t.task === "project" && validateMove(state, m.seat, taskMove(m, t)) === null) {
        const s = t.support;
        const items = projectSupportItems(state.players[m.seat], projectById(s.card)!, s);
        setAct(m);
        stageOrSend(
            m.seat,
            s.card,
            items,
            (first) => {
                const task: AssociationTask = first === undefined ? t : { task: "project", support: { ...s, first } };
                return sendChecked(state, m.seat, taskMove(m, task), () => {
                    clearStage();
                    if (m.decision === null) clearAct();
                    else setAct({ ...m, draft: null });
                });
            },
            { icon: "action-association", render: projectItemRender(state, m.seat, s.card, s.slot, s.token), back: "换一档" },
        );
        return;
    }
    if (t !== null && validateMove(state, m.seat, taskMove(m, t)) === null) {
        setAct({ ...m, draft: null });
        doTask(state, t);
        return;
    }
    setAct(m);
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
    const d = { ...m.draft, ...patch };
    // 换了档：要不要用标记当图标重新算（12-18 02:13）
    if (patch.slot !== undefined && patch.slot !== null) d.wildcard = slotWildcard(state, m.seat, d.card, d.from, patch.slot);
    const next = autoRelease(state, m.seat, d);
    // 放走的换了一只：翻哪个饲养区重新点（12-18 02:33）
    if (next.release !== m.draft.release && patch.enclosure === undefined) delete next.enclosure;
    setDraftAndMaybeGo(state, { ...m, draft: next });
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
        case "hire":
            return "雇 1 个新工人";
    }
}

export const TASK_NAME: Record<AssociationTaskType, string> = { reputation: "声望", partnerZoo: "伙伴动物园", university: "大学", project: "保护项目" };

/** 动物多大（放归野外的档按大小分） */
export const animalSize = (id: string) => animalById(id)?.size ?? 0;

/** 保护项目的标记奖励先拿 / 后拿（12-17 22:46） */
export function setTokenFirst(on: boolean) {
    const m = useAct.getState().mode;
    if (m?.kind === "association") setAct({ ...m, tokenFirst: on });
}

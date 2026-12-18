// 不变量：任何时候局面都该满足的条件。测试里每走一步查一次，手动结算以后也查。
// 返回发现的问题（中文），空数组就是没问题。
import { BREAK_TRACK_LENGTH, MAX_X_TOKENS, REPUTATION_MAX, WORKERS_TOTAL, ACTION_TYPES } from "./constants.js";
import { baseProjectCards, zooDeckCards } from "./cards.js";
import { BUILDINGS } from "./buildings.js";
import { projectById } from "./content/index.js";
import type { CardId, GameState } from "./types.js";
import { mapHexes } from "./zoo.js";

/**
 * 牌都在哪：牌库、弃牌堆、展示区、手牌、打出的、协会板上的项目、开局待选的。
 * M4-1 起基础保护项目也算进来：没翻开的那叠、协会板下方的；支配、执着拿进手牌的会去手牌、协会板上方、弃牌堆。
 * M4-2 起还有育儿袋压在动物下面的、狩猎 / 洞察力 / 食腐翻出来还没挑的（在待决定里）
 */
export function cardLocations(state: GameState): CardId[] {
    const b = state.board;
    return [
        ...b.baseProjectPile,
        ...b.baseProjects.map((x) => x.card),
        ...b.deck,
        ...b.discard,
        ...b.display.filter((c): c is CardId => c !== null),
        ...state.players.flatMap((p) => p.hand),
        ...state.players.flatMap((p) => p.animals.flatMap((a) => [a.card, ...(a.under ?? [])])),
        ...state.players.flatMap((p) => p.sponsors),
        ...state.players.flatMap((p) => Object.values(p.sponsorUnder ?? {}).flat()),
        ...state.board.projects.map((x) => x.card),
        ...[...state.pending, ...(state.draft?.deferred ?? [])].flatMap((d) => (d.kind === "keepCards" || (d.kind === "chooseCards" && !d.finalScoring) ? d.options : [])),
    ];
}

export function checkInvariants(state: GameState): string[] {
    const problems: string[] = [];
    const all = cardLocations(state);
    const expected = [...zooDeckCards(state.options), ...baseProjectCards(state.options)];
    if (all.length !== expected.length) problems.push(`牌数不对：现在 ${all.length} 张，应该 ${expected.length} 张`);
    if (new Set(all).size !== all.length) problems.push("有牌同时出现在两个地方");
    const expectedSet = new Set(expected);
    const stray = all.filter((c) => !expectedSet.has(c));
    if (stray.length > 0) problems.push(`有不该在这一局里的牌：${stray.join("、")}`);

    const b = state.board;
    if (b.breakRemaining < 0 || b.breakRemaining > BREAK_TRACK_LENGTH[state.options.playerCount]) {
        problems.push(`休息标记出界：还剩 ${b.breakRemaining} 格`);
    }
    if ((b.breakRemaining === 0) !== (b.breakCalledBy !== null)) problems.push("休息标记在终点和“有人叫了休息”对不上");
    if (b.display.length !== 6) problems.push(`展示区不是 6 格：${b.display.length}`);
    // （"回合开始时展示区没有空格"不能当不变量：手动结算的工具箱在主行动前也能从展示区拿牌。补牌在 cards.test 里单独测）

    for (const p of state.players) {
        const who = `座位 ${p.seat}`;
        if (p.money < 0) problems.push(`${who} 的钱是负的`);
        if (p.xTokens < 0 || p.xTokens > MAX_X_TOKENS) problems.push(`${who} 的 X 标记数不对：${p.xTokens}`);
        if (p.reputation < 1 || p.reputation > REPUTATION_MAX) problems.push(`${who} 的声望出界：${p.reputation}`);
        if (p.conservation < 0) problems.push(`${who} 的保护点是负的`);
        const w = p.workers;
        if (w.active < 0 || w.lying < 0 || w.onBoard < 0 || w.active + w.lying + w.onBoard !== WORKERS_TOTAL) {
            problems.push(`${who} 的工人数不对`);
        }
        const map = mapHexes(p);
        const covered = p.buildings.flatMap((bl) => bl.hexes);
        if (new Set(covered).size !== covered.length) problems.push(`${who} 有建筑叠在一起`);
        // 综合研究员（219，M5-3）能盖岩石、水；海底隧道（279，M7-3）就放在水上
        // 派走了综合研究员（M7-6）：原来盖在岩石、水上的照样留着
        const anyTerrain = p.sponsors.includes("219") || (p.sentAway ?? []).includes("219");
        // 山水建（变体建造 4，M7-5-2）盖的：可以有 1 格岩石或水域
        const onLand = p.buildings.filter((bl) => !BUILDINGS[bl.type].onWater).flatMap((bl) => (bl.terrain ? bl.hexes.filter((h) => map.get(h)?.terrain === "land") : bl.hexes));
        for (const bl of p.buildings) if (bl.terrain && bl.hexes.filter((h) => map.get(h)?.terrain !== "land").length > 1) problems.push(`${who} 的山水建盖了不止 1 格岩石、水域`);
        const onWater = p.buildings.filter((bl) => BUILDINGS[bl.type].onWater).flatMap((bl) => bl.hexes);
        if (onLand.some((h) => map.get(h) === undefined || map.get(h)!.feature !== undefined || (!anyTerrain && map.get(h)!.terrain !== "land"))) problems.push(`${who} 有建筑盖在地图外、岩石或水上`);
        if (onWater.some((h) => map.get(h)?.terrain !== "water")) problems.push(`${who} 的海底隧道没放在水上`);
        for (const bl of p.buildings) {
            if (bl.hexes.length !== BUILDINGS[bl.type].size) problems.push(`${who} 的 ${bl.type} 格数不对`);
        }
        for (const t of Object.keys(BUILDINGS) as (keyof typeof BUILDINGS)[]) {
            if (BUILDINGS[t].unique && p.buildings.filter((bl) => bl.type === t).length > 1) problems.push(`${who} 有两个 ${t}`);
        }
        // 动物住的地方：标准饲养区里的动物不多于翻到"有动物"的标准饲养区；特殊饲养区要造了、标记不超
        // 群集动物和别的食草动物住一起、没翻饲养区的不算（M4-3）
        const standardAnimals = p.animals.filter((a) => a.housing === "standard" && !a.shared).length;
        if (p.animals.some((a) => a.shared && a.housing !== "standard")) problems.push(`${who} 有住特殊饲养区的动物记着"和别的动物住一起"`);
        const occupied = p.buildings.filter((bl) => BUILDINGS[bl.type].standard && bl.occupied).length;
        if (standardAnimals > occupied) problems.push(`${who} 标准饲养区里的动物（${standardAnimals}）比有动物的饲养区（${occupied}）多`);
        for (const h of ["pettingZoo", "reptileHouse", "largeBirdAviary", "smallAquarium", "largeAquarium"] as const) {
            const used = p.animals.reduce((s, a) => s + (a.housing === h ? a.tokens : 0) + (a.split?.housing === h ? a.split.tokens : 0), 0);
            const has = p.buildings.some((bl) => bl.type === h);
            if (p.animals.some((a) => a.housing === h) && !has) problems.push(`${who} 有动物住在没造的 ${h}`);
            if (used > BUILDINGS[h].size) problems.push(`${who} 的 ${h} 放了 ${used} 个标记，超了`);
        }
        // 协会：板上的工人数对得上；地图左边拿走的标记不重复；伙伴动物园、大学不重复
        const onTasks = Object.values(p.workersOnTask).reduce((s, n) => s + n, 0);
        if (onTasks !== w.onBoard) problems.push(`${who} 协会板上的工人数对不上`);
        if (Object.values(p.workersOnTask).some((n) => n > 3)) problems.push(`${who} 一项任务上放了 3 个以上工人`);
        if (new Set(p.leftTaken).size !== p.leftTaken.length || p.leftTaken.some((i) => i < 0 || i > 6)) problems.push(`${who} 地图左边的标记不对`);
        // 重复协（变体协会 1，M7-5-3）能拿重复的：每人最多 4 个伙伴动物园、3 所基础大学；每种全场一共 4 块（4 所）
        if (p.partnerZoos.length > 4) problems.push(`${who} 的伙伴动物园不对`);
        if (p.universities.filter((u) => !u.startsWith("marine")).length > 3 || p.universities.length > 4) problems.push(`${who} 的大学太多`);
        if (!state.players.some((q) => q.actionSlots.some((c) => c.type === "association" && c.variant === 1))) {
            if (new Set(p.partnerZoos).size !== p.partnerZoos.length) problems.push(`${who} 的伙伴动物园不对`);
            if (new Set(p.universities).size !== p.universities.length) problems.push(`${who} 有两所一样的大学`);
            if (p.universities.filter((u) => u.startsWith("marine")).length > 1) problems.push(`${who} 的新大学不止一所`);
        }
        const supports = [...b.baseProjects, ...b.projects].filter((x) => x.tokens.includes(p.seat));
        // 迁徙记录（224）：放归野外项目能支持好几次（M5-3）
        const twiceOk = (card: string) => p.sponsors.includes("224") && projectById(card)?.type === "Release";
        if (supports.some((x) => x.tokens.filter((t) => t === p.seat).length > 1 && !twiceOk(x.card))) problems.push(`${who} 一个项目支持了两次`);
        if (supports.reduce((n, x) => n + x.tokens.filter((t) => t === p.seat).length, 0) > p.leftTaken.length) problems.push(`${who} 项目上的标记比地图左边拿走的多`);
        const types = p.actionSlots.map((s) => s.type).sort();
        if (types.join() !== [...ACTION_TYPES].sort().join()) problems.push(`${who} 的行动卡不是正好五张各一`);
    }

    if (b.projects.length > ({ 2: 2, 3: 3, 4: 4 } as const)[state.options.playerCount]) problems.push("协会板上方的项目太多");
    if (state.phase === "setup" && state.turn !== null) problems.push("开局选牌时不该轮到任何人");
    // 别人的待决定：开局选牌、休息里、"弃终局计分卡"（第一次有人到保护点 10 时所有人都弃）、被偷可以有
    const othersOk = (d: (typeof state.pending)[number]) =>
        d.kind === "keepCards" ||
        d.kind === "draftPick" ||
        d.kind === "chooseMap" ||
        d.kind === "discardFinalScoring" ||
        (d.kind === "pilfer" && d.thief === state.turn) || // 被偷的人在小偷的回合里选（M4-5）
        state.phase === "break" ||
        state.phase === "finalScoring";
    if (state.pending.some((d) => d.seat !== state.turn && !othersOk(d))) problems.push("有不是现在这个人的待决定");
    if (state.phase === "actions" && state.turn === null) problems.push("行动阶段没有轮到任何人");
    if (state.phase === "break" && (state.turn !== null || b.breakStage === null || b.breakCalledBy === null)) problems.push("休息的状态不对");
    if (state.phase !== "break" && b.breakStage !== null) problems.push("不在休息却有休息的步骤");
    // 游戏结束
    const eg = state.endGame;
    if (eg !== null) {
        if (new Set(eg.lastTurns).size !== eg.lastTurns.length || eg.lastTurns.some((s) => !state.turnOrder.includes(s))) problems.push("最后一回合的名单不对");
        if (state.phase === "actions" && eg.lastTurns[0] !== state.turn) problems.push("轮到的人不是最后一回合名单上的下一个");
    }
    if ((state.phase === "finalScoring" || state.phase === "ended") && (eg === null || eg.lastTurns.length > 0 || state.turn !== null)) problems.push("终局计分的状态不对");
    if (state.phase === "finalScoring" && state.pending.some((d) => d.kind !== "discardFinalScoring")) problems.push("终局计分时有别的待决定");
    if ((state.phase === "ended") !== (state.result !== null)) problems.push("打完了才有成绩");
    if (state.phase === "ended" && state.pending.length > 0) problems.push("打完了还有待决定");
    const finals = [
        ...b.finalScoringDeck,
        ...state.players.flatMap((p) => p.finalScoring),
        ...state.pending.flatMap((d) => (d.kind === "chooseCards" && d.finalScoring ? d.options : [])),
    ];
    if (new Set(finals).size !== finals.length) problems.push("终局计分卡重复了");
    // 伙伴动物园每个大洲、基础大学每种全场一共 4 个（M7-5-3）
    for (const c of ["africa", "americas", "asia", "australia", "europe"] as const) {
        if (state.players.reduce((n, p) => n + p.partnerZoos.filter((x) => x === c).length, 0) + (b.partnerZoos.includes(c) ? 1 : 0) > 4) problems.push(`${c} 的伙伴动物园超过 4 块`);
    }
    return problems;
}

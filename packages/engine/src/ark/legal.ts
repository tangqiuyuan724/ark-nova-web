// 能走哪些指令，和随机电脑（只给测试、陪练用）。
//  - 开局选牌：从 8 张里留 4 张，70 种
//  - 有待决定：只能回答待决定
//  - 还没做主行动：X 标记行动、建造（只列"不花 X 标记、造 1 个建筑"的走法；造好几个、花 X 标记的走法
//    validateMove 认，但不一个个列出来，组合太多。随机电脑够用，M6 的电脑再细挑）、
//    卡牌（不花 X 标记：普通抽牌一种，能精选时每个有牌的格子一种）
//  - 卡牌 II 继续抽：从牌库抽 1 张、把剩下的都从牌库抽、拿声望范围内展示区的某一格
//  - 弃牌：手牌里挑几张的所有组合
//  - 动物：不花 X 标记时能打的每一只、每一个能住的饲养区（II 面强度 5 时都带上 +1 声望）；第二只的决定同样列，外加"不打了"
//  - 协会：不花 X 标记、只做 1 项任务的每一种做法（II 面再各加一个"顺便捐一次"）；几项一起做的 validateMove 认，不列
//  - 升级行动卡、免费饲养区的决定：每一种
//  - 赞助商：推休息标记拿钱一种；不花 X 标记能打的每一张（带独特建筑的列出每一种放法）；再打一张的决定同样列，外加"不打了"
//  - 手动结算的决定：只列"结算完了"（工具箱的每一步 validateMove 认，不列）
//  - 终局计分：只列"终局计分卡给 0~4×张数个保护点、别的牌不给分"
//  - 主行动做完：结束回合
import { animalPlayOptions, animalsCount } from "./animals.js";
import { donationCost, validateAssociation } from "./association.js";
import { BUILD_COST_PER_HEX, BUILDABLE_TYPES, BUILDINGS, UNIQUE_BUILDING_OF } from "./buildings.js";
import { cardsTable } from "./cardsAction.js";
import { clone } from "./clone.js";
import { ACTION_TYPES, ANIMALS_II_REPUTATION_MIN, MAX_X_TOKENS } from "./constants.js";
import { projectById, sponsorById } from "./content/index.js";
import { zooMap } from "./content/maps/index.js";
import { freeEnclosureOptions, partnerZooOptions, takeableSlots, universityOptions } from "./decide.js";
import { reputationRange } from "./display.js";
import { FINAL_SCORING_MAX_PER_CARD } from "./endGame.js";
import { gainReputation } from "./resources.js";
import { validateSponsorPlay } from "./sponsors.js";
import { waitingForFinalDiscards } from "./move.js";
import { isUpgraded, strengthOf } from "./turn.js";
import { isKeepDecision, type AssociationTask, type BuildSpec, type GameState, type Move, type ProjectSupport, type Seat, type SponsorPlay } from "./types.js";
import { candidatePlacements, validatePlacement } from "./zoo.js";

/** 从 items 里挑 k 个的所有组合（保持原来的顺序） */
export function combinations<T>(items: readonly T[], k: number): T[][] {
    if (k === 0) return [[]];
    if (items.length < k) return [];
    const [first, ...rest] = items;
    return [...combinations(rest, k - 1).map((c) => [first, ...c]), ...combinations(rest, k)];
}

export function getLegalMoves(state: GameState, seat: Seat): Move[] {
    if (state.phase === "setup") {
        const d = state.pending.filter(isKeepDecision).find((x) => x.seat === seat);
        if (d === undefined) return [];
        return combinations(d.options, d.keep).map((keep) => ({ t: "keepCards", keep }));
    }
    // 大家要弃终局计分卡时，弃完之前只能弃这张
    const waiting = waitingForFinalDiscards(state);
    // 自己有待决定（不管是不是轮到自己：休息里、别人到了保护点 10 时）就先回答
    const mine = state.pending.filter((d) => d.seat === seat && (!waiting || d.kind === "discardFinalScoring"));
    if (waiting && mine.length === 0) return [];
    if (mine.length === 0 && (state.phase !== "actions" || state.turn !== seat)) return [];
    if (mine.length > 0) {
        return mine.flatMap((d): Move[] => {
            switch (d.kind) {
                case "keepCards":
                    return [];
                case "takeFromDisplay": {
                    const slots = takeableSlots(state, d.range);
                    if (slots.length === 0) return [{ t: "decide", id: d.id, choice: { kind: "takeFromDisplay", slot: null } }];
                    return slots.map((slot) => ({ t: "decide", id: d.id, choice: { kind: "takeFromDisplay", slot } }));
                }
                case "drawCards": {
                    const batches = [{ deck: 1, slots: [] as number[] }, ...takeableSlots(state, d.range).map((s) => ({ deck: 0, slots: [s] }))];
                    if (d.remaining > 1) batches.push({ deck: d.remaining, slots: [] });
                    return batches.map((b) => ({ t: "decide", id: d.id, choice: { kind: "drawCards", ...b } }));
                }
                case "discardCards":
                    return combinations(state.players[seat].hand, d.count).map((cards) => ({ t: "decide", id: d.id, choice: { kind: "discardCards", cards } }));
                case "playAnimal":
                    return [null, ...animalPlayOptions(state, seat, isUpgraded(state, seat, "animals"))].map((play) => ({
                        t: "decide",
                        id: d.id,
                        choice: { kind: "playAnimal", play },
                    }));
                case "upgradeAction":
                    return state.players[seat].actionSlots
                        .filter((c) => !c.upgraded)
                        .map((c) => ({ t: "decide", id: d.id, choice: { kind: "upgradeAction", card: c.type } }));
                case "playSponsor":
                    return [null, ...sponsorPlayOptions(state, seat, d.budget)].map((play) => ({
                        t: "decide",
                        id: d.id,
                        choice: { kind: "playSponsor", play },
                    }));
                case "manual":
                    return [{ t: "decide", id: d.id, choice: { kind: "manualDone" } }];
                case "conservation2": {
                    const p = state.players[seat];
                    const out: Move[] = p.actionSlots.filter((c) => !c.upgraded).map((c) => ({ t: "decide", id: d.id, choice: { kind: "conservation2", upgrade: c.type } }));
                    if (p.workers.lying > 0) out.push({ t: "decide", id: d.id, choice: { kind: "conservation2" } });
                    return out;
                }
                case "conservationTile":
                    return [null, ...state.board.bonusTiles[d.space].map((_, i) => i)].map((tile) => ({ t: "decide", id: d.id, choice: { kind: "conservationTile", tile } }));
                case "placeMultiplier":
                    return ACTION_TYPES.map((card) => ({ t: "decide", id: d.id, choice: { kind: "placeMultiplier", card } }));
                case "takeUniversity": {
                    const opts = universityOptions(state, seat);
                    return (opts.length === 0 ? [null] : opts).map((university) => ({ t: "decide", id: d.id, choice: { kind: "takeUniversity", university } }));
                }
                case "takePartnerZoo": {
                    const opts = partnerZooOptions(state, seat);
                    return (opts.length === 0 ? [null] : opts).map((continent) => ({ t: "decide", id: d.id, choice: { kind: "takePartnerZoo", continent } }));
                }
                case "sponsorForMoney": {
                    const p = state.players[seat];
                    const plays = sponsorPlayOptions(state, seat, Number.MAX_SAFE_INTEGER).filter((x) => x.from === "hand" && p.money >= sponsorById(x.card)!.strength);
                    return [null, ...plays].map((play) => ({ t: "decide", id: d.id, choice: { kind: "sponsorForMoney", play } }));
                }
                case "discardFinalScoring":
                    return state.players[seat].finalScoring.map((card) => ({ t: "decide", id: d.id, choice: { kind: "discardFinalScoring", card } }));
                case "finalScore": {
                    // 只列"终局计分卡给 0~4×张数个保护点、别的牌不给分"；带终局图标的牌给的分 validateMove 认，不列
                    const max = FINAL_SCORING_MAX_PER_CARD * state.players[seat].finalScoring.length;
                    return Array.from({ length: max + 1 }, (_, scoringCards): Move => ({
                        t: "decide",
                        id: d.id,
                        choice: { kind: "finalScore", scoringCards, conservation: 0, appeal: 0 },
                    }));
                }
                case "freeEnclosure": {
                    const options = freeEnclosureOptions(state, seat, d.size);
                    if (options.length === 0) return [{ t: "decide", id: d.id, choice: { kind: "freeEnclosure", hexes: null } }];
                    return options.map((hexes) => ({ t: "decide", id: d.id, choice: { kind: "freeEnclosure", hexes } }));
                }
            }
        });
    }

    if (state.acted) return [{ t: "endTurn" }];

    const moves: Move[] = [];
    if (state.players[seat].xTokens < MAX_X_TOKENS) {
        for (const card of ACTION_TYPES) moves.push({ t: "xToken", card });
    }
    for (const b of singleBuildOptions(state, seat)) moves.push({ t: "build", x: 0, builds: [b] });
    moves.push(...animalMoves(state, seat));
    moves.push(...associationMoves(state, seat));
    moves.push(...sponsorMoves(state, seat));
    moves.push({ t: "cards", x: 0 });
    if (cardsTable(isUpgraded(state, seat, "cards"), strengthOf(state, seat, "cards", 0)).snap) {
        state.board.display.forEach((c, snap) => {
            if (c !== null) moves.push({ t: "cards", x: 0, snap });
        });
    }
    return moves;
}

/** 不花 X 标记时，能造的每一个建筑、每一种放法 */
export function singleBuildOptions(state: GameState, seat: Seat): BuildSpec[] {
    const p = state.players[seat];
    const strength = strengthOf(state, seat, "build", 0);
    const upgraded = isUpgraded(state, seat, "build");
    const out: BuildSpec[] = [];
    for (const building of BUILDABLE_TYPES) {
        const info = BUILDINGS[building];
        if (info.size > strength || info.size * BUILD_COST_PER_HEX > p.money) continue;
        if (info.needsBuildII && !upgraded) continue;
        for (const hexes of candidatePlacements(p, building)) {
            if (validatePlacement(p, building, hexes, upgraded) === null) out.push({ building, hexes });
        }
    }
    return out;
}

/** 现在有谁能走（开局选牌时是所有还没选的人） */
/**
 * 现在有谁能走：开局选牌时是还没选的人；休息里是有待决定的人；大家要弃终局计分卡时是还没弃的人；
 * 行动阶段是轮到的人，再加上有待决定的别人（排在前面，随机电脑先替他们答掉）
 */
export function seatsToAct(state: GameState): Seat[] {
    if (waitingForFinalDiscards(state)) return [...new Set(state.pending.filter((d) => d.kind === "discardFinalScoring").map((d) => d.seat))];
    const withPending = [...new Set(state.pending.map((d) => d.seat))];
    if (state.phase === "setup") return withPending;
    if (state.phase === "break" || state.phase === "finalScoring") return withPending;
    if (state.phase === "actions" && state.turn !== null) return [...withPending.filter((s) => s !== state.turn), state.turn];
    return [];
}

/**
 * 随机电脑：先随便挑一种走法（建造、打动物、抽牌、回答某种决定……），再在这种里随便挑一个。
 * 不分种类直接挑的话，建造的放法有几百种，别的行动几乎轮不到。random 不传就用 Math.random；测试里传带种子的
 */
export function pickRandomMove(moves: readonly Move[], random: () => number = Math.random): Move {
    if (moves.length === 0) throw new Error("没有能走的指令");
    const kindOf = (m: Move) => (m.t === "decide" ? `decide:${m.choice.kind}` : m.t);
    const kinds = [...new Set(moves.map(kindOf))];
    const kind = kinds[Math.floor(random() * kinds.length)];
    const ofKind = moves.filter((m) => kindOf(m) === kind);
    return ofKind[Math.floor(random() * ofKind.length)];
}

/** 不花 X 标记的动物行动 */
function animalMoves(state: GameState, seat: Seat): Move[] {
    const upgraded = isUpgraded(state, seat, "animals");
    const strength = strengthOf(state, seat, "animals", 0);
    if (animalsCount(upgraded, strength) === 0) return [];
    const reputation = upgraded && strength >= ANIMALS_II_REPUTATION_MIN;
    let view = state;
    if (reputation) {
        view = clone(state);
        gainReputation(view, seat, 1, "", []);
    }
    return animalPlayOptions(view, seat, upgraded).map((play) => ({ t: "animals", x: 0, play, ...(reputation ? { reputation: true } : {}) }));
}

/** 不花 X 标记、只做 1 项任务的协会行动（II 面再各加一个"顺便捐一次"） */
function associationMoves(state: GameState, seat: Seat): Move[] {
    const p = state.players[seat];
    const upgraded = isUpgraded(state, seat, "association");
    const tasks: AssociationTask[] = [{ task: "reputation" }];
    for (const continent of state.board.partnerZoos) tasks.push({ task: "partnerZoo", continent });
    for (const university of state.board.universities) tasks.push({ task: "university", university });
    for (const support of projectSupportOptions(state, seat, upgraded)) tasks.push({ task: "project", support });
    const out: Move[] = [];
    for (const t of tasks) {
        const move: Move = { t: "association", x: 0, tasks: [t] };
        if (validateAssociation(state, seat, 0, [t]) !== null) continue;
        out.push(move);
        if (upgraded && p.money >= donationCost(state) && validateAssociation(state, seat, 0, [t], true) === null) {
            out.push({ ...move, donate: true });
        }
    }
    return out;
}

/** 支持保护项目的候选（左边的标记只列最上面那个还在的，再加一个最下面那个，免得太多） */
function projectSupportOptions(state: GameState, seat: Seat, upgraded: boolean): ProjectSupport[] {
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
        for (let slot = 0; slot < card.slots.length; slot++) {
            for (const token of tokens) {
                for (const release of releases) out.push({ ...src, slot, token, ...(release ? { release } : {}) });
            }
        }
    }
    return out;
}

/** 不花 X 标记的赞助商行动 */
function sponsorMoves(state: GameState, seat: Seat): Move[] {
    const upgraded = isUpgraded(state, seat, "sponsors");
    const strength = strengthOf(state, seat, "sponsors", 0);
    const budget = upgraded ? strength + 1 : strength;
    return [
        { t: "sponsors", x: 0, breakMoney: true },
        ...sponsorPlayOptions(state, seat, budget).map((play): Move => ({ t: "sponsors", x: 0, play })),
    ];
}

/** 能打的每一张赞助商牌（等级 ≤ budget），带独特建筑的每一种放法 */
export function sponsorPlayOptions(state: GameState, seat: Seat, budget: number): SponsorPlay[] {
    const p = state.players[seat];
    const upgraded = isUpgraded(state, seat, "sponsors");
    const sources: { card: string; from: SponsorPlay["from"] }[] = p.hand.filter((c) => sponsorById(c) !== undefined).map((card) => ({ card, from: "hand" as const }));
    if (upgraded) {
        state.board.display.slice(0, reputationRange(state, seat)).forEach((c, i) => {
            if (c !== null && sponsorById(c) !== undefined) sources.push({ card: c, from: i });
        });
    }
    const out: SponsorPlay[] = [];
    for (const src of sources) {
        const building = UNIQUE_BUILDING_OF[src.card];
        if (building === undefined) {
            if (validateSponsorPlay(state, seat, src, upgraded, budget) === null) out.push(src);
            continue;
        }
        // 先查这张牌本身能不能打（随便给一个放法看是不是只差放法），再一个个试放法
        const probe = validateSponsorPlay(state, seat, { ...src, building: [] }, upgraded, budget);
        if (probe !== "bad-shape") continue;
        for (const hexes of candidatePlacements(p, building)) {
            const play = { ...src, building: hexes };
            if (validateSponsorPlay(state, seat, play, upgraded, budget) === null) out.push(play);
        }
    }
    return out;
}

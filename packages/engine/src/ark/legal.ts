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
//  - 搬动物进刚造好的爬行馆、鸟禽馆：能一起搬进去的每一种组合（M4-3-1）
//  - 赞助商：推休息标记拿钱一种；不花 X 标记能打的每一张（带独特建筑的列出每一种放法）；再打一张的决定同样列，外加"不打了"
//  - 手动结算的决定：只列"结算完了"（工具箱的每一步 validateMove 认，不列）
//  - 终局计分：只列"终局计分卡给 0~4×张数个保护点、别的牌不给分"
//  - 动物能力的决定（M4-2）：每一种回答（卖、压手牌是 0 ~ X 张的所有组合）；这时"再打一只动物"先不列
//  - 主行动做完：结束回合
import { animalPlayOptions, animalsCount, canBoostAnimal, movableInto, validateAnimalPlay, validateMoveInAll } from "./animals.js";
import { actionDonationCost, associationTaskCandidates, moreAssociationTasks, validateAssociation } from "./association.js";
import { BUILD_COST_PER_HEX, BUILDINGS, buildableTypes, UNIQUE_BUILDING_OF } from "./buildings.js";
import { cardsTable, validateCardsChoice } from "./cardsAction.js";
import { clone } from "./clone.js";
import { combinations } from "./combinations.js";
import { ACTION_TYPES, ANIMALS_II_REPUTATION_MIN, MAX_X_TOKENS } from "./constants.js";
import { projectById, sponsorById } from "./content/index.js";
import { sponsorLevel } from "./mapAbilities.js";
import { zooMap } from "./content/maps/index.js";
import { decisionWait, freeEnclosureOptions, pilferOptions, moveInBuilding, partnerZooOptions, takeableSlots, universityOptions } from "./decide.js";
import { abilityDecisionChoices, isAbilityDecision } from "./effects/abilities/index.js";
import { reputationRange } from "./display.js";
import { gainReputation } from "./resources.js";
import { validateSponsorPlay } from "./sponsors.js";
import { applyMove, validateMove } from "./move.js";
import { validateHarbor } from "./mapAbilities.js";
import { beginMainAction, isUpgraded, owesVenom, strengthOf, validateEndTurn, withBorrowed } from "./turn.js";
import { isKeepDecision, type ActionType, type AssociationTask, type Decision, type BuildSpec, type GameState, type Move, type ProjectSupport, type Seat, type SponsorPlay } from "./types.js";
import { candidatePlacements, validatePlacement, mapHexes } from "./zoo.js";
import { draftChoices } from "./draft.js";
import { variantOfCard } from "./variants.js";
import { sponsorExtraOptions } from "./sponsorVariants.js";
import { buildLimit, TERRAIN_BUILD_HEXES, TERRAIN_BUILD_MONEY } from "./build.js";
import { hasKept, overtimeTasks } from "./marineBoard.js";

export { combinations } from "./combinations.js";

export function getLegalMoves(state: GameState, seat: Seat): Move[] {
    if (state.phase === "setup") {
        // 轮抽变体行动卡（M7-5）
        const dp = state.pending.find((x) => x.seat === seat && x.kind === "draftPick");
        if (dp?.kind === "draftPick") return draftChoices(dp).map((choice) => ({ t: "decide", id: dp.id, choice }));
        // 开局选地图（12-18 11:39）
        const m = state.pending.find((x) => x.seat === seat && x.kind === "chooseMap");
        if (m?.kind === "chooseMap") return m.options.map((map) => ({ t: "decide", id: m.id, choice: { kind: "chooseMap", map } }));
        const d = state.pending.filter(isKeepDecision).find((x) => x.seat === seat);
        if (d === undefined) return [];
        return combinations(d.options, d.keep).map((keep) => ({ t: "keepCards", keep }));
    }
    // 自己有待决定（不管是不是轮到自己：休息里、别人到了保护点 10 时）就先回答
    const mine = state.pending.filter((d) => d.seat === seat);
    if (mine.length === 0 && (state.phase !== "actions" || state.turn !== seat)) return [];
    if (mine.length > 0) {
        return mine.flatMap((d): Move[] => {
            // 要先答别的（动物能力做完才能打下一只动物、协会接着做要等这次任务带出来的决定……，decisionWait）
            if (decisionWait(state, d) !== null) return [];
            // 催眠（M4-5）：用对象 1 ~ slots 号位上的卡做行动（指令带 hypnosis），或者不做了
            if (d.kind === "hypnosis") return [{ t: "decide", id: d.id, choice: { kind: "hypnosis" } }, ...hypnosisMoves(state, seat, d)];
            if (isAbilityDecision(d)) return abilityDecisionChoices(state, seat, d).map((choice) => ({ t: "decide", id: d.id, choice }));
            switch (d.kind) {
                case "keepCards":
                case "chooseMap":
                case "draftPick":
                    return [];
                case "cardsChoice": {
                    // 刨挖牌挖完：抽牌，或者精选展示区的一格
                    const snaps = state.board.display.flatMap((c, slot) => (c !== null && validateCardsChoice(state, d, slot) === null ? [slot] : []));
                    return [{ t: "decide", id: d.id, choice: { kind: "cardsChoice" } }, ...snaps.map((snap): Move => ({ t: "decide", id: d.id, choice: { kind: "cardsChoice", snap } }))];
                }
                case "sponsorExtra":
                    return [null, ...sponsorExtraOptions(state, seat, "after", d.breakMoney)].map((option) => ({ t: "decide", id: d.id, choice: { kind: "sponsorExtra", option } }));
                case "takeFromDisplay": {
                    const slots = takeableSlots(state, d.range, d.smallAnimal === true);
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
                    return [null, ...animalPlayOptions(state, seat, isUpgraded(state, seat, "animals"))]
                        .map((play): Move => ({ t: "decide", id: d.id, choice: { kind: "playAnimal", play } }))
                        .filter((m) => !d.waza || validateMove(state, seat, m) === null);
                case "archaeologist":
                    return [null, ...d.options].map((bonus) => ({ t: "decide", id: d.id, choice: { kind: "archaeologist", bonus } }));
                case "wazaSize":
                    return (["small", "large"] as const).map((size) => ({ t: "decide", id: d.id, choice: { kind: "wazaSize", size } }));
                case "animalEffects":
                    return d.items.map((item) => ({ t: "decide", id: d.id, choice: { kind: "animalEffect", item } }));
                case "incomeEffects":
                    return d.items.map((item) => ({ t: "decide", id: d.id, choice: { kind: "incomeEffect", item } }));
                case "sponsorEffects":
                    return d.items.map((item) => ({ t: "decide", id: d.id, choice: { kind: "sponsorEffect", item } }));
                case "projectEffects":
                    return d.items.map((item) => ({ t: "decide", id: d.id, choice: { kind: "projectEffect", item } }));
                case "laterReputation":
                    return [{ t: "decide", id: d.id, choice: { kind: "laterReputation" } }];
                case "upgradeAction":
                    return state.players[seat].actionSlots
                        .filter((c) => !c.upgraded)
                        .map((c) => ({ t: "decide", id: d.id, choice: { kind: "upgradeAction", card: c.type } }));
                case "playSponsor":
                    // 变体那一样先做了以后（12-19 00:16）：打牌或者推休息
                    if (d.main)
                        return [
                            { t: "decide", id: d.id, choice: { kind: "playSponsor", play: null, breakMoney: true } },
                            ...sponsorPlayOptions(state, seat, d.budget).map((play): Move => ({ t: "decide", id: d.id, choice: { kind: "playSponsor", play } })),
                        ];
                    return [null, ...sponsorPlayOptions(state, seat, d.budget)].map((play) => ({
                        t: "decide",
                        id: d.id,
                        choice: { kind: "playSponsor", play },
                    }));
                case "manual":
                    return [{ t: "decide", id: d.id, choice: { kind: "manualDone" } }];
                case "moreAssociation": {
                    const out: Move[] = moreAssociationTasks(state, seat, d).map((task) => ({ t: "decide", id: d.id, choice: { kind: "moreAssociation", task } }));
                    if (!d.donated && state.players[seat].money >= actionDonationCost(state, seat)) out.push({ t: "decide", id: d.id, choice: { kind: "moreAssociation", task: null, donate: true } });
                    // 果断协 II：拿 1 张牌代替捐赠（M7-5-3）
                    if (!d.donated && d.canTakeCard) out.push({ t: "decide", id: d.id, choice: { kind: "moreAssociation", task: null, takeCard: true } });
                    out.push({ t: "decide", id: d.id, choice: { kind: "moreAssociation", task: null } });
                    return out;
                }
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
                case "reputationTile":
                    return [false, ...(state.board.reputationTile !== undefined ? [true] : [])].map((take) => ({ t: "decide", id: d.id, choice: { kind: "reputationTile", take } }));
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
                    const plays = sponsorPlayOptions(state, seat, Number.MAX_SAFE_INTEGER).filter((x) => x.from === "hand" && p.money >= sponsorLevel(p, x.card));
                    return [null, ...plays].map((play) => ({ t: "decide", id: d.id, choice: { kind: "sponsorForMoney", play } }));
                }
                case "discardFinalScoring":
                    return state.players[seat].finalScoring.map((card) => ({ t: "decide", id: d.id, choice: { kind: "discardFinalScoring", card } }));
                case "moveIn": {
                    // 能搬的动物的每一种组合（一起搬得进去的）
                    const b = moveInBuilding(state, seat, d);
                    const movable = b ? movableInto(state.players[seat], b) : [];
                    const out: Move[] = [];
                    for (let k = 0; k <= movable.length; k++)
                        for (const cards of combinations(movable, k))
                            if (b && validateMoveInAll(state, seat, cards, b) === null) out.push({ t: "decide", id: d.id, choice: { kind: "moveIn", cards } });
                    return out;
                }
                case "pilfer":
                    return pilferOptions(state, seat).map((give) => ({ t: "decide", id: d.id, choice: { kind: "pilfer", give } }));
                case "extraAction":
                    // 再做一个行动（M4-4）：照常发行动指令，或者不做了
                    return [{ t: "decide", id: d.id, choice: { kind: "extraAction" } }, ...avoidVenomTrap(state, seat, mainActionMoves(state, seat, d.cards, d.xToken))];
                case "freeEnclosure": {
                    const options = freeEnclosureOptions(state, seat, d.size);
                    if (options.length === 0) return [{ t: "decide", id: d.id, choice: { kind: "freeEnclosure", hexes: null } }];
                    return options.map((hexes) => ({ t: "decide", id: d.id, choice: { kind: "freeEnclosure", hexes } }));
                }
            }
        });
    }

    // 主行动做完了：结束回合（有人还没弃终局计分卡时要等他们，12-17 22:13）
    if (state.acted) return validateEndTurn(state, seat) === null ? [{ t: "endTurn" }] : [];
    // 商业港口（M5-6）：只在行动前列出来（随机电脑别每一步都去弃牌）
    const harbor: Move[] = state.players[seat].hand.filter((card) => validateHarbor(state, seat, card) === null).map((card) => ({ t: "harbor", card }));
    // 留着的奖励板块（海洋世界，M7-4）：加班、付钱打赞助商
    const p = state.players[seat];
    const tiles: Move[] = [
        ...(hasKept(p, "overtime") ? overtimeTasks(p).map((task): Move => ({ t: "tile", tile: "overtime", task })) : []),
        ...(hasKept(p, "sponsorMoney") ? [{ t: "tile", tile: "sponsorMoney" } as Move] : []),
    ].filter((m) => validateMove(state, seat, m) === null);
    return [...harbor, ...tiles, ...avoidVenomTrap(state, seat, mainActionMoves(state, seat, ACTION_TYPES, true))];
}

/**
 * 毒液付不起（M4-5）：身上有毒液、这回合还没拿掉，做完以后钱不到 2 元就结束不了回合（只能撤销换一个行动）。
 * 候选里先去掉这种做完就卡住的行动（随机电脑没法撤销）；一个不剩就照旧都给
 */
function avoidVenomTrap(state: GameState, seat: Seat, moves: Move[]): Move[] {
    if (!owesVenom(state, seat)) return moves;
    const ok = moves.filter((m) => {
        try {
            const after = applyMove(state, seat, m).state;
            return after.pending.length > 0 || validateEndTurn(after, seat) !== "venom-unpaid";
        } catch {
            return true; // 在别人看不到的牌上算不了（座位视图）：留着
        }
    });
    return ok.length > 0 ? ok : moves;
}

/** 催眠能做的行动：对象 1 ~ slots 号位上的每张卡（指令都带 hypnosis） */
function hypnosisMoves(state: GameState, seat: Seat, d: Extract<Decision, { kind: "hypnosis" }>): Move[] {
    return state.players[d.target].actionSlots.slice(0, d.slots).flatMap((c) =>
        withBorrowed({ actor: seat, target: d.target, card: c.type, decision: d.id }, () =>
            mainActionMoves(state, seat, [c.type], false).map((m) => ({ ...m, hypnosis: true }) as Move),
        ),
    );
}

/** 用这几张卡能做的主行动（不花 X 标记）；xToken：能不能改成拿 X 标记。主行动、"再做一个行动"（M4-4）都用这个 */
function mainActionMoves(state: GameState, seat: Seat, allCards: readonly ActionType[], xToken: boolean): Move[] {
    const moves: Move[] = [];
    if (xToken && state.players[seat].xTokens < MAX_X_TOKENS) {
        for (const card of allCards) moves.push({ t: "xToken", card });
    }
    // 缠绕让强度不到 1 的卡：不花 X 标记做不了（M4-5）
    const cards = allCards.filter((c) => strengthOf(state, seat, c, 0) >= 1);
    if (cards.includes("build")) {
        const singles = singleBuildOptions(state, seat);
        for (const b of singles) moves.push({ t: "build", x: 0, builds: [b] });
        for (const builds of variantExtraBuilds(state, seat, singles)) if (validateMove(state, seat, { t: "build", x: 0, builds }) === null) moves.push({ t: "build", x: 0, builds });
    }
    if (cards.includes("animals")) moves.push(...animalMoves(state, seat));
    if (cards.includes("association")) moves.push(...associationMoves(state, seat));
    if (cards.includes("sponsors")) moves.push(...sponsorMoves(state, seat));
    if (cards.includes("cards")) {
        moves.push({ t: "cards", x: 0 });
        const table = cardsTable(isUpgraded(state, seat, "cards"), strengthOf(state, seat, "cards", 0), variantOfCard(state, seat, "cards"));
        // 刨挖牌：精选在挖完以后的决定里选
        if (table.snap && variantOfCard(state, seat, "cards") !== 2) {
            state.board.display.forEach((c, snap) => {
                if (c === null) return;
                moves.push({ t: "cards", x: 0, snap });
                // 精选牌 II 强度 5（M7-5-2）：再精选 1 张
                if (table.snapTwo) state.board.display.forEach((d, also) => d !== null && also > snap && moves.push({ t: "cards", x: 0, snap, snapAlso: also }));
            });
        }
    }
    return moves;
}

/** 不花 X 标记时，能造的每一个建筑、每一种放法 */
export function singleBuildOptions(state: GameState, seat: Seat): BuildSpec[] {
    const p = state.players[seat];
    // 变体（M7-5-2）：+1 建强度多 1；山水建能盖 1 格岩石 / 水域（I 面多付 2 元）
    const variant = variantOfCard(state, seat, "build");
    const strength = buildLimit(strengthOf(state, seat, "build", 0), variant);
    const upgraded = isUpgraded(state, seat, "build");
    const terrain = variant === 4 ? TERRAIN_BUILD_HEXES : 0;
    const out: BuildSpec[] = [];
    for (const building of buildableTypes(state.options.marine)) {
        const info = BUILDINGS[building];
        if (info.size > strength || info.size * BUILD_COST_PER_HEX > p.money) continue;
        if (info.needsBuildII && !upgraded) continue;
        for (const hexes of candidatePlacements(p, building, terrain > 0)) {
            if (validatePlacement(p, building, hexes, upgraded, false, terrain) !== null) continue;
            // 山水建 I 面盖了岩石 / 水域多付 2 元
            const onTerrain = terrain > 0 && hexes.some((h) => mapHexes(p).get(h)?.terrain !== "land");
            if (onTerrain && !upgraded && info.size * BUILD_COST_PER_HEX + TERRAIN_BUILD_MONEY > p.money) continue;
            out.push({ building, hexes });
        }
    }
    return out;
}

/** 变体 1 / 2（M7-5-2）：照常造 1 个，再加一个额外的休憩亭 / 贩售亭（随机电脑也能走到；每种照常的只挑几个，不全列） */
function variantExtraBuilds(state: GameState, seat: Seat, singles: readonly BuildSpec[]): BuildSpec[][] {
    const variant = variantOfCard(state, seat, "build");
    const type = variant === 1 ? "pavilion" : variant === 2 ? "kiosk" : null;
    if (type === null) return [];
    const p = state.players[seat];
    const out: BuildSpec[][] = [];
    for (const first of singles.slice(0, 12)) {
        const after = { ...p, buildings: [...p.buildings, { type: first.building, hexes: first.hexes }] };
        const spot = candidatePlacements(after, type).find((hexes) => validatePlacement(after, type, hexes, isUpgraded(state, seat, "build")) === null);
        if (spot !== undefined) out.push([first, { building: type, hexes: spot }]);
    }
    return out;
}

/** 现在有谁能走（开局选牌时是所有还没选的人） */
/**
 * 现在有谁能走：开局选牌时是还没选的人；休息里是有待决定的人（别人到了保护点 10 要弃终局计分卡也算）；
 * 行动阶段是轮到的人，再加上有待决定的别人（排在前面，随机电脑先替他们答掉）
 */
export function seatsToAct(state: GameState): Seat[] {
    if (state.phase === "setup") return [...new Set(state.pending.map((d) => d.seat))];
    // 有待决定、但每个都要等别的先做（比如"再做一个行动"要等被偷的人选给钱还是给牌）的人，这会儿没事可做，不算（12-18 14:13：
    // 原来也算进去，服务器的电脑轮到他时没有能走的指令就停了，CI 的随机对局卡在第 51 步）
    const answerable = [...new Set(state.pending.filter((d) => decisionWait(state, d) === null).map((d) => d.seat))];
    if (state.phase === "break" || state.phase === "finalScoring") return answerable;
    if (state.phase === "actions" && state.turn !== null) {
        const turn = state.turn;
        const others = answerable.filter((s) => s !== turn);
        if (state.pending.some((d) => d.seat === turn)) return answerable.includes(turn) ? [...others, turn] : others;
        // 轮到的人做完了、只等别人弃终局计分卡：这会儿他没事可做（12-17 22:13）
        // 只算"等别人"；毒液付不起（M4-5）还是他：要撤销换一个行动
        const idle = state.acted && validateEndTurn(state, turn) === "decision-pending";
        return idle ? others : [...others, turn];
    }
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
    // 在拷贝上开始这次行动再列（变体动物卡要知道"这次行动的第一只"：减条件、-2C，M7-5-2）
    const view = clone(state);
    beginMainAction(view, seat, "animals", 0, []);
    view.actionAnimals = [];
    if (reputation) gainReputation(view, seat, 1, "", []);
    const options = animalPlayOptions(view, seat, upgraded);
    // 动物 -2C II：多付 2 元 +1 吸引力（每只牌挑一种放法加上，不全列）
    const boosted = canBoostAnimal(view, seat)
        ? options.filter((play, i) => options.findIndex((o) => o.card === play.card) === i).map((play) => ({ ...play, boost: true })).filter((play) => validateAnimalPlay(view, seat, play, upgraded) === null)
        : [];
    const plays: Move[] = [...options, ...boosted].map((play) => ({ t: "animals", x: 0, play, ...(reputation ? { reputation: true } : {}) }));
    // 动物 II 强度 ≥ 5：也能先开始（+1 声望马上拿），动物排成决定再挑（12-18 02:08）
    return reputation ? [{ t: "animals", x: 0 }, ...plays] : plays;
}

/** 不花 X 标记、只做 1 项任务的协会行动（II 面再各加一个"顺便捐一次"） */
function associationMoves(state: GameState, seat: Seat): Move[] {
    const p = state.players[seat];
    const upgraded = isUpgraded(state, seat, "association");
    const tasks: AssociationTask[] = associationTaskCandidates(state, seat, upgraded);
    const out: Move[] = [];
    for (const t of tasks) {
        const move: Move = { t: "association", x: 0, tasks: [t] };
        if (validateAssociation(state, seat, 0, [t]) !== null) continue;
        out.push(move);
        if (upgraded && validateAssociation(state, seat, 0, [t], true) === null) {
            out.push({ ...move, donate: true });
        }
    }
    // 果断协 I 强度 5（M7-5-3）：什么都不做，再做一个行动
    if (validateAssociation(state, seat, 0, [], false, true) === null) out.push({ t: "association", x: 0, tasks: [], pass: true });
    return out;
}

/** 不花 X 标记的赞助商行动 */
function sponsorMoves(state: GameState, seat: Seat): Move[] {
    const upgraded = isUpgraded(state, seat, "sponsors");
    const strength = strengthOf(state, seat, "sponsors", 0);
    const budget = upgraded ? strength + 1 : strength;
    const plays = sponsorPlayOptions(state, seat, budget);
    const moves: Move[] = [{ t: "sponsors", x: 0, breakMoney: true }, ...plays.map((play): Move => ({ t: "sponsors", x: 0, play }))];
    // 变体赞助商（M7-5-3）：行动前先做的那一样（交易、卖牌、换牌……）：每一样配休息、配一种打法（不全列）
    if (variantOfCard(state, seat, "sponsors") !== 0) {
        const view = clone(state);
        beginMainAction(view, seat, "sponsors", 0, []);
        const extras = new Set([...sponsorExtraOptions(view, seat, "before", true), ...sponsorExtraOptions(view, seat, "before", false)]);
        for (const extra of extras) {
            const withBreak: Move = { t: "sponsors", x: 0, breakMoney: true, extra };
            if (validateMove(state, seat, withBreak) === null) moves.push(withBreak);
            // 赞 4C II 等级 −2：能打高 2 级的
            const pool = extra.startsWith("cheap:") ? sponsorPlayOptions(state, seat, budget + 2).reverse() : plays;
            const play = pool.find((pl) => validateMove(state, seat, { t: "sponsors", x: 0, play: pl, extra }) === null);
            if (play) moves.push({ t: "sponsors", x: 0, play, extra });
            // 只做这一样、马上生效，打牌还是休息接着选（12-19 00:16）
            const only: Move = { t: "sponsors", x: 0, extra };
            if (validateMove(state, seat, only) === null) moves.push(only);
        }
    }
    return moves;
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

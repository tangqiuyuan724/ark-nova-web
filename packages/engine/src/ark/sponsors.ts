// 赞助商行动（规则书第 17 页）。
//  - I 面：从手牌打 1 张赞助商牌，等级 ≤ 强度；或者推休息标记"强度"格、拿"强度"元（走过头也照拿）
//  - II 面：打 1 张或几张，等级加起来 ≤ 强度 + 1，可以从声望范围内的展示区打（多付格子号的钱）；
//    或者推休息标记"强度"格、拿两倍的钱；能打要求"赞助商 II"的牌
//  - 一张一张打：第一张做完再选第二张（排成决定）
//  - 带独特建筑的（243~257）：放建筑这一步自动（照常的放置规则 + 卡上的要求，不要钱，盖到放置奖励照拿）
//  - 牌上别的效果先手动结算（manual.ts），M4、M5 逐张变自动
import { afterSponsorPlayed, applySponsorExtra, cheapBonus, queueSponsorExtra, sponsorLevelNow, validateSponsorExtra } from "./sponsorVariants.js";
import { BUILDINGS, UNIQUE_BUILDING_OF } from "./buildings.js";
import { afterBuilding } from "./build.js";
import { advanceBreak } from "./breakTrack.js";
import { clone } from "./clone.js";
import { sponsorById, type SponsorCard, type Tag } from "./content/index.js";
import { reputationRange } from "./display.js";
import { iconCount } from "./icons.js";
import { hasOnPlay, iconsPlayed, playedIcons, runOnPlay, runTriggerItem, sponsorManualTypes, sponsorPlayedByOthers, triggerItems } from "./effects/sponsors/index.js";
import { queueManual } from "./manual.js";
import { gainAppeal, gainConservation, gainMoney, gainReputation } from "./resources.js";
import { checkOrder, inOrder } from "./order.js";
import { beginMainAction, endMainAction, isUpgraded, strengthOf, validateMainAction } from "./turn.js";
import type { CardId, GameEvent, GameState, RuleError, Seat, SponsorPlay } from "./types.js";
import { validatePlacement } from "./zoo.js";
import { sponsorLevel } from "./mapAbilities.js";

/**
 * 卡面左边"声望"条件的数字（至少这么多声望）。E神的数据里没有这个数，是对着卡面读的
 */
export const SPONSOR_REPUTATION_MIN: Record<string, number> = { "227": 6, "228": 3, "243": 3, "244": 3, "245": 3, "263": 6, "275": 6, "278": 6 };
/** 卡面左边"吸引力"条件：吸引力最多 25（卡面写着 max. 25） */
export const SPONSOR_APPEAL_MAX = 25;

export function validateSponsors(state: GameState, seat: Seat, x: number, play?: SponsorPlay, breakMoney?: boolean, extra?: string): RuleError | null {
    const err = validateMainAction(state, seat, x, "sponsors");
    if (err !== null) return err;
    // 只带变体那一样（12-19 00:16）：先做它、马上生效，打牌还是推休息接着在决定里选
    const extraOnly = extra !== undefined && play === undefined && breakMoney !== true;
    if (!extraOnly && (play === undefined) === (breakMoney !== true)) return "wrong-choice"; // 二选一
    const upgraded = isUpgraded(state, seat, "sponsors");
    const strength = strengthOf(state, seat, "sponsors", x);
    const copy = clone(state);
    beginMainAction(copy, seat, "sponsors", x, []);
    // 变体（M7-5-3）：打牌 / 休息之前先做的那一样
    if (extra !== undefined) {
        const e = validateSponsorExtra(copy, seat, extra, "before", breakMoney === true);
        if (e !== null) return e;
        applySponsorExtra(copy, seat, extra, []);
    }
    if (breakMoney === true || extraOnly) return null;
    // 赞 4C II：强度 +2
    return validateSponsorPlay(copy, seat, play!, upgraded, (upgraded ? strength + 1 : strength) + cheapBonus(copy, seat));
}

export function applySponsors(state: GameState, seat: Seat, x: number, play?: SponsorPlay, breakMoney?: boolean, extra?: string): GameEvent[] {
    const events: GameEvent[] = [];
    const upgraded = isUpgraded(state, seat, "sponsors");
    const strength = beginMainAction(state, seat, "sponsors", x, events);
    if (extra !== undefined) applySponsorExtra(state, seat, extra, events);
    if (extra !== undefined && play === undefined && breakMoney !== true) {
        // 只带变体那一样：已经生效（赞换赞换到的牌在手里了），打牌还是推休息排成决定（12-19 00:16）
        const budget = (upgraded ? strength + 1 : strength) + cheapBonus(state, seat);
        state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "playSponsor", budget, main: { strength, upgraded } });
    } else {
        finishSponsors(state, seat, strength, upgraded, play, breakMoney === true, events);
    }
    endMainAction(state, seat, "sponsors");
    return events;
}

/** 赞助商行动本身：推休息拿钱，或者打一张（II 面还能接着打）；再看变体那一样做完以后还能不能做 */
export function finishSponsors(state: GameState, seat: Seat, strength: number, upgraded: boolean, play: SponsorPlay | undefined, breakMoney: boolean, events: GameEvent[]) {
    if (breakMoney) {
        const money = upgraded ? 2 * strength : strength;
        events.push({ type: "sponsorBreak", seat, steps: strength, money });
        advanceBreak(state, seat, strength, events);
        gainMoney(state, seat, money, "赞助商：推休息标记", events);
    } else {
        const level = sponsorLevelNow(state, seat, play!.card);
        playSponsor(state, seat, play!, events);
        const budget = strength + 1 + cheapBonus(state, seat) - level; // 赞 4C II 的强度 +2 算在预算里
        if (upgraded && budget > 0) state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "playSponsor", budget });
    }
    queueSponsorExtra(state, seat, breakMoney);
}

/** 打出条件（牌左边）：同一个图标写几次就要几个 */
export function meetsSponsorConditions(state: GameState, seat: Seat, card: SponsorCard, sponsorsUpgraded: boolean): boolean {
    const p = state.players[seat];
    const need = new Map<string, number>();
    for (const r of card.requirements ?? []) need.set(r, (need.get(r) ?? 0) + 1);
    for (const [req, n] of need) {
        if (req === "sponsorsII") {
            if (!sponsorsUpgraded) return false;
        } else if (req === "reputation") {
            if (p.reputation < (SPONSOR_REPUTATION_MIN[card.id] ?? 0)) return false;
        } else if (req === "appeal") {
            if (p.appeal > SPONSOR_APPEAL_MAX) return false;
        } else if (req === "kiosk") {
            // 加盟店（265，M7-3）：动物园里至少有几个贩售亭
            if (p.buildings.filter((b) => b.type === "kiosk").length < n) return false;
        } else if (req === "Partner Zoo") {
            if (p.partnerZoos.length < n) return false;
        } else if (iconCount(p, req as Tag) < n) {
            return false;
        }
    }
    return true;
}

export function validateSponsorPlay(state: GameState, seat: Seat, play: SponsorPlay, sponsorsUpgraded: boolean, budget: number): RuleError | null {
    const p = state.players[seat];
    const card = sponsorById(play.card);
    if (card === undefined) return "not-a-sponsor";
    if (play.from === "hand") {
        if (!p.hand.includes(play.card)) return "not-in-hand";
    } else {
        if (!sponsorsUpgraded) return "not-upgraded";
        if (!Number.isInteger(play.from) || play.from < 0 || play.from >= reputationRange(state, seat)) return "out-of-range";
        if (state.board.display[play.from] !== play.card) return "empty-slot";
        if (p.money < play.from + 1) return "not-enough-money";
    }
    if (sponsorLevelNow(state, seat, play.card) > budget) return "level-too-high";
    if (!meetsSponsorConditions(state, seat, card, sponsorsUpgraded)) return "condition-not-met";
    const items = sponsorPlayItems(state, seat, card);
    if (checkOrder(play.order, items) !== null) return "wrong-choice";
    if (play.first !== undefined && (play.order !== undefined || !items.includes(play.first))) return "wrong-choice";

    const building = UNIQUE_BUILDING_OF[play.card];
    if (building === undefined) return play.building === undefined ? null : "wrong-building";
    if (play.building === undefined) return "wrong-building";
    return validatePlacement(p, building, play.building, isUpgraded(state, seat, "build"));
}

/** 打出一张赞助商牌（已经查过能打）：付钱、放独特建筑、数值、要手动的效果排成决定 */
export function playSponsor(state: GameState, seat: Seat, play: SponsorPlay, events: GameEvent[]) {
    const p = state.players[seat];
    const card = sponsorById(play.card)!;
    let cost = 0;
    if (play.from === "hand") {
        p.hand.splice(p.hand.indexOf(play.card), 1);
    } else {
        cost = play.from + 1;
        p.money -= cost;
        state.board.display[play.from] = null; // 回合结束才补
    }
    // 要结算的几样在放进动物园之前算（和查指令时一样，M5-3）
    const items = sponsorPlayItems(state, seat, card);
    p.sponsors.push(play.card);
    events.push({ type: "sponsorPlayed", seat, card: play.card, from: play.from, cost, building: play.building ? [...play.building] : null });

    const building = UNIQUE_BUILDING_OF[play.card];
    if (building !== undefined && play.building !== undefined) {
        const hexes = [...play.building];
        p.buildings.push({ type: building, hexes, ...(BUILDINGS[building].standard ? { occupied: false } : {}) });
        afterBuilding(state, seat, { building, hexes }, events);
    }

    // 牌上的图标打出了：别人的赞助商牌马上触发（M5-1）；自己的（这张也算）放进下面的先后里（M5-2）
    iconsPlayed(state, seat, playedIcons(play.card), events, true);
    // 别人的推销团队（282）：打出人物赞助商马上给它的主人钱和吸引力；自己的在先后那一排里
    sponsorPlayedByOthers(state, seat, play.card, events);
    // 牌上的标记（M5）：全球繁育计划、育种计划 2 个，霍加狓马厩 3 个
    const tokens = SPONSOR_START_TOKENS[play.card];
    if (tokens !== undefined) (p.sponsorTokens ??= {})[play.card] = tokens;

    if (sponsorNeedsManual(card)) queueManual(state, seat, play.card);
    afterSponsorPlayed(state, seat);
    // 吸引力、保护点、声望、触发的效果：点一样马上结算一样（12-18 13:10），剩下的排成决定接着点；
    // 没点（只有一样、或者电脑）按 order 一起结算
    if (play.first !== undefined) {
        runSponsorItems(state, seat, play.card, [play.first], events);
        continueSponsorEffects(state, seat, play.card, items.filter((i) => i !== play.first), events);
    } else runSponsorItems(state, seat, play.card, inOrder(play.order, items), events);
}

/** 按顺序结算打这张赞助商牌时的几样 */
export function runSponsorItems(state: GameState, seat: Seat, cardId: CardId, items: readonly string[], events: GameEvent[]) {
    const card = sponsorById(cardId)!;
    const why = `赞助商 ${cardId}`;
    for (const item of items) {
        if (item.startsWith("sponsor:")) runTriggerItem(state, seat, item.slice("sponsor:".length), cardId, events);
        else if (item === "effect") runOnPlay(state, seat, cardId, events);
        else if (item === "appeal") gainAppeal(state, seat, card.appeal!, why, events);
        else if (item === "conservation") gainConservation(state, seat, card.conservationPoint!, why, events);
        else if (item === "reputation") gainReputation(state, seat, card.reputation!, why, events);
    }
}

/** 还剩的几样：只剩一样直接结算，好几样排成决定等玩家点 */
export function continueSponsorEffects(state: GameState, seat: Seat, cardId: CardId, rest: string[], events: GameEvent[]) {
    if (rest.length === 1) runSponsorItems(state, seat, cardId, rest, events);
    else if (rest.length > 1) state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "sponsorEffects", card: cardId, items: rest });
}

/** 打出时要不要手动结算："打出时"的效果还没自动（M5 起按 effects/sponsors 算；只放独特建筑的不算） */
export function sponsorNeedsManual(card: SponsorCard): boolean {
    return sponsorManualTypes(card).includes("immediate");
}

/** 打出时放在牌上的标记（M5） */
export const SPONSOR_START_TOKENS: Record<string, number> = { "215": 2, "218": 2, "253": 3 };

/** 打这张赞助商时拿的几样（按默认顺序） */
/** 打这张赞助商牌时要结算的几样（按默认顺序）：牌上的吸引力 / 保护点 / 声望、自己的赞助商牌被它的图标触发的（它自己也算，M5-2） */
export function sponsorPlayItems(state: GameState, seat: Seat, card: SponsorCard): string[] {
    return [...sponsorEffectItems(card), ...(hasOnPlay(card.id) ? ["effect"] : []), ...triggerItems(state, seat, card.id)];
}

export function sponsorEffectItems(card: SponsorCard): string[] {
    const items: string[] = [];
    if ((card.appeal ?? 0) > 0) items.push("appeal");
    if ((card.conservationPoint ?? 0) > 0) items.push("conservation");
    if ((card.reputation ?? 0) > 0) items.push("reputation");
    return items;
}

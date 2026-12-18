// 海洋世界的动物能力（M7-2）和珊瑚礁住客效果。说明照 E神的中文说明（zh-CN 文案 abilities.*）。
//  - 不用选的：海洋魅力、伪装、潜水（翻开挑赞助商）、适应（抽终局计分卡再弃）、猴群（翻到灵长类为止）、营销（付钱打赞助商）、帮手（没效果）
//  - 要选的都排成一种决定 "marine"（decisions/marine.ts）：标示、交易、鲨鱼攻击、滑翔、额外换班、砍伐、共生
//  - 珊瑚礁住客：打出一只珊瑚礁住客时，动物园里每只珊瑚礁住客（连同它自己）的珊瑚礁效果各触发一次，放在打动物的那一排里由玩家点先后
import { animalById, sponsorById, type AnimalCard, type Tag } from "../../content/index.js";
import { BUILD_COST_PER_HEX, BUILDINGS } from "../../buildings.js";
import { donationCost } from "../../association.js";
import { drawFromDeck } from "../../deck.js";
import { iconCount } from "../../icons.js";
import { revealUntil } from "../../mapAbilities.js";
import { reputationRange } from "../../display.js";
import { gainAppeal, gainConservation, gainMoney, gainReputation, gainXTokens } from "../../resources.js";
import type { AssociationTaskType, CardId, GameEvent, GameState, Seat } from "../../types.js";
import { canPlaceAny } from "./decisions/placeBuilding.js";
import { amount, offerCards, queueAbilityDecision, why, type AbilityContext, type AbilityEffect } from "./types.js";

/** 交易：1 个 X 标记换 5 元，反过来也行 */
export const TRADE_MONEY = 5;
/** 标示的牌被别人拿走、打出时，标记的主人拿几元 */
export const MARK_MONEY = 2;
/** 海洋科考队（270）的蛙潜翻几张 */
export const EXPEDITION_SCUBA = 3;
/** 滑翔：每个海洋类图标选一样 */
export const GLIDE_REWARD = { reputation: 1, appeal: 2 } as const;

/** 珊瑚礁住客（牌右边印着珊瑚礁效果的） */
export const isReefDweller = (card: AnimalCard | undefined): boolean => (card?.reefDwellerEffect?.length ?? 0) > 0;
/** 珊瑚礁效果真有东西的（帮手 HELPFUL 自己没有效果） */
const hasReefEffect = (card: AnimalCard | undefined): boolean => isReefDweller(card) && card!.reefDwellerEffect![0].keyword !== "HELPFUL";

/**
 * 打出这只动物时要结算的珊瑚礁效果（"reef:牌号"）：它是珊瑚礁住客的话，动物园里每只珊瑚礁住客、连同它自己各一样。
 * 打出时它还没放进动物园，所以单独加上
 */
export function reefItems(state: GameState, seat: Seat, card: AnimalCard): string[] {
    if (!isReefDweller(card)) return [];
    const zoo = state.players[seat].animals.map((a) => a.card).filter((c) => c !== card.id && hasReefEffect(animalById(c)));
    return [...zoo, ...(hasReefEffect(card) ? [card.id] : [])].map((c) => `reef:${c}`);
}

/** 做一只珊瑚礁住客的珊瑚礁效果 */
export function runReefEffect(state: GameState, seat: Seat, cardId: CardId, events: GameEvent[]) {
    const card = animalById(cardId)!;
    const eff = card.reefDwellerEffect![0];
    const value = eff.value === undefined || eff.value === "" ? undefined : eff.value;
    events.push({ type: "ability", seat, card: cardId, keyword: eff.keyword, ...(value !== undefined ? { value } : {}), reef: true });
    const n = typeof value === "number" ? value : 1;
    const whyReef = `动物 ${cardId}的珊瑚礁效果`;
    switch (eff.keyword) {
        case "APPEAL":
            return gainAppeal(state, seat, n, whyReef, events);
        case "REPUTATION":
            return gainReputation(state, seat, n, whyReef, events);
        case "CONSERVATION_POINT":
            return gainConservation(state, seat, n, whyReef, events);
        case "REEF_MONEY":
            return gainMoney(state, seat, n, whyReef, events);
        case "HELPFUL":
            return;
    }
    // 别的都是动物能力（姿态、推动、创造力、机灵、刨挖、标示、交易、额外换班、鲨鱼攻击、声望范围内拿牌）
    reefAbility(eff.keyword)?.play({ state, seat, card, keyword: eff.keyword, value, events });
}

/** 珊瑚礁效果用的动物能力（index.ts 填进来，免得互相 import） */
let reefAbility: (keyword: string) => AbilityEffect | undefined = () => undefined;
export function setReefAbilityLookup(f: typeof reefAbility) {
    reefAbility = f;
}

/** 一张牌上有几个某种图标（滑翔数弃掉的牌上的海洋类） */
export const tagsOn = (cardId: CardId, tag: Tag): number => {
    const tags = animalById(cardId)?.tags ?? sponsorById(cardId)?.tags ?? [];
    return tags.filter((t) => t === tag).length;
};

// ---------- 不用选的 ----------

/** 海洋魅力：展示区里带海洋类图标的牌全拿进手牌（不看声望范围；空出来的回合结束才补） */
const seaAnimalMagnet: AbilityEffect = {
    keyword: "SEA_ANIMAL_MAGNET",
    play(ctx) {
        const b = ctx.state.board;
        b.display.forEach((c, slot) => {
            if (c === null || tagsOn(c, "seaAnimal") === 0) return;
            b.display[slot] = null;
            ctx.state.players[ctx.seat].hand.push(c);
            ctx.events.push({ type: "tookFromDisplay", seat: ctx.seat, slot, card: c });
        });
    },
};

/** 伪装：这回合再打一只动物时可以少 1 个条件（回合结束清掉，turn.ts） */
const camouflage: AbilityEffect = {
    keyword: "CAMOUFLAGE",
    play(ctx) {
        const p = ctx.state.players[ctx.seat];
        p.camouflage = (p.camouflage ?? 0) + 1;
    },
};

/** 潜水：翻开牌库顶 X 张（X = 海洋类 + 爬行类图标数），挑 1 张赞助商进手牌，其余弃掉 */
const scubaDive: AbilityEffect = {
    keyword: "SCUBA_DIVE",
    play(ctx) {
        const p = ctx.state.players[ctx.seat];
        scubaReveal(ctx, iconCount(p, "seaAnimal") + iconCount(p, "reptile"));
    },
};

/** 蛙潜 n：翻开牌库顶 n 张，挑 1 张赞助商进手牌，其余弃掉（海洋科考队 270 是固定的蛙潜 3） */
export function scubaReveal(ctx: AbilityContext, n: number) {
    if (n <= 0) return;
    const looked = takeFromDeck(ctx.state, n, ctx.events);
    if (looked.length === 0) return;
    ctx.events.push({ type: "lookedAtCards", seat: ctx.seat, card: ctx.card.id, keyword: ctx.keyword, cards: [...looked], from: "deck", privateTo: null });
    offerCards(ctx, looked, 1, { sponsorsOnly: true, shown: true });
}

/** 从牌库顶拿 n 张（不够就洗弃牌堆） */
function takeFromDeck(state: GameState, n: number, events: GameEvent[]): CardId[] {
    state.board.deck = [...state.board.deck];
    state.board.discard = [...state.board.discard];
    return drawFromDeck(state, n, events);
}

/** 适应 N：抽 N 张终局计分卡，再从手上所有终局计分卡里弃 N 张（弃的放回那叠底下） */
const adapt: AbilityEffect = {
    keyword: "ADAPT",
    play(ctx) {
        const p = ctx.state.players[ctx.seat];
        const drawn = ctx.state.board.finalScoringDeck.splice(0, amount(ctx));
        if (drawn.length === 0) return;
        ctx.events.push({ type: "lookedAtCards", seat: ctx.seat, card: ctx.card.id, keyword: ctx.keyword, cards: [...drawn], from: "finalScoring", privateTo: ctx.seat });
        const keep = p.finalScoring.length;
        const all = [...p.finalScoring, ...drawn];
        p.finalScoring = [];
        offerCards(ctx, all, keep, { finalScoring: true });
    },
};

/** 猴群：从牌库一张张翻，第一张带灵长类图标的进手牌，其余塞到牌库底 */
const monkeyGang: AbilityEffect = {
    keyword: "MONKEY_GANG",
    play(ctx) {
        revealUntil(ctx.state, ctx.seat, (c) => tagsOn(c, "primate") > 0, ctx.card.id, ctx.keyword, ctx.events, "bottom");
    },
};

/** 营销：从手牌打一张赞助商，付等级那么多钱（和奖励板块"付钱打赞助商"一样，可以不打） */
const marketing: AbilityEffect = {
    keyword: "MARKETING",
    play(ctx) {
        ctx.state.pending.push({ id: `d${ctx.state.decisionSeq++}`, seat: ctx.seat, kind: "sponsorForMoney", why: why(ctx) });
    },
};

/** 帮手：自己没有效果（打出时让动物园里的珊瑚礁住客触发） */
const helpful: AbilityEffect = { keyword: "HELPFUL", play() {} };

/** 声望范围内拿 1 张（珊瑚礁效果） */
const takeCardInRange: AbilityEffect = {
    keyword: "TAKE_CARD_IN_RANGE",
    play(ctx) {
        ctx.state.pending.push({ id: `d${ctx.state.decisionSeq++}`, seat: ctx.seat, kind: "takeFromDisplay", range: reputationRange(ctx.state, ctx.seat) });
    },
};

// ---------- 要选的：排一个 "marine" 决定 ----------

/** 这一次能选的（没有能选的返回空，不排决定） */
export function marineOptions(state: GameState, seat: Seat, keyword: string, step?: "reward", self?: CardId): string[] {
    const p = state.players[seat];
    const b = state.board;
    switch (keyword) {
        case "MARK": {
            const marked = new Set((b.marks ?? []).map((m) => m.card));
            return b.display.flatMap((c, i) => (c !== null && animalById(c) !== undefined && !marked.has(c) ? [`slot:${i}`] : []));
        }
        // 动物狩猎（变体动物 2，M7-5-2）：手里没有动物牌才能狩猎
        case "HUNTER":
            return p.hand.some((c) => animalById(c) !== undefined) ? [] : ["hunt"];
        case "TRADE":
            return [...(p.xTokens >= 1 ? ["x2money"] : []), ...(p.money >= TRADE_MONEY && p.xTokens < 5 ? ["money2x"] : [])];
        case "SHARK_ATTACK":
            return b.display.slice(0, reputationRange(state, seat)).flatMap((c, i) => (c !== null && animalById(c) !== undefined ? [`slot:${i}`] : []));
        case "GLIDE":
            if (step === "reward") return ["reputation", "appeal", ...(canPlaceAny(state, seat, ["kiosk"], false) ? ["kiosk"] : [])];
            return p.hand.map((c) => `card:${c}`);
        case "EXTRA_SHIFT":
            return (Object.entries(p.workersOnTask) as [AssociationTaskType, number][]).flatMap(([t, n]) => (n > 0 ? [`task:${t}`] : []));
        case "CUT_DOWN":
            return p.buildings.filter((x) => BUILDINGS[x.type].standard && !x.occupied).map((x) => `hex:${x.hexes[0]}`);
        // 海洋科考队（270，M7-3）：派遣动物园里的一张人物赞助商（弃掉）+1 保护点，或者蛙潜 3
        case "EXPEDITION":
            return [...p.sponsors.filter((c) => sponsorById(c)?.type === "HUMAN").map((c) => `send:${c}`), "scuba"];
        // 改建（280，M7-3）：挑一个建筑挪
        case "RECONSTRUCT":
            return p.buildings.map((b) => `pick:${b.hexes[0]}`);
        // 出版物（273，M7-3）：可以捐一次
        case "DONATE":
            return p.money >= donationCost(state, seat) ? ["donate"] : [];
        case "SYMBIOSIS":
            return p.animals.flatMap((a) => {
                const c = animalById(a.card)!;
                if (a.card === self || !c.tags.includes("seaAnimal")) return [];
                return (c.abilities ?? []).flatMap((ab, i) => (symbiosisOk(ab.keyword) ? [`ab:${a.card}:${i}`] : []));
            });
    }
    return [];
}

/** 共生能借的能力：不借共生、帮手，也不借还没自动化的（借来也只能手动） */
let symbiosisOk: (keyword: string) => boolean = () => false;
export function setSymbiosisFilter(f: typeof symbiosisOk) {
    symbiosisOk = f;
}

/** 排一个 "marine" 决定；没有能选的就什么也不排 */
function askMarine(ctx: AbilityContext, extra: { remaining?: number; acc?: number; step?: "reward" } = {}) {
    const options = marineOptions(ctx.state, ctx.seat, ctx.keyword, extra.step, ctx.card.id);
    if (options.length === 0) return;
    queueAbilityDecision(ctx, "marine", { options, ...extra });
}

const chooser = (keyword: string, extra?: (ctx: AbilityContext) => { remaining?: number; acc?: number }): AbilityEffect => ({
    keyword,
    play(ctx) {
        askMarine(ctx, extra?.(ctx) ?? {});
    },
});

export const MARINE_EFFECTS: AbilityEffect[] = [
    seaAnimalMagnet,
    camouflage,
    scubaDive,
    adapt,
    monkeyGang,
    marketing,
    helpful,
    takeCardInRange,
    chooser("MARK"),
    chooser("TRADE"),
    chooser("SHARK_ATTACK", (ctx) => ({ remaining: amount(ctx), acc: 0 })),
    chooser("GLIDE", (ctx) => ({ remaining: amount(ctx), acc: 0 })),
    chooser("EXTRA_SHIFT"),
    chooser("CUT_DOWN"),
    chooser("SYMBIOSIS"),
];

// ---------- 标示的牌离开展示区（每一步做完查，move.ts） ----------

/**
 * 标示过的牌不在展示区了：被弃掉的（在弃牌堆里，或者弃了以后又洗回牌库）进标记主人的手牌；
 * 被别人拿走、打出的，主人拿 2 元；自己拿走、打出的什么也没有。标记拿回来
 */
export function settleMarks(state: GameState, events: GameEvent[]) {
    const marks = state.board.marks;
    if (marks === undefined || marks.length === 0) return;
    const keep: typeof marks = [];
    for (const m of marks) {
        if (state.board.display.includes(m.card)) {
            keep.push(m);
            continue;
        }
        const b = state.board;
        const pile = b.discard.includes(m.card) ? "discard" : b.deck.includes(m.card) ? "deck" : null;
        if (pile !== null) {
            b[pile] = b[pile].filter((c) => c !== m.card);
            state.players[m.seat].hand.push(m.card);
            events.push({ type: "markResolved", seat: m.seat, card: m.card, how: "hand" });
            continue;
        }
        const holder = state.players.findIndex((p) => p.hand.includes(m.card) || p.animals.some((a) => a.card === m.card));
        if (holder >= 0 && holder !== m.seat) {
            gainMoney(state, m.seat, MARK_MONEY, "标示的牌被别人拿走了", events);
            events.push({ type: "markResolved", seat: m.seat, card: m.card, how: "money", by: holder });
        } else {
            events.push({ type: "markResolved", seat: m.seat, card: m.card, how: "self" });
        }
    }
    if (keep.length > 0) state.board.marks = keep;
    else delete state.board.marks;
}


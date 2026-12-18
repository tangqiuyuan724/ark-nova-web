// 变体赞助商卡（M7-5-3）。四张都是"打牌或者休息"照旧，另外：
//  ① 赞X 5C：1 个 X 标记换 5 元，或者 5 元换 1 个 X 标记；II 面还能付其中一样换 1 声望。行动前后都行，一次
//  ② 赞 3C：这次行动里拿到钱，多拿 3 元（II 面 5 元），一次（resources.ts 的 gainMoney 里加）
//  ③ 赞 4C：弃 1 张赞助商手牌拿 4 元；II 面弃哪张都行，或者改成让这次打的一张赞助商等级 −2。行动前后都行，一次
//  ④ 赞换赞：弃 1 张赞助商手牌，换展示区任意一张赞助商进手牌；II 面改成：选了休息时，弃 1 张手牌，从手牌打一张赞助商、付它等级那么多钱
// "行动前"写在赞助商指令的 extra 里；行动里没做的，做完以后排一个 sponsorExtra 决定（可以不做）。
import { animalById, sponsorById } from "./content/index.js";
import { sponsorLevel } from "./mapAbilities.js";
import { gainMoney, gainReputation, gainXTokens } from "./resources.js";
import { MAX_X_TOKENS } from "./constants.js";
import { useVariant, variantNow, variantUsed } from "./variants.js";
import type { GameEvent, GameState, RuleError, Seat } from "./types.js";

export const TRADE_X_MONEY = 5;
export const SELL_SPONSOR_MONEY = 4;
export const CHEAP_SPONSOR_LEVEL = 2;
export const BONUS_MONEY = { I: 3, II: 5 } as const;
/** 用过"行动之外"那一样；赞 4C II 的等级 −2 记下来，下一张打的赞助商用掉 */
const EXTRA_USED = "extra";
const CHEAP_READY = "cheap";
const CHEAP_DONE = "cheapDone";

const sponsorVariant = (state: GameState, seat: Seat) => ({ v: variantNow(state, seat, "sponsors"), up: state.variantAction?.upgraded === true });
const isSponsor = (c: string) => sponsorById(c) !== undefined;

/**
 * 现在能做的"行动之外"那一样（没有是空）。phase：行动前（写在指令里）还是行动后（决定）；breakMoney：这次是不是选了休息。
 * 选项：x2money、money2x、x2rep、money2rep；sell:牌；cheap:牌；swap:牌:展示区格；fund:牌
 */
export function sponsorExtraOptions(state: GameState, seat: Seat, phase: "before" | "after", breakMoney: boolean): string[] {
    const { v, up } = sponsorVariant(state, seat);
    if (variantUsed(state, EXTRA_USED)) return [];
    const p = state.players[seat];
    const out: string[] = [];
    switch (v) {
        case 1:
            if (p.xTokens >= 1) out.push("x2money");
            if (p.money >= TRADE_X_MONEY && p.xTokens < MAX_X_TOKENS) out.push("money2x");
            if (up && p.xTokens >= 1) out.push("x2rep");
            if (up && p.money >= TRADE_X_MONEY) out.push("money2rep");
            break;
        case 3:
            for (const c of new Set(p.hand)) if (up || isSponsor(c)) out.push(`sell:${c}`);
            // 等级 −2 要在打牌之前定（选了休息就没用）
            if (up && phase === "before" && !breakMoney) for (const c of new Set(p.hand)) out.push(`cheap:${c}`);
            break;
        case 4:
            if (!up) {
                for (const c of new Set(p.hand.filter(isSponsor)))
                    state.board.display.forEach((d, slot) => d !== null && isSponsor(d) && out.push(`swap:${c}:${slot}`));
            } else if (breakMoney) {
                // 弃 1 张手牌，再从手牌打一张赞助商（付等级那么多钱）：手里得还有一张能付得起的赞助商
                for (const c of new Set(p.hand)) {
                    const rest = p.hand.filter((x, i) => i !== p.hand.indexOf(c));
                    if (rest.some((s) => isSponsor(s) && p.money >= sponsorLevel(p, s))) out.push(`fund:${c}`);
                }
            }
            break;
    }
    return out;
}

export function validateSponsorExtra(state: GameState, seat: Seat, option: string, phase: "before" | "after", breakMoney: boolean): RuleError | null {
    return sponsorExtraOptions(state, seat, phase, breakMoney).includes(option) ? null : "wrong-choice";
}

/** 做"行动之外"那一样（已经查过能做） */
export function applySponsorExtra(state: GameState, seat: Seat, option: string, events: GameEvent[]) {
    const p = state.players[seat];
    useVariant(state, EXTRA_USED);
    const [kind, card, slot] = option.split(":");
    const discard = (c: string) => {
        p.hand.splice(p.hand.indexOf(c), 1);
        state.board.discard.push(c);
        events.push({ type: "discardedCards", seat, cards: [c], privateTo: seat });
    };
    switch (kind) {
        case "x2money":
            p.xTokens -= 1;
            return gainMoney(state, seat, TRADE_X_MONEY, "赞X 5C", events);
        case "money2x":
            p.money -= TRADE_X_MONEY;
            return gainXTokens(state, seat, 1, "赞X 5C", events);
        case "x2rep":
            p.xTokens -= 1;
            return gainReputation(state, seat, 1, "赞X 5C II", events);
        case "money2rep":
            p.money -= TRADE_X_MONEY;
            return gainReputation(state, seat, 1, "赞X 5C II", events);
        case "sell":
            discard(card);
            return gainMoney(state, seat, SELL_SPONSOR_MONEY, "赞 4C", events);
        case "cheap":
            discard(card);
            useVariant(state, CHEAP_READY);
            return;
        case "swap": {
            discard(card);
            const i = Number(slot);
            const took = state.board.display[i]!;
            state.board.display[i] = null; // 回合结束才补
            p.hand.push(took);
            events.push({ type: "tookFromDisplay", seat, slot: i, card: took });
            return;
        }
        case "fund":
            discard(card);
            state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "sponsorForMoney", why: "赞换赞 II" });
            return;
    }
}

/** 赞 4C II 的等级 −2：还没用掉就是 2 */
export const cheapDiscount = (state: GameState, seat: Seat): number =>
    variantNow(state, seat, "sponsors") === 3 && variantUsed(state, CHEAP_READY) && !variantUsed(state, CHEAP_DONE) ? CHEAP_SPONSOR_LEVEL : 0;

/** 这张赞助商这次算几级（赞 4C II 的 −2 算上） */
export const sponsorLevelNow = (state: GameState, seat: Seat, card: string): number => Math.max(0, sponsorLevel(state.players[seat], card) - cheapDiscount(state, seat));

/** 打出一张赞助商以后：等级 −2 用掉了 */
export function afterSponsorPlayed(state: GameState, seat: Seat) {
    if (cheapDiscount(state, seat) > 0) useVariant(state, CHEAP_DONE);
}

/** 赞助商行动做完：还能做"行动之外"那一样就排决定（做完以后那一层） */
export function queueSponsorExtra(state: GameState, seat: Seat, breakMoney: boolean) {
    const { v } = sponsorVariant(state, seat);
    if (v === 2 || v === 0) return;
    if (sponsorExtraOptions(state, seat, "after", breakMoney).length === 0) return;
    state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "sponsorExtra", breakMoney });
}

/** 赞 3C：这次行动里第一次拿到钱，多拿 3 / 5 元（gainMoney 里调） */
export function sponsorMoneyBonus(state: GameState, seat: Seat, events: GameEvent[]) {
    const { v, up } = sponsorVariant(state, seat);
    if (v !== 2 || variantUsed(state, "money")) return;
    useVariant(state, "money");
    const bonus = up ? BONUS_MONEY.II : BONUS_MONEY.I;
    state.players[seat].money += bonus;
    events.push({ type: "gain", seat, what: "money", amount: bonus, why: up ? "赞 5C II" : "赞 3C" });
}

/** 换赞 / 卖牌用的：这张是动物还是赞助商（界面写字用） */
export const cardKind = (c: string) => (animalById(c) ? "animal" : isSponsor(c) ? "sponsor" : "other");

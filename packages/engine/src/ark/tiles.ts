// 奖励板块（基础版 9 块，你 12-17 确认的；E神查卡站的说明）。保护点 5、8 格选了板块就马上拿，板块移出游戏。
import { reputationRange } from "./display.js";
import { gainMoney, gainReputation, gainXTokens } from "./resources.js";
import type { BonusTile, GameEvent, GameState, Seat } from "./types.js";

export function takeBonusTile(state: GameState, seat: Seat, tile: BonusTile, events: GameEvent[]) {
    const why = "奖励板块";
    const decide = (d: Parameters<typeof pushDecision>[2]) => pushDecision(state, seat, d);
    switch (tile) {
        case "reputation2":
            return gainReputation(state, seat, 2, why, events);
        case "xToken3":
            return gainXTokens(state, seat, 3, why, events);
        case "money10":
            return gainMoney(state, seat, 10, why, events);
        case "enclosure3":
            return decide({ kind: "freeEnclosure", size: 3 });
        case "draw3":
            // 拿 3 张：每张从牌库抽或者从声望范围内的展示区拿，和卡牌 II 抽牌一样一批批来，抽完不用弃
            return decide({ kind: "drawCards", remaining: 3, range: reputationRange(state, seat), thenDiscard: 0 });
        case "multiplier":
            return decide({ kind: "placeMultiplier" });
        case "university":
            return decide({ kind: "takeUniversity" });
        case "partnerZoo":
            return decide({ kind: "takePartnerZoo" });
        case "sponsorMoney":
            return decide({ kind: "sponsorForMoney" });
    }
}

type NewDecision =
    | { kind: "freeEnclosure"; size: number }
    | { kind: "drawCards"; remaining: number; range: number; thenDiscard: number }
    | { kind: "placeMultiplier" }
    | { kind: "takeUniversity" }
    | { kind: "takePartnerZoo" }
    | { kind: "sponsorForMoney" };

function pushDecision(state: GameState, seat: Seat, d: NewDecision) {
    state.pending.push({ id: `d${state.decisionSeq++}`, seat, ...d });
}

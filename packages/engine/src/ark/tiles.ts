// 奖励板块（基础版 9 块，你 12-17 确认的；E神查卡站的说明）。保护点 5、8 格选了板块就马上拿，板块移出游戏。
import { reputationRange } from "./display.js";
import { gainMoney, gainReputation, gainXTokens } from "./resources.js";
import type { BonusTile, GameEvent, GameState, KeptTile, Seat } from "./types.js";
import type { AnimalCard } from "./content/index.js";
import { ABILITY_EFFECTS } from "./effects/abilities/index.js";
import { canPlaceAny } from "./effects/abilities/decisions/placeBuilding.js";
import { queueAbilityDecision, type AbilityContext } from "./effects/abilities/types.js";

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
            // 海洋世界的灰底那块：拿了留着，自己回合随时用（M7-4）
            if (state.options.marine) return keep(state, seat, "sponsorMoney");
            return decide({ kind: "sponsorForMoney" });
        // ---------- 海洋世界的 6 块（M7-4） ----------
        case "adapt3":
            return ABILITY_EFFECTS.get("ADAPT")!.play(tileCtx(state, seat, "ADAPT", 3, events));
        case "posture3":
            if (!canPlaceAny(state, seat, ["kiosk", "pavilion"], false)) return;
            return queueAbilityDecision(tileCtx(state, seat, "POSTURING", 3, events), "placeBuilding", { buildings: ["kiosk", "pavilion"], remaining: 3 });
        case "snapHand": {
            const p = state.players[seat];
            p.handBonus = (p.handBonus ?? 0) + 1;
            if (state.board.display.some((c) => c !== null)) queueAbilityDecision(tileCtx(state, seat, "SNAPPING_1", 1, events), "snapCard", { remaining: 1, canRefill: false });
            return;
        }
        case "ignore3":
        case "baseIcon":
        case "overtime":
            return keep(state, seat, tile);
    }
}

/** 拿了留着的板块 */
function keep(state: GameState, seat: Seat, tile: KeptTile) {
    const p = state.players[seat];
    (p.keptTiles ??= []).push(tile);
}

/** 借用动物能力那套：牌写"tile"（日志里写"奖励板块的……"） */
const tileCtx = (state: GameState, seat: Seat, keyword: string, value: number, events: GameEvent[]): AbilityContext => ({
    state,
    seat,
    card: { id: "tile" } as AnimalCard,
    keyword,
    value,
    events,
});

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

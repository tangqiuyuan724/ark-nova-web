// 地图的特殊能力（M5-6）。观测塔、户外营地放在 animals.ts / zoo.ts 里（翻饲养区、算饲养区多大），这里是商业港口。
//  - 商业港口（地图 4）：港口连上以后（地图数据 harbor 那几格上有你的建筑；12-18 你定的：只有 (0,5)），
//    自己回合里每回合 1 次，随时可以弃 1 张手牌换 3 元：行动前、行动中、行动后都行；休息里、别人回合里不行
import { discardFromHand } from "./cardsAction.js";
import { zooMap } from "./content/maps/index.js";
import { gainMoney } from "./resources.js";
import type { CardId, GameEvent, GameState, PlayerState, RuleError, Seat } from "./types.js";
import { coveredHexes } from "./zoo.js";

export const HARBOR_MONEY = 3;

/** 港口连上了没有（不是地图 4 就是 false） */
export function harborConnected(p: PlayerState): boolean {
    const harbor = zooMap(p.map).harbor;
    if (harbor === undefined) return false;
    const covered = coveredHexes(p);
    return harbor.some((h) => covered.has(h));
}

export function validateHarbor(state: GameState, seat: Seat, card: CardId): RuleError | null {
    if (state.phase !== "actions") return "wrong-phase";
    if (state.turn !== seat) return "not-your-turn";
    const p = state.players[seat];
    if (!harborConnected(p)) return "harbor-not-connected";
    if (state.harborUsed) return "harbor-used";
    if (!p.hand.includes(card)) return "not-in-hand";
    return null;
}

export function applyHarbor(state: GameState, seat: Seat, card: CardId): GameEvent[] {
    const events: GameEvent[] = [];
    discardFromHand(state, seat, [card], events);
    gainMoney(state, seat, HARBOR_MONEY, "商业港口", events);
    state.harborUsed = true;
    return events;
}

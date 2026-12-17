// 地图上印的奖励（一套用到底，见 content/maps/index.ts 的 MapBonus）、唤醒工人、升级行动卡。
// 地图 A 上哪里印着什么，写在 mapA.json；别的地图在自己的 JSON 里填，这里不用改。
//  - 格子上的放置奖励：盖住时拿（build.ts）
//  - 左边 7 个标记格：支持保护项目时拿走一个标记，拿那一格的奖励（recurring 的以后每次休息再拿，M1-7 的收入）
//  - 右边：第几个伙伴动物园 / 第几所大学 / 第几个被唤醒的工人，露出那一格印的奖励
import { DISPLAY_SIZE } from "./constants.js";
import { zooMap, type MapBonus } from "./content/maps/index.js";
import { reputationRange } from "./display.js";
import { gainConservation, gainMoney, gainReputation, gainXTokens } from "./resources.js";
import type { GameEvent, GameState, Seat } from "./types.js";

/** 拿一个地图奖励。要选的（拿哪张牌、升级哪张卡、饲养区放哪）排成决定 */
export function takeMapBonus(state: GameState, seat: Seat, bonus: MapBonus, why: string, events: GameEvent[]) {
    const decide = (
        d:
            | { kind: "takeFromDisplay"; range: number }
            | { kind: "drawCards"; remaining: number; range: number; thenDiscard: number }
            | { kind: "upgradeAction" }
            | { kind: "freeEnclosure"; size: number },
    ) =>
        state.pending.push({ id: `d${state.decisionSeq++}`, seat, ...d });
    switch (bonus) {
        case "money5":
            return gainMoney(state, seat, 5, why, events);
        case "money10":
            return gainMoney(state, seat, 10, why, events);
        case "money12":
            return gainMoney(state, seat, 12, why, events);
        case "xToken":
            return gainXTokens(state, seat, 1, why, events);
        case "xToken3":
            return gainXTokens(state, seat, 3, why, events);
        case "reputation2":
            return gainReputation(state, seat, 2, why, events);
        case "conservation1":
            return gainConservation(state, seat, 1, why, events);
        case "conservation2":
            return gainConservation(state, seat, 2, why, events);
        case "worker":
            return activateWorker(state, seat, why, events);
        case "upgrade":
            if (state.players[seat].actionSlots.every((c) => c.upgraded)) return;
            return void decide({ kind: "upgradeAction" });
        case "cardInRange":
            // 这个图标（12-17 你说的）：从牌库抽 1 张，或者从声望范围内的展示区拿 1 张。
            // 和奖励板块"抽 3 张"一样用 drawCards（牌库几张 + 展示区哪几格），这里只抽 1 张。
            // 规则书说奖励马上拿，所以范围按拿奖励这一刻的声望算
            return void decide({ kind: "drawCards", remaining: 1, range: reputationRange(state, seat), thenDiscard: 0 });
        case "displayCard":
            return void decide({ kind: "takeFromDisplay", range: DISPLAY_SIZE });
        case "enclosure2":
            return void decide({ kind: "freeEnclosure", size: 2 });
    }
}

/** 唤醒一个躺着的工人（从最下面那格拿）；那格下面印着奖励就拿（看地图的 workerSpaces）。没有躺着的就什么都不发生 */
export function activateWorker(state: GameState, seat: Seat, why: string, events: GameEvent[]) {
    const p = state.players[seat];
    const w = p.workers;
    if (w.lying === 0) return;
    const index = 3 - w.lying; // 第几个被唤醒的（0 起）
    w.lying -= 1;
    w.active += 1;
    events.push({ type: "gain", seat, what: "worker", amount: 1, why });
    const bonus = zooMap(p.map).workerSpaces[index];
    if (bonus) takeMapBonus(state, seat, bonus, `第 ${index + 1} 个工人格`, events);
}

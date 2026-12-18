// 联机时能不能撤销（M3-1，《实现计划-M3-联机上线》2.4 节）。
// 本地试玩随时能撤销；联机要管住，不然能"撤销 → 偷看牌 → 重来"。能撤销要同时满足：
//  1. 最后一步是你自己走的（别人在你后面做过任何事，就不能撤销了）
//  2. 这一步没翻出新信息：从牌库抽了牌、牌库洗了、展示区补了牌或者翻开了、动物能力翻开或抽出了牌
//  3. 不是弃终局计分卡的那一步（弃了不能反悔，12-17 22:13），也不是让保护点第一次到 10 的那一步（12-18 13:17）
//  4. 游戏没结束
// 撤销本身照大创：服务器删掉最后一步，从头重放。这里只判断能不能撤。
import type { GameEvent, GameState, RuleError, Seat } from "./types.js";

/** 撤销时要看的最后一步：谁走的、引擎说发生了什么 */
export interface UndoStep {
    seat: Seat;
    events: readonly GameEvent[];
}

/** 这些事件说明翻出了新信息：撤销以后再走一次，就等于偷看过了 */
// M4-2：动物能力翻开、抽出几张来挑（狩猎、洞察力、食腐、抵抗）也是
const REVEALS: ReadonlySet<GameEvent["type"]> = new Set(["drewCards", "deckReshuffled", "displayRefilled", "displayRevealed", "lookedAtCards"]);

/** 这些事件做了就不能反悔：弃终局计分卡（12-17 22:13）；保护点第一次到 10、大家都要弃（12-18 13:17） */
const IRREVERSIBLE: ReadonlySet<GameEvent["type"]> = new Set(["finalScoringDiscarded", "conservation10"]);

/** 这一步翻出新信息了吗 */
export function revealsInfo(events: readonly GameEvent[]): boolean {
    // 偷窃随机抽走一张手牌（M4-5）也是
    return events.some((e) => REVEALS.has(e.type) || (e.type === "pilfered" && e.card !== undefined));
}

/** seat 能不能撤销最后一步 last（还没走过是 undefined）；能返回 null，不能返回原因 */
export function validateUndo(state: GameState, seat: Seat, last: UndoStep | undefined): RuleError | null {
    if (last === undefined) return "nothing-to-undo";
    if (state.phase === "ended") return "game-over";
    if (last.seat !== seat) return "not-your-step";
    if (revealsInfo(last.events)) return "reveals-info";
    if (last.events.some((e) => IRREVERSIBLE.has(e.type))) return "irreversible";
    return null;
}

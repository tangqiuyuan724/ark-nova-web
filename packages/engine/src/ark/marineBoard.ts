// 海洋世界的协会板、奖励板块、声望 15 格（M7-4）。
//
// 新大学：协会板上一所泛用大学（board.universities 里放着 6 种 marine* 的就是它还在），旁边 6 所带动物图标的。
//  - 拿的时候挑一种还没人拿走的动物；你已经有新大学就不能再拿。拿了以后泛用大学从板上拿走，休息时放回来
//    （resetAssociation：没人拿走的那几种再放回去）
//  - 每所给 1 个研究图标 + 1 个那种动物图标；拿的时候从牌库一张张翻，第一张带那种动物图标的牌（动物或赞助商）进手牌，
//    翻过的按顺序放回牌库底（RulesPal 规则摘要）
// 6 块新奖励板块（E神 ProjectBonuses.ts）：适应 3、姿态 3、精选并手牌上限 +1 是拿了马上用；
//  忽略 3 个条件、基础项目 +1、加班、付钱打赞助商（海洋世界的灰底那块）拿了留着（keptTiles），以后用一次：
//  - 忽略 3 个条件：打动物时别的少条件的办法不够用才用掉（animals.ts）
//  - 基础项目 +1：支持基础保护项目时当 1 个图标（projects.ts 的 wildcard = "tile"）
//  - 加班、付钱打赞助商：自己回合里随时点（指令 { t: "tile" }）
// 声望 15 格：开局放一块；在 15 格上又要加声望时，可以拿这块（代替 +1 吸引力），拿走就没了（resources.ts）
import type { Tag } from "./content/index.js";
import type { AssociationTaskType, GameEvent, GameState, KeptTile, Move, PlayerState, RuleError, Seat, UniversityId } from "./types.js";

export const ALL_BASE_UNIVERSITIES: readonly UniversityId[] = ["handLimit", "science2", "science1reputation2"];

/** 新大学：哪一所给哪种动物图标 */
export const MARINE_UNIVERSITY_TAG = {
    marinePredator: "predator",
    marineHerbivore: "herbivore",
    marineBird: "bird",
    marineReptile: "reptile",
    marinePrimate: "primate",
    marineSeaAnimal: "seaAnimal",
} as const satisfies Partial<Record<UniversityId, Tag>>;
export type MarineUniversity = keyof typeof MARINE_UNIVERSITY_TAG;
export const MARINE_UNIVERSITIES = Object.keys(MARINE_UNIVERSITY_TAG) as MarineUniversity[];
export const isMarineUniversity = (u: string): u is MarineUniversity => u in MARINE_UNIVERSITY_TAG;

/** 这个人的新大学给的动物图标有几个 tag（0 或 1） */
export const marineUniversityIcons = (p: PlayerState, tag: Tag): number => p.universities.filter((u) => isMarineUniversity(u) && MARINE_UNIVERSITY_TAG[u] === tag).length;

/** 留着的奖励板块有没有 */
export const hasKept = (p: PlayerState, t: KeptTile): boolean => (p.keptTiles ?? []).includes(t);

/** 用掉一块留着的奖励板块 */
export function useKept(p: PlayerState, t: KeptTile, events: GameEvent[]) {
    const i = (p.keptTiles ?? []).indexOf(t);
    if (i < 0) return;
    p.keptTiles!.splice(i, 1);
    if (p.keptTiles!.length === 0) delete p.keptTiles;
    events.push({ type: "tileUsed", seat: p.seat, tile: t });
}

/** "忽略 3 个条件"板块最多少几个条件 */
export const IGNORE_TILE_CONDITIONS = 3;

/** 加班能收回哪几项任务上的工人 */
export const overtimeTasks = (p: PlayerState): AssociationTaskType[] =>
    (Object.entries(p.workersOnTask) as [AssociationTaskType, number][]).filter(([, n]) => n > 0).map(([t]) => t);

export function validateUseTile(state: GameState, seat: Seat, move: Extract<Move, { t: "tile" }>): RuleError | null {
    if (state.phase !== "actions") return "wrong-phase";
    if (state.turn !== seat) return "not-your-turn";
    const p = state.players[seat];
    if (!hasKept(p, move.tile)) return "wrong-choice";
    if (move.tile === "overtime") return move.task !== undefined && overtimeTasks(p).includes(move.task) ? null : "wrong-choice";
    return move.task === undefined ? null : "wrong-choice";
}

export function applyUseTile(state: GameState, seat: Seat, move: Extract<Move, { t: "tile" }>): GameEvent[] {
    const events: GameEvent[] = [];
    const p = state.players[seat];
    useKept(p, move.tile, events);
    if (move.tile === "overtime") {
        const task = move.task!;
        p.workersOnTask[task] -= 1;
        p.workers.onBoard -= 1;
        p.workers.active += 1;
        events.push({ type: "workerReturned", seat, task });
    } else {
        state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "sponsorForMoney", why: "奖励板块" });
    }
    return events;
}

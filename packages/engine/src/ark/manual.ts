// 手动结算（总计划第 5 节）。
//  - 打出一张效果引擎还不会自动做的牌，给主人排一个"手动结算"决定，上面就是这张牌
//  - 主人用工具箱一步步改，每一步一条 manual 指令，进日志、大家都看得到；改完回答"结算完了"
//  - 自己回合里随时能用工具箱（补触发类的效果，比如"每次打出灵长类图标……"）
//  - 改出来的局面一样要合规矩：钱不能是负的、标记不能出轨道、建筑照常的放置规则
// 第一版工具箱：加减钱 / 吸引力 / 保护点 / 声望 / X 标记、抽牌、从展示区拿牌、弃牌、推退休息标记、放建筑、升级行动卡、唤醒工人
import { activateWorker } from "./bonuses.js";
import { advanceBreak } from "./breakTrack.js";
import { BUILDINGS } from "./buildings.js";
import { afterBuilding } from "./build.js";
import { BREAK_TRACK_LENGTH, DISPLAY_SIZE, MAX_X_TOKENS, REPUTATION_MAX } from "./constants.js";
import { animalById, type AnimalCard } from "./content/index.js";
import { manualAbilities } from "./effects/abilities/index.js";
import { drawFromDeck } from "./deck.js";
import { reputationCap } from "./resources.js";
import type { GameEvent, GameState, ManualOp, RuleError, Seat } from "./types.js";
import { validatePlacement } from "./zoo.js";
import { isUpgraded } from "./turn.js";

/** 排一个手动结算的决定。abilities：动物牌上还要手动做的那几个能力（M4：别的已经自动做了） */
export function queueManual(state: GameState, seat: Seat, card: string, abilities?: string[]) {
    state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "manual", card, ...(abilities !== undefined ? { abilities } : {}) });
}

/** 打出这只动物要不要手动结算：牌上有还没自动化的能力（M4 起按能力算，effects/abilities） */
export function animalNeedsManual(card: AnimalCard): boolean {
    return manualAbilities(card).length > 0;
}
export const animalNeedsManualById = (id: string) => animalNeedsManual(animalById(id)!);

/** 一次最多抽几张、加减多少（防手滑） */
const MAX_DRAW = 10;
const MAX_DELTA = 50;

export function validateManual(state: GameState, seat: Seat, op: ManualOp): RuleError | null {
    // 自己回合里随时能用；休息时有自己的手动结算（带收入的赞助商）也能用
    const hasManual = state.pending.some((d) => d.seat === seat && d.kind === "manual");
    if (!hasManual) {
        if (state.phase !== "actions") return "wrong-phase";
        if (state.turn !== seat) return "not-your-turn";
    }
    const p = state.players[seat];
    const b = state.board;
    switch (op.op) {
        case "money":
        case "appeal":
        case "conservation":
        case "reputation":
        case "xTokens": {
            if (!Number.isInteger(op.delta) || op.delta === 0 || Math.abs(op.delta) > MAX_DELTA) return "wrong-amount";
            const field = op.op === "money" ? "money" : op.op;
            const after = p[field] + op.delta;
            if (after < 0) return "wrong-amount";
            if (op.op === "xTokens" && after > MAX_X_TOKENS) return "wrong-amount";
            if (op.op === "reputation" && (after < 1 || after > Math.min(reputationCap(state, seat), REPUTATION_MAX))) return "wrong-amount";
            return null;
        }
        case "draw":
            return Number.isInteger(op.count) && op.count >= 1 && op.count <= MAX_DRAW ? null : "wrong-amount";
        case "takeDisplay":
            if (!Number.isInteger(op.slot) || op.slot < 0 || op.slot >= DISPLAY_SIZE) return "out-of-range";
            return b.display[op.slot] === null ? "empty-slot" : null;
        case "discard":
            return p.hand.includes(op.card) ? null : "not-in-hand";
        case "break": {
            if (!Number.isInteger(op.delta) || op.delta === 0) return "wrong-amount";
            if (op.delta > 0) return b.breakRemaining === 0 ? "wrong-amount" : null;
            // 往回退：还没叫休息、退了不超过起点
            if (b.breakCalledBy !== null) return "wrong-amount";
            return b.breakRemaining - op.delta > BREAK_TRACK_LENGTH[state.options.playerCount] ? "wrong-amount" : null;
        }
        case "build":
            if (BUILDINGS[op.building] === undefined) return "wrong-building";
            return validatePlacement(p, op.building, op.hexes, isUpgraded(state, seat, "build"));
        case "upgrade": {
            const c = p.actionSlots.find((a) => a.type === op.card);
            if (c === undefined) return "wrong-choice";
            return c.upgraded ? "already-upgraded" : null;
        }
        case "activateWorker":
            return p.workers.lying > 0 ? null : "wrong-amount";
    }
}

export function applyManual(state: GameState, seat: Seat, op: ManualOp): GameEvent[] {
    const p = state.players[seat];
    const events: GameEvent[] = [{ type: "manual", seat, op }];
    switch (op.op) {
        case "money":
        case "appeal":
        case "conservation":
        case "reputation":
        case "xTokens":
            // 直接改数，不触发轨道上的奖励格（要的话再用工具箱补）
            p[op.op] += op.delta;
            break;
        case "draw": {
            const cards = drawFromDeck(state, op.count, events);
            p.hand.push(...cards);
            events.push({ type: "drewCards", seat, cards, privateTo: seat });
            break;
        }
        case "takeDisplay": {
            const card = state.board.display[op.slot]!;
            state.board.display[op.slot] = null;
            p.hand.push(card);
            events.push({ type: "tookFromDisplay", seat, slot: op.slot, card });
            break;
        }
        case "discard":
            p.hand.splice(p.hand.indexOf(op.card), 1);
            state.board.discard.push(op.card);
            events.push({ type: "discardedCards", seat, cards: [op.card], privateTo: seat });
            break;
        case "break":
            if (op.delta > 0) advanceBreak(state, seat, op.delta, events);
            else state.board.breakRemaining -= op.delta;
            break;
        case "build": {
            const hexes = [...op.hexes];
            p.buildings.push({ type: op.building, hexes, ...(BUILDINGS[op.building].standard ? { occupied: false } : {}) });
            events.push({ type: "built", seat, building: op.building, hexes: [...hexes], cost: 0 });
            afterBuilding(state, seat, { building: op.building, hexes }, events);
            break;
        }
        case "upgrade":
            p.actionSlots.find((a) => a.type === op.card)!.upgraded = true;
            events.push({ type: "upgraded", seat, card: op.card });
            break;
        case "activateWorker":
            activateWorker(state, seat, "手动结算", events);
            break;
    }
    return events;
}

/** 日志里藏掉别人看不到的：弃了哪张 */
export function hideManualOp(op: ManualOp): ManualOp {
    return op.op === "discard" ? { op: "discard", card: "?" } : op;
}

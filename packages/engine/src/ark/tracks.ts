// 三条轨道（版图图 score-board.jpg、规则书第 9、18、19 页）。
//  - 吸引力轨 0~113：每一格对着休息时的收入
//  - 保护点轨：和吸引力轨交错排着，每一格保护点对着一段吸引力；那一段里最小的吸引力 = "目标数"，胜利分 = 吸引力 − 目标数
//    （版图上每格保护点下面印的数 = 100 − 目标数，规则书第 19 页的两个例子都对得上：16 → 76、18 → 70）
//  - 奖励格：保护点 2、5、8、10；声望 5、8、11、12、13、14、15
import type { MapBonus } from "./content/maps/index.js";
import type { GameEvent, GameState, Seat } from "./types.js";

// ---------- 吸引力 → 收入 ----------

/**
 * 吸引力 a 对着的收入（版图上一段段的格子上方印着收入）。从 0 开始：
 * 0~4 每格一档（5~9 元）；5~16 两格一档（10~15）；17~31 三格一档（16~20）；
 * 32~55 四格一档（21~26）；56~95 五格一档（27~34）；96~113 六格一档（35~37）
 */
const INCOME_BANDS: readonly [width: number, count: number][] = [
    [1, 5],
    [2, 6],
    [3, 5],
    [4, 6],
    [5, 8],
    [6, 3],
];
export const APPEAL_MAX = 113;

export function appealIncome(appeal: number): number {
    let start = 0;
    let money = 5;
    for (const [width, count] of INCOME_BANDS) {
        for (let k = 0; k < count; k++) {
            if (appeal < start + width) return money;
            start += width;
            money += 1;
        }
    }
    return money - 1; // 113 以上按最后一档
}

// ---------- 保护点 → 目标数、胜利分 ----------

/** 保护点那一格下面印的数（= 100 − 目标数）：0~10 每格 +2（从 −14 起），10 以后每格 +3 */
export function conservationScore(cp: number): number {
    return cp <= 10 ? -14 + 2 * cp : 6 + 3 * (cp - 10);
}

/** 目标数：保护点对着的那一段吸引力里最小的数 */
export const targetNumber = (cp: number) => 100 - conservationScore(cp);

/** 胜利分 = 吸引力 − 目标数（规则书第 19 页） */
export const victoryPoints = (appeal: number, cp: number) => appeal - targetNumber(cp);

/** 两个标记到了同一段或者交叉了（游戏进入结束，M1-8 用） */
export const markersMet = (appeal: number, cp: number) => appeal >= targetNumber(cp);

// ---------- 声望轨奖励（规则书第 9 页的图） ----------

export const REPUTATION_BONUSES: Readonly<Record<number, MapBonus>> = {
    5: "upgrade",
    8: "worker",
    10: "cardInRange", // 抽 1 张或从声望范围内拿 1 张（12-17 13:35 你说的，图上也有这一格）
    11: "conservation1",
    12: "xToken",
    13: "cardInRange",
    14: "conservation1",
    15: "xToken",
};

// ---------- 保护点轨奖励（版图图、规则书第 18 页） ----------

/** 2 格：升级一张行动卡或者唤醒一个工人；5、8 格：5 元或者旁边的一块奖励板块；10 格：第一次有人到，所有人弃一张终局计分卡 */
export const CONSERVATION_CHOICE_SPACES = [2, 5, 8] as const;
export const CONSERVATION_DISCARD_FINAL = 10;
export const CONSERVATION_TILE_MONEY = 5;

/** 走过保护点 from+1 ~ to 这几格：拿奖励格（排成决定） */
export function passConservation(state: GameState, seat: Seat, from: number, to: number, events: GameEvent[]) {
    const p = state.players[seat];
    for (let v = from + 1; v <= to; v++) {
        if ((CONSERVATION_CHOICE_SPACES as readonly number[]).includes(v) && !p.conservationBonuses.includes(v)) {
            p.conservationBonuses.push(v);
            const id = () => `d${state.decisionSeq++}`;
            if (v === 2) {
                // 两样都做不了（五张都升级了、没有躺着的工人）就不用选
                if (p.actionSlots.some((c) => !c.upgraded) || p.workers.lying > 0) state.pending.push({ id: id(), seat, kind: "conservation2" });
            } else {
                state.pending.push({ id: id(), seat, kind: "conservationTile", space: v as 5 | 8 });
            }
        }
        if (v === CONSERVATION_DISCARD_FINAL && !state.board.conservation10) {
            state.board.conservation10 = true;
            events.push({ type: "conservation10", seat });
            for (const q of state.players) {
                if (q.finalScoring.length > 1) state.pending.push({ id: `d${state.decisionSeq++}`, seat: q.seat, kind: "discardFinalScoring" });
            }
        }
    }
}

/** 走过声望 from+1 ~ to 这几格：拿奖励格（每格每人一次） */
export function passReputation(state: GameState, seat: Seat, from: number, to: number, take: (bonus: MapBonus, why: string) => void) {
    const p = state.players[seat];
    for (let v = from + 1; v <= to; v++) {
        const bonus = REPUTATION_BONUSES[v];
        if (bonus !== undefined && !p.reputationBonuses.includes(v)) {
            p.reputationBonuses.push(v);
            take(bonus, `声望 ${v} 格`);
        }
    }
}

// 能走哪些指令，和随机电脑（只给测试、陪练用）。
// M1-1 只有开局选牌：从 8 张里留 4 张，一共 70 种。
import type { GameState, Move, Seat } from "./types.js";

/** 从 items 里挑 k 个的所有组合（保持原来的顺序） */
export function combinations<T>(items: readonly T[], k: number): T[][] {
    if (k === 0) return [[]];
    if (items.length < k) return [];
    const [first, ...rest] = items;
    return [...combinations(rest, k - 1).map((c) => [first, ...c]), ...combinations(rest, k)];
}

export function getLegalMoves(state: GameState, seat: Seat): Move[] {
    if (state.phase === "setup") {
        const d = state.pending.find((x) => x.kind === "keepCards" && x.seat === seat);
        if (d === undefined) return [];
        return combinations(d.options, d.keep).map((keep) => ({ t: "keepCards", keep }));
    }
    return [];
}

/** 现在有谁能走（开局选牌时是所有还没选的人） */
export function seatsToAct(state: GameState): Seat[] {
    if (state.phase === "setup") return state.pending.filter((d) => d.kind === "keepCards").map((d) => d.seat);
    if (state.phase === "actions" && state.turn !== null) return [state.turn];
    return [];
}

/** 随机电脑：从能走的里随便挑。random 不传就用 Math.random；测试里传带种子的 */
export function pickRandomMove(moves: readonly Move[], random: () => number = Math.random): Move {
    if (moves.length === 0) throw new Error("没有能走的指令");
    return moves[Math.floor(random() * moves.length)];
}

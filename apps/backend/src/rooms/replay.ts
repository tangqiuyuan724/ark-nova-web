// 重放：从开局设置、种子和每一步指令，用引擎把局面重新算出来（照大创的 rooms/replay.ts）。
// 引擎是纯函数，同样的开局、同样的种子、同样的指令，算出来的局面一模一样。
import { applyMove, createGame, validateMove, type GameResult, type GameState, type Move, type Seat, type SetupOptions } from "@ark/engine";
import type { LoggedStep } from "./GameRoom.js";
import type { SavedGame } from "./store.js";

/**
 * 把存档重放成现在的局面和每一步的日志（完整的，没按座位过滤）。
 * 某一步引擎不认了（比如改了规则以后读旧存档），抛错，说明是第几步
 */
export function replay(saved: SavedGame): { state: GameState; steps: LoggedStep[] } {
    let state = createGame(saved.options, saved.seed);
    const steps: LoggedStep[] = [];
    saved.moves.forEach(({ seat, move }, i) => {
        const error = validateMove(state, seat, move);
        if (error !== null) throw new Error(`存档 ${saved.code} 第 ${i + 1} 步重放失败：${error}`);
        const { state: next, events } = applyMove(state, seat, move);
        steps.push({ seat, move, events });
        state = next;
    });
    return { state, steps };
}

/**
 * 一局打完的对局，导出来给整局回放测试用（和大创一样：存档去掉座位令牌，加上打的时候算出来的成绩）。
 * 以后引擎改了规则，拿这些对局重放一遍，成绩对不上就知道改出问题了
 */
export interface RecordedGame {
    code: string;
    /** 打这局时的接口版本 */
    contractVersion: number;
    options: SetupOptions;
    seed: string;
    moves: { seat: Seat; move: Move }[];
    result: GameResult;
}

/** 把一局存档变成导出的对局。这局还没打完时抛错 */
export function recordGame(saved: SavedGame): RecordedGame {
    const { state } = replay(saved);
    if (state.result === null) throw new Error(`${saved.code} 这局还没打完`);
    return {
        code: saved.code,
        contractVersion: saved.contractVersion,
        options: saved.options,
        seed: saved.seed,
        moves: saved.moves,
        result: state.result,
    };
}

/** 导出的对局写成 JSON 文本：别的都正常缩进，每一步占一行，几百步也不会太长，出错时好找 */
export function recordedGameJson(game: RecordedGame): string {
    const { moves, ...rest } = game;
    const head = JSON.stringify(rest, null, 2).slice(0, -2); // 去掉最后的 "\n}"
    const lines = moves.map((m) => `    ${JSON.stringify(m)}`).join(",\n");
    return `${head},\n  "moves": [\n${lines}\n  ]\n}\n`;
}

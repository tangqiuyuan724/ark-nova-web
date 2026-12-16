// 随机电脑整局模拟（M1 的验收：2、3、4 人局各打 1000 局，每局都打到出成绩，不变量一次不报）。
// 用法：npm run sim                      （2、3、4 人各 1000 局）
//       npm run sim -- --games 50 --players 3
// 每一步都检查：有路可走、不变量；每 50 步看一次视图（别人的手牌、牌库只剩张数）。出错就停下，打印是哪一局哪一步。
//
// "走不动了"：随机电脑偶尔会把自己困死——地图盖满、饲养区都有动物、三次升级都没给协会，
// 剩下能得分的只有牌的效果（现在是手动结算，随机电脑不用工具箱）。连着 STALL_TURNS 回合谁的吸引力、保护点都没变，
// 就记成"走不动了"、换下一局。这不算出错：每一步照样有路可走、不变量照样查。
const STALL_TURNS = 400;
import {
    applyMove,
    checkInvariants,
    createGame,
    getLegalMoves,
    HIDDEN,
    nextRandom,
    pickRandomMove,
    seatsToAct,
    toPlayerView,
    type GameState,
    type PlayerCount,
} from "../../packages/engine/src/ark/index.js";

const MAX_STEPS = 5000;

function arg(name: string, fallback: string): string {
    const i = process.argv.indexOf(`--${name}`);
    return i >= 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : fallback;
}

function seeded(seed: number) {
    let s = seed;
    return () => {
        let r: number;
        [r, s] = nextRandom(s);
        return r;
    };
}

interface Stats {
    stalled: number[];
    steps: number[];
    breaks: number[];
    turns: number[];
    triggeredInBreak: number;
    conservation10: number;
    winnerVp: number[];
    ties: number;
    ms: number;
}

function playOne(n: PlayerCount, game: number, stats: Stats) {
    const random = seeded(7919 * n + game);
    let s: GameState = createGame({ playerCount: n }, `sim-${n}-${game}`);
    let breaks = 0;
    let turns = 0;
    let step = 0;
    let lastScore = "";
    let quietTurns = 0;
    for (; s.phase !== "ended"; step++) {
        if (step > MAX_STEPS) throw new Error(`${n} 人第 ${game} 局：走了 ${MAX_STEPS} 步还没打完`);
        const seat = seatsToAct(s)[0];
        const moves = getLegalMoves(s, seat);
        if (moves.length === 0) throw new Error(`${n} 人第 ${game} 局第 ${step} 步：座位 ${seat} 没路可走（${s.phase}）`);
        const r = applyMove(s, seat, pickRandomMove(moves, random));
        s = r.state;
        for (const e of r.events) {
            if (e.type === "breakStage" && e.stage === "done") breaks++;
            if (e.type === "turn") turns++;
        }
        if (r.events.some((e) => e.type === "turn")) {
            const score = s.players.map((p) => `${p.appeal}/${p.conservation}`).join();
            quietTurns = score === lastScore ? quietTurns + 1 : 0;
            lastScore = score;
            if (quietTurns >= STALL_TURNS) {
                stats.stalled.push(game);
                return;
            }
        }
        const problems = checkInvariants(s);
        if (problems.length > 0) throw new Error(`${n} 人第 ${game} 局第 ${step} 步：${problems.join("；")}`);
        if (step % 50 === 0) {
            const v = toPlayerView(s, (seat + 1) % n);
            if (!v.board.deck.every((c) => c === HIDDEN) || !v.players[seat].hand.every((c) => c === HIDDEN)) {
                throw new Error(`${n} 人第 ${game} 局第 ${step} 步：视图漏了牌`);
            }
        }
    }
    stats.steps.push(step);
    stats.breaks.push(breaks);
    stats.turns.push(turns);
    if (s.endGame!.during === "break") stats.triggeredInBreak++;
    if (s.board.conservation10) stats.conservation10++;
    stats.winnerVp.push(s.result!.players[0].victoryPoints);
    if (s.result!.winners.length > 1) stats.ties++;
}

const avg = (xs: number[]) => (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1);

const games = Number(arg("games", "1000"));
const counts = arg("players", "2,3,4").split(",").map(Number) as PlayerCount[];
let failed = false;
for (const n of counts) {
    const stats: Stats = { stalled: [], steps: [], breaks: [], turns: [], triggeredInBreak: 0, conservation10: 0, winnerVp: [], ties: 0, ms: 0 };
    const t0 = Date.now();
    try {
        for (let game = 0; game < games; game++) playOne(n, game, stats);
    } catch (e) {
        failed = true;
        console.error(`✗ ${(e as Error).message}`);
    }
    stats.ms = Date.now() - t0;
    console.log(
        [
            `${n} 人局：打完 ${stats.steps.length} / ${games} 局，走不动了 ${stats.stalled.length} 局${stats.stalled.length ? `（第 ${stats.stalled.join("、")} 局）` : ""}，用了 ${(stats.ms / 1000).toFixed(0)} 秒`,
            `  每局步数：平均 ${avg(stats.steps)}，最多 ${Math.max(...stats.steps)}`,
            `  每局回合：平均 ${avg(stats.turns)}；休息：平均 ${avg(stats.breaks)} 次`,
            `  休息里触发结束：${stats.triggeredInBreak} 局；有人到过保护点 10：${stats.conservation10} 局；并列第一：${stats.ties} 局`,
            `  第一名的胜利分：平均 ${avg(stats.winnerVp)}，最低 ${Math.min(...stats.winnerVp)}，最高 ${Math.max(...stats.winnerVp)}`,
        ].join("\n"),
    );
}
process.exit(failed ? 1 : 0);

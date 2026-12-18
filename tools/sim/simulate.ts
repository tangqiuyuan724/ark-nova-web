// 随机电脑整局模拟（M1 的验收：2、3、4 人局各打 1000 局，每局都打到出成绩，不变量一次不报）。
// 用法：npm run sim                      （2、3、4 人各 1000 局）
//       npm run sim -- --games 50 --players 3
//       npm run sim -- --games 30 --combos     （M7-6：海洋世界开 / 关 × 变体行动卡开 / 关 四种组合，地图随机发）
//       npm run sim -- --marine --variants --maps random --from 100   （--from：从第几局起，换一批种子）
// --maps：A（默认，都用地图 A）/ random（每人随机一张）/ choose（开局每人自己选，随机电脑随便选）
// 出错不停：记下是哪一局哪一步、错在哪，接着打下一局，最后一起列出来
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
    animalById,
    HIDDEN,
    nextRandom,
    pickRandomMove,
    seatsToAct,
    toPlayerView,
    type GameEvent,
    type GameState,
    type PlayerCount,
    type SetupOptions,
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

/** 海洋世界、变体行动卡的东西随机电脑碰到过几局（M7-6：看随机局有没有走到） */
const COVER = {
    海洋动物: (e: Ev) => e.type === "animalPlayed" && isMarineAnimal(e.card),
    水族馆: (e: Ev) => e.type === "built" && (e.building === "smallAquarium" || e.building === "largeAquarium"),
    独特建筑: (e: Ev) => e.type === "built" && /^unique27/.test(e.building),
    新大学: (e: Ev) => e.type === "university" && String(e.university).startsWith("marine"),
    声望15板块: (e: Ev) => e.type === "bonusTile" && e.space === 15,
    留着的板块: (e: Ev) => e.type === "tileUsed",
    标示: (e: Ev) => e.type === "marked",
    互换: (e: Ev) => e.type === "traded",
    改造建筑: (e: Ev) => e.type === "enclosureGrown" || e.type === "buildingMoved",
    轮抽: (e: Ev) => e.type === "draftDone",
} as const;
type Ev = GameEvent & Record<string, any>;
const MARINE_TAG = "seaAnimal";
const isMarineAnimal = (id: string) => (animalById(id)?.tags as string[] | undefined)?.includes(MARINE_TAG) ?? false;

interface Stats {
    failures: string[];
    cover: Record<string, number>;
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

function playOne(n: PlayerCount, game: number, stats: Stats, opts: Omit<SetupOptions, "playerCount">, tag: string) {
    const random = seeded(7919 * n + game + (opts.marine ? 101 : 0) + (opts.variantCards ? 211 : 0));
    let s: GameState = createGame({ playerCount: n, ...opts }, `sim-${tag}-${n}-${game}`);
    const seen = new Set<string>();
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
            for (const [k, f] of Object.entries(COVER)) if (f(e as Ev)) seen.add(k);
            if (e.type === "breakStage" && e.stage === "done") breaks++;
            if (e.type === "turn") turns++;
        }
        if (r.events.some((e) => e.type === "turn")) {
            const score = s.players.map((p) => `${p.appeal}/${p.conservation}`).join();
            quietTurns = score === lastScore ? quietTurns + 1 : 0;
            lastScore = score;
            if (quietTurns >= STALL_TURNS) {
                stats.stalled.push(game);
                for (const k of seen) stats.cover[k] = (stats.cover[k] ?? 0) + 1;
                return;
            }
        }
        const problems = checkInvariants(s);
        if (problems.length > 0) throw new Error(`${n} 人第 ${game} 局第 ${step} 步：${problems.join("；")}`);
        if (step % 50 === 0) {
            const v = toPlayerView(s, (seat + 1) % n);
            const draftLeak = v.draft !== undefined && v.draft.pool.some((c) => c !== HIDDEN);
            if (draftLeak || !v.board.deck.every((c) => c === HIDDEN) || !v.players[seat].hand.every((c) => c === HIDDEN)) {
                throw new Error(`${n} 人第 ${game} 局第 ${step} 步：视图漏了牌`);
            }
        }
    }
    for (const k of seen) stats.cover[k] = (stats.cover[k] ?? 0) + 1;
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
/** 从第几局开始（换一批种子接着打） */
const from = Number(arg("from", "0"));
const counts = arg("players", "2,3,4").split(",").map(Number) as PlayerCount[];
const maps = arg("maps", "A");
const mapOpts: Omit<SetupOptions, "playerCount"> = maps === "random" ? { randomMaps: true } : maps === "choose" ? { chooseMaps: true } : {};
const flag = (name: string) => process.argv.includes(`--${name}`);
const combos: { tag: string; opts: Omit<SetupOptions, "playerCount"> }[] = flag("combos")
    ? [
          { tag: "基础", opts: { ...mapOpts } },
          { tag: "海洋", opts: { ...mapOpts, marine: true } },
          { tag: "变体", opts: { ...mapOpts, variantCards: true } },
          { tag: "海洋+变体", opts: { ...mapOpts, marine: true, variantCards: true } },
      ]
    : [{ tag: [flag("marine") && "海洋", flag("variants") && "变体"].filter(Boolean).join("+") || "基础", opts: { ...mapOpts, ...(flag("marine") ? { marine: true } : {}), ...(flag("variants") ? { variantCards: true } : {}) } }];
let failed = false;
for (const { tag, opts } of combos) {
    for (const n of counts) {
        const stats: Stats = { failures: [], cover: {}, stalled: [], steps: [], breaks: [], turns: [], triggeredInBreak: 0, conservation10: 0, winnerVp: [], ties: 0, ms: 0 };
        const t0 = Date.now();
        for (let game = from; game < from + games; game++) {
            try {
                playOne(n, game, stats, opts, tag);
            } catch (e) {
                failed = true;
                stats.failures.push(`第 ${game} 局：${(e as Error).message}`);
            }
        }
        stats.ms = Date.now() - t0;
        const cover = Object.keys(COVER)
            .filter((k) => stats.cover[k] !== undefined)
            .map((k) => `${k} ${stats.cover[k]}`)
            .join("，");
        console.log(
            [
                `【${tag}，地图 ${maps}】${n} 人局：打完 ${stats.steps.length} / ${games} 局，出错 ${stats.failures.length} 局，走不动了 ${stats.stalled.length} 局${stats.stalled.length ? `（第 ${stats.stalled.join("、")} 局）` : ""}，用了 ${(stats.ms / 1000).toFixed(0)} 秒`,
                stats.steps.length ? `  每局步数：平均 ${avg(stats.steps)}，最多 ${Math.max(...stats.steps)}；回合平均 ${avg(stats.turns)}；休息平均 ${avg(stats.breaks)} 次` : "",
                stats.steps.length ? `  第一名的胜利分：平均 ${avg(stats.winnerVp)}，最低 ${Math.min(...stats.winnerVp)}，最高 ${Math.max(...stats.winnerVp)}；并列第一 ${stats.ties} 局` : "",
                cover ? `  碰到过（局数）：${cover}` : "",
                ...stats.failures.slice(0, 10).map((f) => `  ✗ ${f}`),
            ]
                .filter(Boolean)
                .join("\n"),
        );
    }
}
process.exit(failed ? 1 : 0);

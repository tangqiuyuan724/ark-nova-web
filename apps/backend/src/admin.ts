// 管理员看的对局（照大创的 admin.ts，去掉了派系、老对局认领）。都要管理员账户：
//
//   GET  /api/admin/games              所有对局的概要：开局设置、座位上是谁（归哪个账户）、走了几步、打完了没有、分数
//   GET  /api/admin/games/:code        一局的存档：开局设置、种子、座位、每一步（以后做回放用，M9）
//   POST /api/admin/games/:code/seat   把一个座位指给一个账户：{ seat, nickname }（nickname 空着是不归任何人）
//
// 一般人看自己的对局走 gamesApi.ts（/api/games/…）。"重放一局得出结果"的那一套两边共用，在这里。
// 座位令牌不往外发：它相当于座位的密码。
import { applyMove, conservationScore, createGame, validateMove, type GameState, type Move, type Phase, type Seat, type SetupOptions } from "@ark/engine";
import express, { type Application, type Response } from "express";
import { requireAccount, siteGuard } from "./accounts/accountApi.js";
import { accounts as defaultAccounts, type Account, type AccountStore } from "./accounts/accountStore.js";
import { store, type GamePlayer, type GameRow } from "./rooms/store.js";

/** 一个座位（不带令牌） */
export interface AdminSeat {
    seat: Seat;
    nickname: string;
    bot?: boolean;
    host?: boolean;
    /** 归哪个账户；还没归人的没有这一项 */
    accountId?: string;
    /** 那个账户现在的昵称 */
    account?: string;
}

/**
 * 用现在的引擎把一局重放到最后得出来的结果。
 *  - ended：打完了；playing：还没打完（可能还在打，也可能没人管了）
 *  - broken：重放到第 brokenAt 步时现在的引擎不认了（规则改过），后面的回放不出来
 */
export interface GameOutcome {
    status: "ended" | "playing" | "broken";
    phase: Phase;
    /** broken 时：从 1 数，第几步不认了（0 是连局都开不出来）；error 是引擎给的原因 */
    brokenAt?: number;
    error?: string;
    /** 按座位：现在的分数（和桌上那个数一样：吸引力 + 保护点换的分） */
    scores: number[];
    /** 打完了：按座位，第几名（1 起，并列的一样）；没打完是 null */
    ranks: (number | null)[];
    /** 没打完的：现在该谁做事（"是不是轮到我"用）；打完了、坏了是空的 */
    acting: Seat[];
}

/** 列表里的一局 */
export interface AdminGameSummary {
    code: string;
    /** 开局时间、最后一步的时间，ISO 格式（UTC，带 Z），前端按本地时区显示 */
    createdAt: string;
    lastMoveAt: string | null;
    steps: number;
    contractVersion: number;
    options: SetupOptions;
    seats: AdminSeat[];
    outcome: GameOutcome;
    /** 弃局的时间（ISO）；没弃是 null */
    abandonedAt: string | null;
}

export interface AdminGameList {
    games: AdminGameSummary[];
}

/** 一局的存档（回放用） */
export interface AdminGame {
    code: string;
    createdAt: string;
    contractVersion: number;
    options: SetupOptions;
    seed: string;
    seats: AdminSeat[];
    moves: { seat: Seat; move: Move }[];
}

/** SQLite 的 "2026-12-17 03:23:25"（UTC）写成 "2026-12-17T03:23:25Z" */
export function iso(sqliteTime: string): string {
    return sqliteTime.replace(" ", "T") + "Z";
}

/** 座位去掉令牌，带上归哪个账户（players：这一局的 game_players；name：账户编号 → 现在的昵称） */
export function stripSeats(seats: GameRow["seats"], players: GamePlayer[] = [], name: (id: string) => string | null = () => null): AdminSeat[] {
    return seats
        .map(({ seat, nickname, bot, host }) => {
            const accountId = bot ? null : (players.find((p) => p.seat === seat)?.accountId ?? null);
            const account = accountId === null ? null : name(accountId);
            return {
                seat,
                nickname,
                ...(bot ? { bot } : {}),
                ...(host ? { host } : {}),
                ...(accountId !== null ? { accountId } : {}),
                ...(account !== null ? { account } : {}),
            };
        })
        .sort((a, b) => a.seat - b.seat);
}

/** 重放一局，得出结果。不认的那一步停下，不抛错 */
export function outcomeOf(code: string): GameOutcome {
    const saved = store.load(code);
    if (saved === null) throw new Error(`没有 ${code} 这局`);
    const count = saved.options.playerCount;
    let state: GameState;
    try {
        state = createGame(saved.options, saved.seed);
    } catch (e) {
        return {
            status: "broken", phase: "setup", brokenAt: 0, error: e instanceof Error ? e.message : String(e),
            scores: Array.from({ length: count }, () => 0), ranks: Array.from({ length: count }, () => null), acting: [],
        };
    }
    let brokenAt: number | undefined;
    let error: string | undefined;
    for (const [i, { seat, move }] of saved.moves.entries()) {
        try {
            const problem = validateMove(state, seat, move);
            if (problem !== null) throw new Error(problem);
            state = applyMove(state, seat, move).state;
        } catch (e) {
            brokenAt = i + 1;
            error = e instanceof Error ? e.message : String(e);
            break;
        }
    }
    const result = state.result;
    return {
        status: brokenAt !== undefined ? "broken" : result !== null ? "ended" : "playing",
        phase: state.phase,
        ...(brokenAt !== undefined ? { brokenAt, error } : {}),
        scores: state.players.map((p) => p.appeal + conservationScore(p.conservation)),
        ranks: state.players.map((p) => result?.players.find((r) => r.seat === p.seat)?.rank ?? null),
        acting: brokenAt !== undefined || result !== null ? [] : actingOf(state),
    };
}

/** 现在该谁做事：有待决定的是那几个人，没有就是轮到的人 */
function actingOf(state: GameState): Seat[] {
    if (state.pending.length > 0) return [...new Set(state.pending.map((d) => d.seat))].sort();
    return state.turn === null ? [] : [state.turn];
}

/**
 * 重放的结果记在内存里：同一局步数没变就不用再算。服务器重启以后第一次打开列表要把所有局重放一遍。
 * 每算完一局让出一下，不耽误正在打的人
 */
const outcomes = new Map<string, { steps: number; outcome: GameOutcome }>();
let running: Promise<AdminGameList> | null = null;

/** 删掉对局存档后，清掉对应的重放缓存 */
export function forgetOutcomes(codes: readonly string[]): void {
    for (const code of codes) outcomes.delete(code);
}

const yieldToOthers = () => new Promise<void>((resolve) => setImmediate(resolve));

async function buildList(accounts: AccountStore): Promise<AdminGameList> {
    const rows = store.listGames();
    const names = new Map<string, string | null>();
    const name = (id: string) => {
        if (!names.has(id)) names.set(id, accounts.byId(id)?.nickname ?? null);
        return names.get(id)!;
    };
    const games: AdminGameSummary[] = [];
    for (const row of rows) {
        let cached = outcomes.get(row.code);
        if (cached === undefined || cached.steps !== row.steps) {
            cached = { steps: row.steps, outcome: outcomeOf(row.code) };
            outcomes.set(row.code, cached);
            await yieldToOthers();
        }
        games.push({
            code: row.code,
            createdAt: iso(row.createdAt),
            lastMoveAt: row.lastMoveAt === null ? null : iso(row.lastMoveAt),
            steps: row.steps,
            contractVersion: row.contractVersion,
            options: row.options,
            seats: stripSeats(row.seats, store.gamePlayers(row.code), name),
            outcome: cached.outcome,
            abandonedAt: row.abandonedAt === null ? null : iso(row.abandonedAt),
        });
    }
    games.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.code.localeCompare(a.code));
    return { games };
}

/** 所有对局的概要。同时来了好几个请求（比如连点刷新）：共用一次 */
export function listGames(accounts: AccountStore = defaultAccounts): Promise<AdminGameList> {
    running ??= buildList(accounts).finally(() => {
        running = null;
    });
    return running;
}

/** 一局的存档（回放用）；没有是 null */
export function gameDetail(code: string, accounts: AccountStore = defaultAccounts): AdminGame | null {
    const saved = store.load(code);
    const createdAt = store.createdAt(code);
    if (saved === null || createdAt === null) return null;
    return {
        code,
        createdAt: iso(createdAt),
        contractVersion: saved.contractVersion,
        options: saved.options,
        seed: saved.seed,
        seats: stripSeats(saved.seats, store.gamePlayers(code), (id) => accounts.byId(id)?.nickname ?? null),
        moves: saved.moves,
    };
}

function fail(res: Response, status: number, error: string) {
    res.status(status).json({ error });
}

/** guard：部署以后守"本机来的"那一道（accounts/accountApi.ts 的 siteGuard） */
export function adminRoutes(app: Application, accounts: AccountStore = defaultAccounts, guard: boolean = process.env.NODE_ENV === "production") {
    const api = express.Router();
    api.use("/api/admin/games", siteGuard(guard), requireAccount(accounts), (_req, res, next) => {
        if (!(res.locals.account as Account).admin) return fail(res, 403, "只有管理员能看");
        next();
    });
    api.use("/api/admin/games", express.json({ limit: "8kb" }));

    api.get("/api/admin/games", async (_req, res) => {
        try {
            res.json(await listGames(accounts));
        } catch (e) {
            console.error("对局列表出错", e);
            fail(res, 500, e instanceof Error ? e.message : String(e));
        }
    });

    api.get("/api/admin/games/:code", (req, res) => {
        const code = String(req.params.code).toUpperCase();
        const game = gameDetail(code, accounts);
        if (game === null) return fail(res, 404, `没有 ${code} 这局`);
        res.json(game);
    });

    // 把一个座位指给一个账户（写他现在的昵称；空着是不归任何人）。换了电脑又忘了密码、换了账户时用
    api.post("/api/admin/games/:code/seat", (req, res) => {
        const code = String(req.params.code).toUpperCase();
        const seat = Number(req.body?.seat);
        const nickname = typeof req.body?.nickname === "string" ? req.body.nickname.trim() : "";
        if (!store.gamePlayers(code).some((p) => p.seat === seat)) return fail(res, 404, `${code} 这局没有座位 ${seat + 1}（或者那是电脑）`);
        const target = nickname === "" ? null : accounts.byNickname(nickname);
        if (nickname !== "" && target === null) return fail(res, 404, `没有叫“${nickname}”的账户`);
        if (!store.setSeatAccount(code, seat as Seat, target?.id ?? null, "admin")) return fail(res, 409, `${target?.nickname} 在这一局已经有别的座位了`);
        res.json(gameDetail(code, accounts));
    });

    app.use(api);
}

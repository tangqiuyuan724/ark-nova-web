// 存档：每一局的开局设置、座位和每一步指令，存在一个 SQLite 文件里（照大创的 rooms/store.ts）。
// 局面本身不存：要用的时候用引擎从头重放（replay.ts）。一局游戏 = 开局设置 + 随机种子 + 指令日志。
// 本地试玩存在浏览器里的也是这几样。
//
// 表（《实现计划-M3-联机上线》2.5 节）：
//   games         一局一行：房间码、开局设置、种子、座位、开局时的 CONTRACT_VERSION、开局时间、弃局时间、允不允许旁观
//   moves         一步一行：第几步、谁、什么指令
//   game_players  一局里每个真人座位归哪个账户（"我的对局"用）
//   meta          几件"做过了没有"的事、邀请码
//   users、sessions 账户（accounts/accountStore.ts 建的）
// 大创才有的表（自制派系、派系板图、修改记录、提案箱）不搬。
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { CONTRACT_VERSION, type Move, type Seat, type SetupOptions } from "@ark/engine";

/** 存档格式是第几版（记在 meta 表的 schema_version）。以后给表加栏都在这里加一版。1：M3-1 */
export const SCHEMA_VERSION = 1;

/** 最多保留最近几局对局存档 */
export const MAX_SAVED_GAMES = 10;

/** 一局里的一个真人座位归谁 */
export interface GamePlayer {
    code: string;
    seat: Seat;
    /** 当时坐在这里的名字（存档里记的） */
    nickname: string;
    /** 归哪个账户；还没归的是 null */
    accountId: string | null;
    /** 怎么归过来的：live 登录着坐下的；admin 管理员指的 */
    how: "live" | "admin" | null;
    /** 他自己在"我的对局"里隐藏了这一局 */
    hidden: boolean;
}

/** 开局时坐在一个座位上的人。令牌只存在服务器上，凭它回到这个座位 */
export interface SavedSeat {
    seat: Seat;
    nickname: string;
    /** 电脑玩家没有令牌，是空字符串 */
    seatToken: string;
    /** 电脑玩家；不写就是人 */
    bot?: boolean;
    /** 坐下时登录着的账户（电脑没有） */
    accountId?: string;
    /** 房主（重建房间时房主还是他） */
    host?: boolean;
}

/** 存下来的一局 */
export interface SavedGame {
    code: string;
    options: SetupOptions;
    seed: string;
    seats: SavedSeat[];
    /** 开局时的接口版本。以后规则改了，靠它认出旧存档 */
    contractVersion: number;
    /** 从开局到现在的每一步，按顺序 */
    moves: { seat: Seat; move: Move }[];
}

/** 存档列表里的一行（listGames） */
export interface GameRow {
    code: string;
    options: SetupOptions;
    seats: SavedSeat[];
    contractVersion: number;
    /** 开局时间，UTC，"2026-12-17 03:23:25" */
    createdAt: string;
    /** 现在一共几步 */
    steps: number;
    /** 最后一步的时间，UTC；一步都没走是 null */
    lastMoveAt: string | null;
    /** 弃局的时间，UTC；没弃是 null */
    abandonedAt: string | null;
}

export class GameStore {
    /** 账户（accounts/accountStore.ts）和存档用同一个文件，所以这里让它拿得到 */
    readonly db: DatabaseSync;

    /** file 是存档文件的路径；":memory:" 表示存在内存里（测试用，程序结束就没了） */
    constructor(file: string) {
        if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
        this.db = new DatabaseSync(file);
        // 别的程序（比如 account.sh 跑的脚本）正在写的时候，等它最多 5 秒，不要马上报"文件被锁住了"
        this.db.exec("PRAGMA busy_timeout = 5000");
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS meta (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            CREATE TABLE IF NOT EXISTS games (
                code TEXT PRIMARY KEY,
                options TEXT NOT NULL,
                seed TEXT NOT NULL,
                seats TEXT NOT NULL,
                contract_version INTEGER NOT NULL,
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                abandoned_at TEXT,
                allow_spectate INTEGER NOT NULL DEFAULT 1
            );
            CREATE TABLE IF NOT EXISTS moves (
                code TEXT NOT NULL REFERENCES games (code),
                seq INTEGER NOT NULL,
                seat INTEGER NOT NULL,
                move TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                PRIMARY KEY (code, seq)
            );
            CREATE TABLE IF NOT EXISTS game_players (
                code TEXT NOT NULL,
                seat INTEGER NOT NULL,
                nickname TEXT NOT NULL DEFAULT '',
                account_id TEXT,
                how TEXT,
                hidden INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY (code, seat)
            );
            CREATE INDEX IF NOT EXISTS game_players_account ON game_players (account_id);
        `);
        if (Number(this.getMeta("schema_version") ?? 0) < SCHEMA_VERSION) this.setMeta("schema_version", String(SCHEMA_VERSION));
    }

    private insertPlayers(code: string, seats: SavedSeat[]): void {
        for (const s of seats) {
            if (s.bot === true) continue;
            this.db.prepare("INSERT OR IGNORE INTO game_players (code, seat, nickname, account_id, how) VALUES (?, ?, ?, ?, ?)")
                .run(code, s.seat, s.nickname, s.accountId ?? null, s.accountId !== undefined ? "live" : null);
        }
    }

    // ---------- 对局归谁 ----------

    /** 一局里每个真人座位归谁 */
    gamePlayers(code: string): GamePlayer[] {
        return (this.db.prepare("SELECT * FROM game_players WHERE code = ? ORDER BY seat").all(code) as unknown as PlayerRow[]).map(toPlayer);
    }

    /** 这个账户坐过哪些局的哪个座位 */
    gamesOf(accountId: string): GamePlayer[] {
        return (this.db.prepare("SELECT * FROM game_players WHERE account_id = ?").all(accountId) as unknown as PlayerRow[]).map(toPlayer);
    }

    /** 这个账户在这一局坐哪个座位；没坐是 null */
    seatOf(code: string, accountId: string): Seat | null {
        const row = this.db.prepare("SELECT seat FROM game_players WHERE code = ? AND account_id = ?").get(code, accountId) as { seat: number } | undefined;
        return row?.seat ?? null;
    }

    /** 把一个座位归给一个账户（accountId 是 null：不归任何人）。这个账户在这一局已经有别的座位：不动，返回 false */
    setSeatAccount(code: string, seat: Seat, accountId: string | null, how: GamePlayer["how"]): boolean {
        if (accountId !== null) {
            const other = this.seatOf(code, accountId);
            if (other !== null && other !== seat) return false;
        }
        return this.db.prepare("UPDATE game_players SET account_id = ?, how = ? WHERE code = ? AND seat = ?")
            .run(accountId, accountId === null ? null : how, code, seat).changes === 1;
    }

    /** 在"我的对局"里隐藏、放出来（只影响这个人自己） */
    setHidden(code: string, accountId: string, hidden: boolean): boolean {
        return this.db.prepare("UPDATE game_players SET hidden = ? WHERE code = ? AND account_id = ?").run(hidden ? 1 : 0, code, accountId).changes === 1;
    }

    /** 弃局：没打完的局标成弃局。已经标过不再改时间 */
    abandon(code: string): void {
        this.db.prepare("UPDATE games SET abandoned_at = COALESCE(abandoned_at, datetime('now')) WHERE code = ?").run(code);
    }

    /** 弃局的时间（UTC）；没弃是 null */
    abandonedAt(code: string): string | null {
        return (this.db.prepare("SELECT abandoned_at FROM games WHERE code = ?").get(code) as { abandoned_at: string | null } | undefined)?.abandoned_at ?? null;
    }

    /** 允不允许旁观（房主在开局设置里选，默认允许） */
    allowSpectate(code: string): boolean {
        return (this.db.prepare("SELECT allow_spectate FROM games WHERE code = ?").get(code) as { allow_spectate: number } | undefined)?.allow_spectate !== 0;
    }

    /** 房主开局以后改"允许旁观" */
    setAllowSpectate(code: string, allow: boolean): void {
        this.db.prepare("UPDATE games SET allow_spectate = ? WHERE code = ?").run(allow ? 1 : 0, code);
    }

    /** 真删一局：开局设置、每一步、座位都删掉 */
    deleteGame(code: string): boolean {
        return this.atomic(() => {
            this.db.prepare("DELETE FROM moves WHERE code = ?").run(code);
            this.db.prepare("DELETE FROM game_players WHERE code = ?").run(code);
            return this.db.prepare("DELETE FROM games WHERE code = ?").run(code).changes === 1;
        });
    }

    /** 只保留最近 keep 局（按最后一步时间或开局时间倒序），protect 里的开着的对局不删；返回删掉的房间码 */
    pruneGames(keep: number = MAX_SAVED_GAMES, protect: ReadonlySet<string> = new Set()): string[] {
        return this.atomic(() => {
            const rows = this.db.prepare(`
                SELECT g.code
                FROM games g
                ORDER BY COALESCE((SELECT MAX(created_at) FROM moves WHERE code = g.code), g.created_at) DESC,
                         g.created_at DESC,
                         g.rowid DESC
            `).all() as { code: string }[];
            const toDelete = rows
                .slice(Math.max(0, keep))
                .map((r) => r.code)
                .filter((code) => !protect.has(code));
            for (const code of toDelete) {
                this.db.prepare("DELETE FROM moves WHERE code = ?").run(code);
                this.db.prepare("DELETE FROM game_players WHERE code = ?").run(code);
                this.db.prepare("DELETE FROM games WHERE code = ?").run(code);
            }
            return toDelete;
        });
    }

    /** 开局时记下这一局。allowSpectate：房主在开局设置里选的"允许旁观"，不写是允许 */
    createGame(code: string, options: SetupOptions, seed: string, seats: SavedSeat[], allowSpectate = true): void {
        this.atomic(() => {
            this.db
                .prepare("INSERT INTO games (code, options, seed, seats, contract_version, allow_spectate) VALUES (?, ?, ?, ?, ?, ?)")
                .run(code, JSON.stringify(options), seed, JSON.stringify(seats), CONTRACT_VERSION, allowSpectate ? 1 : 0);
            this.insertPlayers(code, seats);
        });
    }

    /**
     * 记下一步。seq 是执行完这一步以后的版本号：第 1 步是 1，第 2 步是 2……
     * 同一局同一个 seq 只能写一次，写第二次会抛错
     */
    appendMove(code: string, seq: number, seat: Seat, move: Move): void {
        this.db
            .prepare("INSERT INTO moves (code, seq, seat, move) VALUES (?, ?, ?, ?)")
            .run(code, seq, seat, JSON.stringify(move));
    }

    /**
     * 撤销用：删掉最后一步。seq 必须正好是最后一步的 seq（就是撤销前局面的版本号），
     * 不是最后一步、或者没有这一步时抛错，什么都不删
     */
    removeLastMove(code: string, seq: number): void {
        const result = this.db
            .prepare("DELETE FROM moves WHERE code = ? AND seq = ? AND seq = (SELECT MAX(seq) FROM moves WHERE code = ?)")
            .run(code, seq, code);
        if (result.changes !== 1) throw new Error(`${code} 的最后一步不是第 ${seq} 步`);
    }

    /** 所有存档的概要（管理员的对局列表用）：不读每一步的内容，几百局也很快 */
    listGames(): GameRow[] {
        const rows = this.db.prepare(`
            SELECT g.code, g.options, g.seats, g.contract_version, g.created_at, g.abandoned_at,
                   COUNT(m.seq) AS steps, MAX(m.created_at) AS last_move_at
            FROM games g LEFT JOIN moves m ON m.code = g.code
            GROUP BY g.code
        `).all() as { code: string; options: string; seats: string; contract_version: number; created_at: string; abandoned_at: string | null; steps: number; last_move_at: string | null }[];
        return rows.map((r) => ({
            code: r.code,
            options: JSON.parse(r.options),
            seats: JSON.parse(r.seats),
            contractVersion: r.contract_version,
            createdAt: r.created_at,
            steps: r.steps,
            lastMoveAt: r.last_move_at,
            abandonedAt: r.abandoned_at,
        }));
    }

    /** 一局开局的时间（SQLite 记的 UTC）；没有这一局是 null */
    createdAt(code: string): string | null {
        const row = this.db.prepare("SELECT created_at FROM games WHERE code = ?").get(code) as { created_at: string } | undefined;
        return row?.created_at ?? null;
    }

    /** 这个房间码有没有存档 */
    has(code: string): boolean {
        return this.db.prepare("SELECT 1 FROM games WHERE code = ?").get(code) !== undefined;
    }

    /** 读出一局；没有存档是 null */
    load(code: string): SavedGame | null {
        const row = this.db
            .prepare("SELECT options, seed, seats, contract_version FROM games WHERE code = ?")
            .get(code) as { options: string; seed: string; seats: string; contract_version: number } | undefined;
        if (row === undefined) return null;
        const moves = this.db
            .prepare("SELECT seat, move FROM moves WHERE code = ? ORDER BY seq")
            .all(code) as { seat: number; move: string }[];
        return {
            code,
            options: JSON.parse(row.options),
            seed: row.seed,
            seats: JSON.parse(row.seats),
            contractVersion: row.contract_version,
            moves: moves.map((m) => ({ seat: m.seat, move: JSON.parse(m.move) })),
        };
    }

    // ---------- 做过了没有（meta）、邀请码 ----------

    /** 读一项；没有是 null */
    getMeta(key: string): string | null {
        const row = this.db.prepare("SELECT value FROM meta WHERE key = ?").get(key) as { value: string } | undefined;
        return row?.value ?? null;
    }

    /** 写一项（有了就改） */
    setMeta(key: string, value: string): void {
        this.db.prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')").run(key, value);
    }

    /** 正在 atomic 里面套了几层（外面已经开了事务，里面的就不再开） */
    private depth = 0;

    /** 几件事要么都做、要么都不做（中途出错就全部撤回）。可以套着用：只有最外面那一层开事务 */
    private atomic<T>(work: () => T): T {
        if (this.depth > 0) return work();
        this.db.exec("BEGIN IMMEDIATE");
        this.depth++;
        try {
            const result = work();
            this.db.exec("COMMIT");
            return result;
        } catch (e) {
            this.db.exec("ROLLBACK");
            throw e;
        } finally {
            this.depth--;
        }
    }
}

/** game_players 表里的一行 */
interface PlayerRow {
    code: string;
    seat: number;
    nickname: string;
    account_id: string | null;
    how: string | null;
    hidden: number;
}

const toPlayer = (r: PlayerRow): GamePlayer => ({
    code: r.code, seat: r.seat, nickname: r.nickname, accountId: r.account_id, how: r.how as GamePlayer["how"], hidden: r.hidden === 1,
});

/**
 * 服务器用的存档：apps/backend/data/ark.sqlite（data 文件夹不提交）。
 * 跑测试的时候（vitest 会设 VITEST 这个环境变量）存在内存里，不碰真的存档
 */
const SAVE_FILE = fileURLToPath(new URL("../../data/ark.sqlite", import.meta.url));
export const store = new GameStore(process.env.VITEST ? ":memory:" : SAVE_FILE);

// 网页和服务器之间传的东西长什么样（照服务器 apps/backend/src 里的同名类型抄的）。
// 为什么抄一份而不是直接 import 服务器的代码：服务器的文件会把 express、node:sqlite 这些只有服务器才有的东西
// 一起带进网页的类型检查。这里只放网页用得到的字段；服务器改了这些类型，这里要跟着改
// （test/onlineTypes.test.ts 用服务器真发出来的东西对过一遍）。
import type { GameEvent, GameState, Move, Seat } from "@ark/engine";

// ---------- 账户（accounts/accountApi.ts） ----------

export interface AccountView {
    id: string;
    email: string;
    nickname: string;
    admin: boolean;
    mustChangePassword: boolean;
}

export interface LoginResult {
    token: string;
    account: AccountView;
}

export interface NameCheck {
    ok: boolean;
    reason?: string;
}

export interface RegisterInfo {
    inviteRequired: boolean;
}

// ---------- 房间（rooms/GameRoom.ts） ----------

export interface LoggedStep {
    seat: Seat;
    move: Move;
    events: GameEvent[];
}

/** 每走一步，服务器按座位发一次：新局面（自己座位的视图）、刚走的那一步。开局那一次 step 是 null */
export interface Snapshot {
    state: GameState;
    step: LoggedStep | null;
    you: Seat | null;
}

export interface Undone {
    state: GameState;
}

export interface ChatItem {
    id: number;
    name: string;
    seat: Seat | null;
    text: string;
    at: number;
}

export interface SyncReply {
    state: GameState | null;
    steps: LoggedStep[];
    you: Seat | null;
    chat: ChatItem[];
}

/** 房间里大家都看得到的（Colyseus 同步过来的 RoomMeta，转成普通对象） */
export interface RoomMetaJson {
    players: Record<string, { nickname: string; seat: number; connected: boolean; bot: boolean }>;
    phase: "waiting" | "playing" | "ended" | string;
    hostSessionId: string;
    acting: number[];
    version: number;
    botSpeed: BotSpeed | string;
    allowSpectate: boolean;
    spectators: Record<string, { nickname: string }>;
}

export type BotSpeed = "slow" | "normal" | "fast";

// ---------- 对局列表（gamesApi.ts、admin.ts） ----------

export interface LobbyGame {
    code: string;
    steps: number;
    players: { seat: Seat; nickname: string; bot: boolean; connected: boolean }[];
    acting: Seat[];
    spectators: number;
    allowSpectate: boolean;
    mine: boolean;
}

export interface LobbyList {
    games: LobbyGame[];
}

export interface GameSeat {
    seat: Seat;
    nickname: string;
    bot?: boolean;
    host?: boolean;
    accountId?: string;
    account?: string;
}

export interface MyGame {
    code: string;
    createdAt: string;
    lastMoveAt: string | null;
    steps: number;
    seats: GameSeat[];
    outcome: {
        status: "ended" | "playing" | "broken";
        scores: number[];
        ranks: (number | null)[];
        acting: Seat[];
    };
    abandonedAt: string | null;
    mySeat: Seat;
    hidden: boolean;
    live: boolean;
    humans: number;
    canAbandon: boolean;
    canDelete: boolean;
}

export interface MyGameList {
    games: MyGame[];
}

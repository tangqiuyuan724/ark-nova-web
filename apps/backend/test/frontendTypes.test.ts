// 网页那边抄了一份服务器发出去的东西长什么样（apps/frontend/src/online/types.ts）。
// 这里在类型检查时对一遍：服务器的类型改了、网页那份没跟着改，npm run typecheck 就报错。
import { describe, expect, it } from "vitest";
import type * as Front from "../../frontend/src/online/types";
import type { AccountView, LoginResult, NameCheck, RegisterInfo } from "../src/accounts/accountApi";
import type { LobbyList, MyGame, MyGameList } from "../src/gamesApi";
import type { LobbyGame, LoggedStep, Snapshot, SyncReply, Undone } from "../src/rooms/GameRoom";
import type { RoomMeta } from "../src/rooms/schema/RoomMeta";

/** 服务器发的 From 能当成网页以为的 To 用：是就是 true，不是类型就对不上 */
type Fits<From, To> = [From] extends [To] ? true : false;

const checks: true[] = [
    true satisfies Fits<AccountView, Front.AccountView>,
    true satisfies Fits<LoginResult, Front.LoginResult>,
    true satisfies Fits<NameCheck, Front.NameCheck>,
    true satisfies Fits<RegisterInfo, Front.RegisterInfo>,
    true satisfies Fits<LoggedStep, Front.LoggedStep>,
    true satisfies Fits<Snapshot, Front.Snapshot>,
    true satisfies Fits<Undone, Front.Undone>,
    true satisfies Fits<SyncReply, Front.SyncReply>,
    true satisfies Fits<LobbyGame, Front.LobbyGame>,
    true satisfies Fits<LobbyList, Front.LobbyList>,
    true satisfies Fits<MyGame, Front.MyGame>,
    true satisfies Fits<MyGameList, Front.MyGameList>,
    true satisfies Fits<ReturnType<RoomMeta["toJSON"]>, Front.RoomMetaJson>,
];

describe("网页抄的类型", () => {
    it("和服务器的对得上（真正的检查在类型检查里）", () => {
        expect(checks.every(Boolean)).toBe(true);
    });
});

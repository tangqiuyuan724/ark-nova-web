// 自己的对局（gamesApi.ts）和管理员看的对局（admin.ts）：单独开一个只挂这些接口的小服务，用测试的内存存档。
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import express from "express";
import { applyMove, createGame, getLegalMoves, pickRandomMove, seatsToAct, type Seat, type SetupOptions } from "@ark/engine";
import { SESSION_HEADER, accountRoutes } from "../src/accounts/accountApi.js";
import { accounts } from "../src/accounts/accountStore.js";
import { adminRoutes, outcomeOf, type AdminGame, type AdminGameList } from "../src/admin.js";
import { gamesRoutes, type MyGameList } from "../src/gamesApi.js";
import { store, type SavedSeat } from "../src/rooms/store.js";

let server: Server;
let base = "";
const ann = accounts.create("ann@x.com", "安", "h");
const ben = accounts.create("ben@x.com", "本", "h");
const cat = accounts.create("cat@x.com", "猫", "h");
const boss = accounts.create("boss@x.com", "管理员甲", "h");
accounts.setAdmin(boss.id, true);
const as = (id: string) => ({ [SESSION_HEADER]: accounts.startSession(id) });
const annH = as(ann.id);
const benH = as(ben.id);
const catH = as(cat.id);
const bossH = as(boss.id);

async function call(method: string, path: string, headers: Record<string, string>, body?: unknown) {
    const res = await fetch(base + path, {
        method,
        headers: { ...headers, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return { status: res.status, data: (await res.json()) as Record<string, unknown> };
}

/** 存一局：两个座位（安是房主，另一个是本或者电脑），随机走 steps 步（Infinity 是打完） */
function saveGame(code: string, second: "ben" | "bot", steps: number) {
    const options: SetupOptions = { playerCount: 2 };
    const seats: SavedSeat[] = [
        { seat: 0, nickname: "安", seatToken: `tok-${code}-0`, host: true, accountId: ann.id },
        second === "ben" ? { seat: 1, nickname: "本", seatToken: `tok-${code}-1`, accountId: ben.id } : { seat: 1, nickname: "电脑 1", seatToken: "", bot: true },
    ];
    store.createGame(code, options, `seed-${code}`, seats);
    let s = createGame(options, `seed-${code}`);
    let random = 1;
    const next = () => (random = (random * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < steps && s.phase !== "ended"; i++) {
        const seat = seatsToAct(s)[0] as Seat;
        const move = pickRandomMove(getLegalMoves(s, seat), next);
        s = applyMove(s, seat, move).state;
        store.appendMove(code, s.version, seat, move);
    }
    return s;
}

beforeAll(async () => {
    saveGame("DONE2", "ben", Infinity); // 两个人打完了
    saveGame("PLAY2", "ben", 20); // 两个人，没打完
    saveGame("SOLO2", "bot", 10); // 安和电脑，没打完
    const app = express();
    accountRoutes(app, { guard: false, devAccounts: false });
    gamesRoutes(app, accounts, false);
    adminRoutes(app, accounts, false);
    server = await new Promise<Server>((resolve) => {
        const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe("自己的对局", () => {
    it("要登录", async () => {
        for (const path of ["/api/games/mine", "/api/lobby", "/api/games/DONE2"]) expect((await call("GET", path, {})).status, path).toBe(401);
    });

    it("我的对局：只有自己坐过的；带座位、分数、打完了没有、该谁做事；能不能弃局、删除", async () => {
        const mine = (await call("GET", "/api/games/mine", annH)).data as unknown as MyGameList;
        const byCode = new Map(mine.games.map((g) => [g.code, g]));
        expect([...byCode.keys()].sort()).toEqual(["DONE2", "PLAY2", "SOLO2"]);
        expect(byCode.get("DONE2")).toMatchObject({ mySeat: 0, humans: 2, live: false, canAbandon: false, canDelete: false });
        expect(byCode.get("DONE2")!.outcome.status).toBe("ended");
        expect(byCode.get("DONE2")!.outcome.ranks.every((r) => r !== null)).toBe(true);
        expect(byCode.get("PLAY2")).toMatchObject({ humans: 2, canAbandon: true, canDelete: false });
        expect(byCode.get("PLAY2")!.outcome).toMatchObject({ status: "playing" });
        expect(byCode.get("PLAY2")!.outcome.acting.length).toBeGreaterThan(0);
        expect(byCode.get("SOLO2")).toMatchObject({ humans: 1, canAbandon: true, canDelete: true });
        // 座位令牌不往外发
        expect(JSON.stringify(mine)).not.toContain("tok-");

        const bens = (await call("GET", "/api/games/mine", benH)).data as unknown as MyGameList;
        expect(bens.games.map((g) => g.code).sort()).toEqual(["DONE2", "PLAY2"]);
        expect(bens.games.find((g) => g.code === "PLAY2")).toMatchObject({ mySeat: 1, canAbandon: false });
        expect(((await call("GET", "/api/games/mine", catH)).data as unknown as MyGameList).games).toEqual([]);
    });

    it("一局的存档：座位上的人、管理员能看；别人要等打完了才能看（没打完的存档里有看不到的牌）", async () => {
        expect((await call("GET", "/api/games/PLAY2", annH)).status).toBe(200);
        expect((await call("GET", "/api/games/PLAY2", bossH)).status).toBe(200);
        expect((await call("GET", "/api/games/PLAY2", catH)).status).toBe(403);
        const done = await call("GET", "/api/games/DONE2", catH);
        expect(done.status).toBe(200);
        expect((done.data as unknown as AdminGame).moves.length).toBeGreaterThan(50);
        expect(JSON.stringify(done.data)).not.toContain("tok-");
        expect((await call("GET", "/api/games/NOPE9", annH)).status).toBe(404);
        // 房主关了旁观的局：打完了别人也不能看
        store.setAllowSpectate("DONE2", false);
        expect((await call("GET", "/api/games/DONE2", catH)).status).toBe(403);
        store.setAllowSpectate("DONE2", true);
    });

    it("隐藏：只影响自己的列表；没坐过的局隐藏不了", async () => {
        expect((await call("POST", "/api/games/SOLO2/hide", annH, { hidden: true })).status).toBe(200);
        const mine = (await call("GET", "/api/games/mine", annH)).data as unknown as MyGameList;
        expect(mine.games.find((g) => g.code === "SOLO2")!.hidden).toBe(true);
        expect((await call("POST", "/api/games/SOLO2/hide", annH, { hidden: "yes" })).status).toBe(400);
        expect((await call("POST", "/api/games/SOLO2/hide", catH, { hidden: true })).status).toBe(404);
        await call("POST", "/api/games/SOLO2/hide", annH, { hidden: false });
    });

    it("弃局：多人局只有房主能弃；打完的、弃过的不能再弃", async () => {
        expect((await call("POST", "/api/games/PLAY2/abandon", benH)).status).toBe(403);
        expect((await call("POST", "/api/games/DONE2/abandon", annH)).status).toBe(409);
        expect((await call("POST", "/api/games/PLAY2/abandon", annH)).status).toBe(200);
        expect(store.abandonedAt("PLAY2")).not.toBeNull();
        expect((await call("POST", "/api/games/PLAY2/abandon", annH)).status).toBe(409);
        // 弃了的局，别人也能看存档了（打完、弃局都算结束）
        expect((await call("GET", "/api/games/PLAY2", catH)).status).toBe(200);
    });

    it("删除：只有一个真人的局自己能删；多人局只有管理员能删", async () => {
        expect((await call("DELETE", "/api/games/DONE2", annH)).status).toBe(403);
        expect((await call("DELETE", "/api/games/SOLO2", benH)).status).toBe(403);
        expect((await call("DELETE", "/api/games/SOLO2", annH)).status).toBe(200);
        expect(store.has("SOLO2")).toBe(false);
        saveGame("SOLO2", "bot", 10); // 后面的测试还要用
    });

    it("正在进行的对局：要登录；没有开着的房间时是空的（开着的房间在 GameRoom.test.ts 里测）", async () => {
        expect((await call("GET", "/api/lobby", annH)).data).toEqual({ games: [] });
    });
});

describe("管理员看的对局", () => {
    it("只有管理员能看：没登录 401，普通账户 403", async () => {
        expect((await call("GET", "/api/admin/games", {})).status).toBe(401);
        expect((await call("GET", "/api/admin/games", annH)).status).toBe(403);
    });

    it("所有对局：每局重放出结果；座位带账户现在的昵称，不带令牌", async () => {
        const list = (await call("GET", "/api/admin/games", bossH)).data as unknown as AdminGameList;
        expect(list.games.map((g) => g.code).sort()).toEqual(["DONE2", "PLAY2", "SOLO2"]);
        const done = list.games.find((g) => g.code === "DONE2")!;
        expect(done.outcome.status).toBe("ended");
        expect(done.seats).toEqual([
            { seat: 0, nickname: "安", host: true, accountId: ann.id, account: "安" },
            { seat: 1, nickname: "本", accountId: ben.id, account: "本" },
        ]);
        expect(done.createdAt).toMatch(/Z$/);
        expect(JSON.stringify(list)).not.toContain("tok-");
    });

    it("把座位指给另一个账户：要有这个账户；他在这局已经有别的座位不行；空着是不归任何人", async () => {
        const r = await call("POST", "/api/admin/games/DONE2/seat", bossH, { seat: 1, nickname: "猫" });
        expect(r.status).toBe(200);
        expect(store.seatOf("DONE2", cat.id)).toBe(1);
        expect((await call("POST", "/api/admin/games/DONE2/seat", bossH, { seat: 0, nickname: "猫" })).status).toBe(409);
        expect((await call("POST", "/api/admin/games/DONE2/seat", bossH, { seat: 1, nickname: "没这个人" })).status).toBe(404);
        expect((await call("POST", "/api/admin/games/SOLO2/seat", bossH, { seat: 1, nickname: "猫" })).status).toBe(404); // 那是电脑
        await call("POST", "/api/admin/games/DONE2/seat", bossH, { seat: 1, nickname: "本" });
        expect(store.seatOf("DONE2", ben.id)).toBe(1);
    });

    it("重放不出来的局标成 broken，说是第几步，不影响整个列表", () => {
        store.createGame("BROKE", { playerCount: 2 }, "s", [{ seat: 0, nickname: "安", seatToken: "t", accountId: ann.id }]);
        store.appendMove("BROKE", 1, 0, { t: "endTurn" });
        expect(outcomeOf("BROKE")).toMatchObject({ status: "broken", brokenAt: 1 });
        store.deleteGame("BROKE");
    });

    it("pruneGames 只保留最近 10 局，保护开着的房间", () => {
        const codes: string[] = [];
        for (let i = 1; i <= 12; i++) {
            const code = `PRN${String(i).padStart(2, "0")}`;
            codes.push(code);
            store.createGame(code, { playerCount: 2 }, `seed-${code}`, [{ seat: 0, nickname: "安", seatToken: "t", accountId: ann.id }]);
            store.appendMove(code, 1, 0, { t: "endTurn" });
        }
        const protect = new Set(["PRN01"]);
        const removed = store.pruneGames(10, protect);
        expect(removed).toContain("PRN02");
        expect(store.has("PRN01")).toBe(true);
        expect(store.has("PRN02")).toBe(false);
        expect(store.gamePlayers("PRN02")).toEqual([]);
        for (let i = 3; i <= 12; i++) expect(store.has(`PRN${String(i).padStart(2, "0")}`)).toBe(true);
        // 清理测试创建的对局，避免影响后续
        for (const code of codes) store.deleteGame(code);
    });
});

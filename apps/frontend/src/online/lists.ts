// 首页的两个列表：我的对局（/api/games/mine）、正在进行的对局（/api/lobby）。
// 都要登录。首页开着的时候隔一会儿刷新一次，切回这个标签页时也刷新。
import { useEffect } from "react";
import { create } from "zustand";

import { api } from "../app/account";
import type { LobbyGame, LobbyList, MyGame, MyGameList } from "./types";

/** 隔多久刷新一次 */
const EVERY_MS = 15_000;
/** "我的对局"最多列几局（没打完的全列，打完的补到这个数） */
const MY_MAX = 12;

interface Lists {
    /** 还没拿到是 null */
    mine: MyGame[] | null;
    lobby: LobbyGame[];
}

const useLists = create<Lists>(() => ({ mine: null, lobby: [] }));

/**
 * 我的对局怎么排：没打完的在前面（轮到我的最前），打完、弃了的在后面；同一类里最近走过的在前面。
 * 隐藏了的不列
 */
export function sortMyGames(games: MyGame[]): MyGame[] {
    const open = (g: MyGame) => g.outcome.status !== "ended" && g.abandonedAt === null;
    const turn = (g: MyGame) => open(g) && g.outcome.acting.includes(g.mySeat);
    const last = (g: MyGame) => g.lastMoveAt ?? g.createdAt;
    const shown = games.filter((g) => !g.hidden).sort((a, b) => Number(turn(b)) - Number(turn(a)) || Number(open(b)) - Number(open(a)) || last(b).localeCompare(last(a)));
    const unfinished = shown.filter(open);
    return [...unfinished, ...shown.filter((g) => !open(g)).slice(0, Math.max(0, MY_MAX - unfinished.length))];
}

export async function loadMyGames() {
    try {
        const r = await api<MyGameList>("GET", "/api/games/mine");
        useLists.setState({ mine: sortMyGames(r.games) });
    } catch {
        // 连不上：先留着上次的
    }
}

export async function loadLobby() {
    try {
        const r = await api<LobbyList>("GET", "/api/lobby");
        useLists.setState({ lobby: r.games });
    } catch {
        // 连不上：先留着上次的
    }
}

/** 登录着就定时拿两个列表；换了账户、退出了就清掉 */
function usePolling(accountId: string | null) {
    useEffect(() => {
        useLists.setState({ mine: null, lobby: [] });
        if (accountId === null) return;
        const load = () => {
            if (document.visibilityState === "hidden") return;
            void loadMyGames();
            void loadLobby();
        };
        load();
        const timer = setInterval(load, EVERY_MS);
        document.addEventListener("visibilitychange", load);
        return () => {
            clearInterval(timer);
            document.removeEventListener("visibilitychange", load);
        };
    }, [accountId]);
}

/** 我的对局（排好了的）；没登录、还没拿到是 null。同一页只在这里开一次定时刷新 */
export function useMyGames(accountId: string | null): MyGame[] | null {
    usePolling(accountId);
    return useLists((s) => s.mine);
}

/** 正在进行的对局（定时刷新由 useMyGames 开） */
export function useLobby(): LobbyGame[] {
    return useLists((s) => s.lobby);
}

export async function hideGame(code: string) {
    await api("POST", `/api/games/${code}/hide`, { hidden: true }).catch(() => undefined);
    await loadMyGames();
}

export async function abandonGame(code: string) {
    try {
        await api("POST", `/api/games/${code}/abandon`);
    } catch (e) {
        window.alert(e instanceof Error ? e.message : String(e));
    }
    await loadMyGames();
}

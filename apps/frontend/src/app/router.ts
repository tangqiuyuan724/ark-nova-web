// 路由：网址 # 后面写的是哪一页（照大创）。用 # 而不是真的路径：服务器（Caddy）不用做任何配置，刷新、分享链接都不会 404。
//
//   #/                  首页（大厅）：开房间、房间码进入、我的对局、正在进行的对局
//   #/room/ABCDE        房间：开局前是等人的房间，开局以后是桌面
//   #/room/ABCDE/watch  旁观这个房间（首页"正在进行的对局"点进来的）：有空座位也不坐
//   #/local             本地试玩
//   #/codex             图鉴（#/codex/animals 这样带一类）
//   #/about             关于：出处
//   #/dev/maps          开发用的地图标注页
import { useEffect, useState } from "react";

export type Route =
    | { name: "home" }
    | { name: "room"; code: string; watch?: boolean }
    | { name: "local" }
    | { name: "codex" }
    | { name: "about" }
    | { name: "maps" };

/** 把网址 # 后面的部分认成一页。认不出来的回首页 */
export function parseRoute(hash: string): Route {
    const parts = hash.replace(/^#/, "").split("/").filter((p) => p !== "");
    const [page, a] = parts;
    switch (page) {
        case "room": return a && /^[A-Za-z2-9]{5}$/.test(a) ? { name: "room", code: a.toUpperCase(), ...(parts[2] === "watch" ? { watch: true } : {}) } : { name: "home" };
        case "local": return { name: "local" };
        case "codex": return { name: "codex" };
        case "about": return { name: "about" };
        case "dev": return a === "maps" ? { name: "maps" } : { name: "home" };
        default: return { name: "home" };
    }
}

/** 一页的网址（放在 <a href> 里，或者交给 navigate） */
export function href(route: Route): string {
    switch (route.name) {
        case "home": return "#/";
        case "room": return `#/room/${route.code}${route.watch === true ? "/watch" : ""}`;
        case "local": return "#/local";
        case "codex": return "#/codex";
        case "about": return "#/about";
        case "maps": return "#/dev/maps";
    }
}

/** 换一页。replace：不在浏览器的"后退"记录里留下当前这一页 */
export function navigate(route: Route, replace = false) {
    const target = href(route);
    if (window.location.hash === target) return;
    if (replace) window.location.replace(target);
    else window.location.hash = target;
}

/** 现在在哪一页；网址变了组件就重新渲染 */
export function useRoute(): Route {
    const [hash, setHash] = useState(window.location.hash);
    useEffect(() => {
        const onChange = () => setHash(window.location.hash);
        window.addEventListener("hashchange", onChange);
        return () => window.removeEventListener("hashchange", onChange);
    }, []);
    return parseRoute(hash);
}

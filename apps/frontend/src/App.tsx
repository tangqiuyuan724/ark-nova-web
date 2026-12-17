// 路由照大创的 #/ 写法：图鉴（首页）、本地试玩（#/local）、开发用的地图标注页（#/dev/maps）。大厅 M3 再加。
import { useEffect, useState } from "react";

import { LocalPage } from "./local/LocalPage";
import { CodexPage } from "./pages/codex/CodexPage";
import { MapEditorPage } from "./pages/maps/MapEditorPage";

function useHash() {
    const [hash, setHash] = useState(window.location.hash);
    useEffect(() => {
        const on = () => setHash(window.location.hash);
        window.addEventListener("hashchange", on);
        return () => window.removeEventListener("hashchange", on);
    }, []);
    return hash;
}

export function App() {
    const hash = useHash();
    if (hash.startsWith("#/dev/maps")) return <MapEditorPage />;
    if (hash.startsWith("#/local")) return <LocalPage />;
    return <CodexPage />;
}

// 路由照大创的 #/ 写法。现在只有图鉴（首页）和开发用的地图标注页；大厅、桌面从 M2、M3 开始加。
import { useEffect, useState } from "react";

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
    return <CodexPage />;
}

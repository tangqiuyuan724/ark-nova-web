// 路由（网址 # 后面是哪一页，见 app/router.ts）：首页大厅、房间、本地试玩、图鉴、关于、开发用的地图标注页。
// 登录框挂在这里，哪一页（包括桌面）都能弹出来。
import { useEffect } from "react";

import { AccountDialog } from "./app/AccountDialog";
import { loadAccount } from "./app/account";
import { useRoute, type Route } from "./app/router";
import { LocalPage } from "./local/LocalPage";
import { AboutPage } from "./pages/about/AboutPage";
import { CodexPage } from "./pages/codex/CodexPage";
import { HomePage } from "./pages/home/HomePage";
import { MapEditorPage } from "./pages/maps/MapEditorPage";
import { RoomPage } from "./pages/room/RoomPage";

export function App() {
    const route = useRoute();
    useEffect(() => {
        void loadAccount();
    }, []);
    return (
        <>
            {page(route)}
            <AccountDialog />
        </>
    );
}

function page(route: Route) {
    switch (route.name) {
        case "home": return <HomePage />;
        case "room": return <RoomPage key={route.code} code={route.code} watch={route.watch === true} />;
        case "local": return <LocalPage />;
        case "codex": return <CodexPage />;
        case "about": return <AboutPage />;
        case "maps": return <MapEditorPage />;
    }
}

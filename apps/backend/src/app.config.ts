// 游戏服务器的配置（照大创的 app.config.ts，去掉了派系工坊、提案箱）：
//   房间 "game"（rooms/GameRoom.ts）
//   账户的接口 /api/account/…（accounts/accountApi.ts）
//   自己的对局 /api/games/…、正在进行的对局 /api/lobby（gamesApi.ts）
//   管理员：所有对局 /api/admin/games…（admin.ts）、所有账户 /api/admin/users…（accounts/adminUsersApi.ts）
//   /hi：部署脚本用它看服务器起来了没有
import { defineRoom, defineServer, monitor } from "colyseus";

import { accountRoutes } from "./accounts/accountApi.js";
import { adminUsersRoutes } from "./accounts/adminUsersApi.js";
import { adminRoutes, forgetOutcomes } from "./admin.js";
import { gamesRoutes } from "./gamesApi.js";
import { GameRoom } from "./rooms/GameRoom.js";
import { MAX_SAVED_GAMES, store } from "./rooms/store.js";

const server = defineServer({
    rooms: {
        game: defineRoom(GameRoom),
    },

    express: (app) => {
        // 启动时清理超出上限的旧对局，只保留最近 10 局
        forgetOutcomes(store.pruneGames(MAX_SAVED_GAMES));

        app.get("/hi", (_req, res) => {
            res.send("方舟动物园的游戏服务器在跑");
        });

        // 账户：注册、登录、改昵称、改密码，见 accounts/accountApi.ts 开头
        accountRoutes(app);

        // 自己的对局：我的对局、隐藏、弃局、删除，正在进行的对局，见 gamesApi.ts 开头
        gamesRoutes(app);

        // 管理员：所有对局、把座位指给账户；所有账户、重置密码、停用、设管理员
        adminRoutes(app);
        adminUsersRoutes(app);

        // 开发时看房间的监控页（部署以后没有）
        if (process.env.NODE_ENV !== "production") {
            app.use("/monitor", monitor());
        }
    },
});

export default server;

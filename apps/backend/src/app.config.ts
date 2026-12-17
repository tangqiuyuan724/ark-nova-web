// 游戏服务器的配置（照大创的 app.config.ts，去掉了派系工坊、提案箱）：
//   房间 "game"（rooms/GameRoom.ts）
//   账户的接口 /api/account/…（accounts/accountApi.ts）
//   /hi：部署脚本用它看服务器起来了没有
import { defineRoom, defineServer, monitor } from "colyseus";

import { accountRoutes } from "./accounts/accountApi.js";
import { GameRoom } from "./rooms/GameRoom.js";

const server = defineServer({
    rooms: {
        game: defineRoom(GameRoom),
    },

    express: (app) => {
        app.get("/hi", (_req, res) => {
            res.send("方舟动物园的游戏服务器在跑");
        });

        // 账户：注册、登录、改昵称、改密码，见 accounts/accountApi.ts 开头
        accountRoutes(app);

        // 开发时看房间的监控页（部署以后没有）
        if (process.env.NODE_ENV !== "production") {
            app.use("/monitor", monitor());
        }
    },
});

export default server;

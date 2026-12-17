// 游戏服务器的入口：起 Colyseus（端口看 PORT 环境变量，部署时是 2568；不写是 2567）
import { listen } from "@colyseus/tools";

import app from "./app.config.js";

listen(app);

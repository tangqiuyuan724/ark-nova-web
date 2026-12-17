# 方舟动物园网页版（ark-nova-web）

和朋友在网页上联机玩桌游《方舟动物园》（Ark Nova），带海洋世界扩展，2–4 人，可以加电脑。

**这是玩家自己做的非官方、非商业项目**，和游戏的出版商没有关系。喜欢这个游戏的话，请买一盒实体游戏支持出版商。

## 出处

| 东西 | 出处 |
|---|---|
| 游戏《Ark Nova》《Ark Nova: Marine Worlds》的规则、卡牌内容和美术 | 设计 Mathias Wigge，出版 [Feuerland Spiele](https://www.feuerland-spiele.de/spiele/arche-nova/) / [Capstone Games](https://capstone-games.com/board-games/ark-nova/)。版权归他们所有 |
| 卡面组件和样式（`apps/frontend/src/ender/`）、卡牌数据（`packages/engine/src/ark/content/data/`）、中文文案（`apps/frontend/src/ender/locales/zh-CN.json`）、贴图（`apps/frontend/public/img/`） | Ender-Wiggin2019（E神）的查卡站 [Next-Ark-Nova-Cards](https://github.com/Ender-Wiggin2019/Next-Ark-Nova-Cards)（网站：[ark-nova.ender-wiggin.com](https://ark-nova.ender-wiggin.com/)）。E神的查卡站是 [ssimeonoff.github.io](https://github.com/ssimeonoff/ssimeonoff.github.io) 查卡页的重写 |
| 规则文本参考 | RulesPal 的 [基础版规则](https://www.rulespal.com/ark-nova/rulebook)、[海洋世界规则](https://www.rulespal.com/ark-nova-marine-worlds/rulebook) |
| 仓库骨架（房间、存档、账户、部署） | 我们自己的《大创造时代》网页版 |

- 从 E神仓库搬来的每个文件，第一行注释写着原来是哪个文件。
- 卡牌数据由 `tools/data/convert-ender.ts` 从 E神仓库转出来，来源和转换日期见 `packages/engine/src/ark/content/data/SOURCE.md`。

## 目录

```
apps/frontend/     网页（Vite + React）。src/ender 是 E神的卡面组件，public/img 是贴图
apps/backend/      游戏服务器（Colyseus）：房间、账户、存档
packages/engine/   规则引擎 @ark/engine
tools/data/        数据转换脚本
tools/deploy/      部署脚本（照大创）：setup-server.sh、deploy.sh、备份、恢复、账户、邀请码
```

## 怎么跑

要 Node 22 以上。

```bash
npm install
npm run dev:server # 游戏服务器（2567 端口），另开一个窗口
npm run dev        # 网页，打开 http://localhost:3000
npm test           # 测试（快的那套）
npm run test:long  # 全的那套（改规则以后、上线以前跑）
npm run typecheck  # 类型检查
```

## 部署

线上是 <https://ark-nova.ayuana.top>，和大创在同一台服务器上。push 到 `main`，测试过了等你在 GitHub 上批准，自动部署（`.github/workflows/deploy.yml`）。
手动部署、备份、账户：`tools/deploy/` 里每个脚本开头都写了怎么用，先 `cp tools/deploy/server.env.example tools/deploy/server.env`。

重新转换卡牌数据：先把 E神的仓库放在根目录的 `Next-Ark-Nova-Cards-main/`（不进 git），再 `npm run data:convert`。

# 这些数据从哪来

由 `tools/data/convert-ender.ts` 生成，**不要手改**。要改数据就改脚本（或者在引擎里另写修正），再跑 `npm run data:convert`。

- 来源：Ender-Wiggin2019 的 Next-Ark-Nova-Cards（https://github.com/Ender-Wiggin2019/Next-Ark-Nova-Cards），`src/data/` 下的
  Animals、Sponsors、Projects、EndGames、MapBoards、AlternativeMapBoards、ActionCards、ActionCardDescriptions、CardNames，
  和 `src/types/KeyWords.ts`
- 转换日期：2026-12-17
- 游戏《Ark Nova》（方舟动物园）的规则和卡牌内容属于 Feuerland Spiele / Capstone Games

| 文件 | 张数 | 按来源 |
|---|---|---|
| animals.json | 161 | Promo 1，Base 128，Marine World 32 |
| sponsors.json | 82 | Base 64，Marine World 16，Promo 2 |
| projects.json | 32 | Base 32 |
| endgames.json | 17 | Base 11，Marine World 6 |
| maps.json | 25 | Base 8，Promo 7，Beginner 2，Alternative 8 |
| actionCards.json | 50 | 行动卡图片（基础 + 海洋世界的变体） |
| actionCardTexts.json | 20 | 行动卡说明文字的文案键 |
| keywords.json | 71 | 能力关键词和说明文字的文案键 |

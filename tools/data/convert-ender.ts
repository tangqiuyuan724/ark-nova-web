// 把 E神的查卡站仓库（Next-Ark-Nova-Cards）里的卡牌数据转成我们自己的 JSON。
//
// 用法（在仓库根目录）：npm run data:convert
//   前提：E神的仓库放在仓库根目录的 Next-Ark-Nova-Cards-main/ 里（不进 git）。
//   输出：packages/engine/src/ark/content/data/*.json，和一份 SOURCE.md（来源、转换日期、张数）。
//
// 只搬数据，不改数值。有几处整理：
//   - 能力（Ability）是类的实例，转成 { keyword: "SPRINT", value: 3 }，keyword 用 KeyWord 上的静态属性名
//   - 特殊围栏（SpecialEnclosure）也是类的实例，转成 { type, size }
//   - 史前纪元（fan-made）不转：data/prehistoric 不读
//   - 每张牌多一个 nameKey：中文名去 zh-CN 文案里查这个键
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { AnimalsData } from "@/data/Animals";
import { SponsorsData } from "@/data/Sponsors";
import { ProjectsData } from "@/data/Projects";
import { EndGameData } from "@/data/EndGames";
import { MapBoards } from "@/data/MapBoards";
import { AlternativeMapBoards } from "@/data/AlternativeMapBoards";
import { ALL_ACTION_CARDS } from "@/data/ActionCards";
import { ACTION_CARD_DESCRIPTIONS } from "@/data/ActionCardDescriptions";
import { cardNames } from "@/data/CardNames";
import { KeyWord } from "@/types/KeyWords";

const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, "../../packages/engine/src/ark/content/data");

// ---------- 能力关键词：实例 → 静态属性名 ----------

const keywordIds = new Map<KeyWord, string>();
for (const [prop, value] of Object.entries(KeyWord)) {
    if (value instanceof KeyWord) keywordIds.set(value, prop);
}
function keywordId(k: KeyWord): string {
    const id = keywordIds.get(k);
    if (id === undefined) throw new Error(`不认识的能力关键词：${k.name}`);
    return id;
}

type AbilityLike = { keyword: KeyWord; value: string | number };
function abilities(list: AbilityLike[] | undefined) {
    if (list === undefined) return undefined;
    return list.map((a) => (a.value === "" ? { keyword: keywordId(a.keyword) } : { keyword: keywordId(a.keyword), value: a.value }));
}

/**
 * 去掉值是 undefined、null、NaN 的字段，JSON 干净一点。
 * E神的数据里有两处：277 的 appeal 是 null，464（棕头蜘蛛猴）的 rock 是 NaN。意思都当成"不写"
 */
function clean<T extends object>(o: T): T {
    const absent = (v: unknown) => v === undefined || v === null || (typeof v === "number" && Number.isNaN(v));
    return Object.fromEntries(Object.entries(o).filter(([, v]) => !absent(v))) as T;
}

// ---------- 动物 ----------

const animals = AnimalsData.map((a) =>
    clean({
        id: a.id,
        name: a.name,
        nameKey: a.name,
        imageKey: cardNames[a.id],
        latinName: a.latinName,
        endangeredCategory: a.endangeredCategory,
        image: a.image,
        directUseImage: a.directUseImage,
        size: a.size,
        rock: a.rock,
        water: a.water,
        electrical: a.electrical,
        price: a.price,
        requirements: a.requirements,
        tags: a.tags,
        canBeInStandardEnclosure: a.canBeInStandardEnclosure,
        specialEnclosures: a.specialEnclosures?.map((e) => ({ type: e.type, size: e.size })),
        abilities: abilities(a.abilities),
        description: a.description,
        reefDwellerEffect: abilities(a.reefDwellerEffect),
        wave: a.wave,
        reputation: a.reputation,
        appeal: a.appeal,
        conservationPoint: a.conservationPoint,
        source: a.source,
    }),
);

// ---------- 赞助商 ----------

const sponsors = SponsorsData.map((s) =>
    clean({
        id: s.id,
        name: s.name,
        nameKey: s.name,
        imageKey: cardNames[s.id],
        image: s.image,
        directUseImage: s.directUseImage,
        strength: s.strength,
        rock: s.rock,
        water: s.water,
        requirements: s.requirements,
        tags: s.tags,
        // 267 有一条文案键是空的、也不显示的效果，去掉
        effects: s.effects?.filter((e) => e.effectDesc !== "").map((e) => clean({ ...e })),
        reputation: s.reputation,
        appeal: s.appeal,
        conservationPoint: s.conservationPoint,
        source: s.source,
        type: s.type,
    }),
);

// ---------- 保护项目、终局计分卡、地图、行动卡：本来就是普通对象 ----------

const projects = ProjectsData.map((p) => clean({ ...p, nameKey: p.name }));
const endGames = EndGameData.map((e) => clean({ ...e }));
const maps = [...MapBoards, ...AlternativeMapBoards].map((m) => clean({ ...m }));
const actionCards = ALL_ACTION_CARDS.map((c) => clean({ ...c }));
const actionCardTexts = ACTION_CARD_DESCRIPTIONS.map((d) => clean({ ...d }));
/** 能力关键词：id（静态属性名）和说明文字的文案键（说明里的 {} 换成数值） */
const keywords = [...keywordIds.entries()].map(([k, id]) => ({ id, descriptionKey: k.descriptionTemplate }));

// ---------- 写文件 ----------

mkdirSync(OUT, { recursive: true });
const files: [string, unknown[]][] = [
    ["animals.json", animals],
    ["sponsors.json", sponsors],
    ["projects.json", projects],
    ["endgames.json", endGames],
    ["maps.json", maps],
    ["actionCards.json", actionCards],
    ["actionCardTexts.json", actionCardTexts],
    ["keywords.json", keywords],
];
for (const [name, list] of files) {
    writeFileSync(join(OUT, name), JSON.stringify(list, null, 2) + "\n");
}

const count = (list: { source?: string; cardSource?: string }[]) => {
    const c: Record<string, number> = {};
    for (const x of list) {
        const k = x.source ?? x.cardSource ?? "-";
        c[k] = (c[k] ?? 0) + 1;
    }
    return Object.entries(c)
        .map(([k, v]) => `${k} ${v}`)
        .join("，");
};
const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
const source = `# 这些数据从哪来

由 \`tools/data/convert-ender.ts\` 生成，**不要手改**。要改数据就改脚本（或者在引擎里另写修正），再跑 \`npm run data:convert\`。

- 来源：Ender-Wiggin2019 的 Next-Ark-Nova-Cards（https://github.com/Ender-Wiggin2019/Next-Ark-Nova-Cards），\`src/data/\` 下的
  Animals、Sponsors、Projects、EndGames、MapBoards、AlternativeMapBoards、ActionCards、ActionCardDescriptions、CardNames，
  和 \`src/types/KeyWords.ts\`
- 转换日期：${today}
- 游戏《Ark Nova》（方舟动物园）的规则和卡牌内容属于 Feuerland Spiele / Capstone Games

| 文件 | 张数 | 按来源 |
|---|---|---|
| animals.json | ${animals.length} | ${count(animals)} |
| sponsors.json | ${sponsors.length} | ${count(sponsors)} |
| projects.json | ${projects.length} | ${count(projects)} |
| endgames.json | ${endGames.length} | ${count(endGames)} |
| maps.json | ${maps.length} | ${count(maps)} |
| actionCards.json | ${actionCards.length} | 行动卡图片（基础 + 海洋世界的变体） |
| actionCardTexts.json | ${actionCardTexts.length} | 行动卡说明文字的文案键 |
| keywords.json | ${keywords.length} | 能力关键词和说明文字的文案键 |
`;
writeFileSync(join(OUT, "SOURCE.md"), source);
console.log(source);

// 文案齐不齐：数据里引用的每个文案键，zh-CN 里都要查得到（查不到的话卡面上会直接露出英文键）。
import { ANIMALS, END_GAMES, KEYWORDS, MAPS, PROJECTS, SPONSORS } from "@ark/engine";
import { describe, expect, it } from "vitest";

import zhCN from "../src/ender/locales/zh-CN.json";

/** 和 src/i18n.ts 一样的查法：整个键先查一次，查不到再按 "." 分层查 */
function lookup(key: string): unknown {
    const dict = zhCN as Record<string, unknown>;
    if (key in dict) return dict[key];
    let node: unknown = dict;
    for (const part of key.split(".")) {
        if (typeof node !== "object" || node === null || !(part in node)) return undefined;
        node = (node as Record<string, unknown>)[part];
    }
    return node;
}

function missing(keys: string[]) {
    return [...new Set(keys)].filter((k) => typeof lookup(k) !== "string");
}

describe("zh-CN 文案", () => {
    it("动物、赞助商、保护项目的名字", () => {
        expect(missing([...ANIMALS, ...SPONSORS, ...PROJECTS].map((c) => c.nameKey))).toEqual([]);
    });
    it("赞助商效果（卡面上显示的那些；display: false 的不显示，有 18 条在 zh-CN 里本来就没有）、保护项目说明", () => {
        const shown = SPONSORS.flatMap((s) => (s.effects ?? []).filter((e) => e.display !== false).map((e) => e.effectDesc));
        expect(missing(shown)).toEqual([]);
        expect(missing(PROJECTS.map((p) => p.description.effectDesc))).toEqual([]);
    });
    it("动物能力的说明（礁栖效果在卡面上只画图标，不查文字）", () => {
        const used = new Set(ANIMALS.flatMap((a) => (a.abilities ?? []).map((x) => x.keyword)));
        expect(missing(KEYWORDS.filter((k) => used.has(k.id)).map((k) => k.descriptionKey))).toEqual([]);
    });
    it("终局计分卡、地图的名字和说明（只有 1 档的终局卡，卡面上不显示 description，文字写在档位里）", () => {
        expect(missing(END_GAMES.flatMap((e) => (e.scoreArray.length === 1 ? [e.name] : [e.name, e.description.effectDesc])))).toEqual([]);
        expect(missing(MAPS.flatMap((m) => [m.name, ...m.description]))).toEqual([]);
    });
});

// 卡牌数据的校验：张数、编号不重复、字段在合理范围里、引用的东西都存在。
// 张数是 2026-12-17 第一次转换时数出来的，对过 E神网站。数据有意变动时（比如 M7 补海洋世界的替换牌）改这里的数。
import { describe, expect, it } from "vitest";
import {
    ACTION_CARDS,
    ACTION_CARD_TEXTS,
    ANIMALS,
    END_GAMES,
    KEYWORDS,
    MAPS,
    PROJECTS,
    SPONSORS,
    animalById,
    type CardSource,
    type Tag,
} from "../src/ark/index.js";

const ANIMAL_TAGS = ["bird", "predator", "reptile", "herbivore", "primate", "pet", "bear", "seaAnimal"];
const CONTINENTS = ["africa", "americas", "asia", "australia", "europe"];
const KNOWN_TAGS = new Set<Tag>([
    ...ANIMAL_TAGS,
    ...CONTINENTS,
    "science", "rock", "water", "appeal", "reputation", "reputation_3", "Partner Zoo", "university", "kiosk",
    "animalsI", "animalsII", "buildI", "buildII", "cardsI", "cardsII", "sponsorsI", "sponsorsII",
    "associationI", "associationII", "workerI", "workerII", "upgrade", "animal-size-4", "animal-size-2",
    "all-animals", "all-continents",
] as Tag[]);

function countBySource(list: { source: CardSource }[]) {
    const c: Record<string, number> = {};
    for (const x of list) c[x.source] = (c[x.source] ?? 0) + 1;
    return c;
}

function expectUniqueIds(list: { id: string }[]) {
    const ids = list.map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
}

describe("张数", () => {
    it("动物 161 张：基础 128、海洋世界 32、promo 1（水豚）", () => {
        expect(ANIMALS).toHaveLength(161);
        expect(countBySource(ANIMALS)).toEqual({ Base: 128, "Marine World": 32, Promo: 1 });
    });
    it("赞助商 82 张：基础 64、海洋世界 16、promo 2", () => {
        expect(SPONSORS).toHaveLength(82);
        expect(countBySource(SPONSORS)).toEqual({ Base: 64, "Marine World": 16, Promo: 2 });
    });
    it("保护项目 33 张（E神 32 张 + 海洋世界 133）、终局计分卡 17 张、地图 25 张、行动卡 50 面", () => {
        expect(PROJECTS).toHaveLength(33);
        expect(PROJECTS.filter((p) => p.source === "Marine World").map((p) => p.id)).toEqual(["133"]);
        expect(END_GAMES).toHaveLength(17);
        expect(MAPS).toHaveLength(25);
        expect(ACTION_CARDS).toHaveLength(50);
        expect(ACTION_CARD_TEXTS).toHaveLength(20);
    });
    it("基础版的五张行动卡，每张两面（I / II）", () => {
        const base = ACTION_CARDS.filter((c) => c.isBase);
        expect(base).toHaveLength(10);
        for (const cat of ["animals", "association", "build", "cards", "sponsors"]) {
            expect(base.filter((c) => c.category === cat).map((c) => c.level).sort()).toEqual([1, 2]);
        }
    });
});

describe("编号", () => {
    it("每一类里编号不重复", () => {
        for (const list of [ANIMALS, SPONSORS, PROJECTS, END_GAMES, MAPS, ACTION_CARDS, ACTION_CARD_TEXTS, KEYWORDS]) {
            expectUniqueIds(list);
        }
    });
    it("动物、赞助商、项目三类之间编号也不重复（以后手牌、展示区里混在一起，只靠编号认牌）", () => {
        expectUniqueIds([...ANIMALS, ...SPONSORS, ...PROJECTS]);
    });
    it("编号范围：项目 1xx、赞助商 2xx、动物 3xx~5xx", () => {
        for (const p of PROJECTS) expect(p.id).toMatch(/^1\d\d$/);
        for (const s of SPONSORS) expect(s.id).toMatch(/^2\d\d$/);
        for (const a of ANIMALS) expect(a.id).toMatch(/^[345]\d\d$/);
    });
    it("按编号查得到", () => {
        expect(animalById("401")?.name).toBe("CHEETAH");
    });
});

describe("动物", () => {
    it("费用、尺寸、三项数值在合理范围里", () => {
        for (const a of ANIMALS) {
            expect(a.price, a.id).toBeGreaterThanOrEqual(0);
            expect(a.price, a.id).toBeLessThanOrEqual(40);
            expect(a.size, a.id).toBeGreaterThanOrEqual(0);
            expect(a.size, a.id).toBeLessThanOrEqual(5);
            for (const v of [a.appeal, a.reputation, a.conservationPoint, a.rock, a.water]) {
                if (v !== undefined) expect(v, a.id).toBeGreaterThanOrEqual(0);
            }
        }
    });
    it("图标和条件都认得", () => {
        for (const a of ANIMALS) {
            for (const t of [...a.tags, ...(a.requirements ?? [])]) expect(KNOWN_TAGS.has(t), `${a.id} ${t}`).toBe(true);
        }
    });
    it("能力的关键词都在关键词表里", () => {
        const known = new Set(KEYWORDS.map((k) => k.id));
        for (const a of ANIMALS) {
            for (const ab of [...(a.abilities ?? []), ...(a.reefDwellerEffect ?? [])]) {
                expect(known.has(ab.keyword), `${a.id} ${ab.keyword}`).toBe(true);
            }
        }
    });
    it("每张动物都有插画文件名", () => {
        for (const a of ANIMALS) expect(a.imageKey, a.id).toMatch(/^A\d{3}_/);
    });
    it("海洋世界的动物才有礁栖效果、波浪图标", () => {
        for (const a of ANIMALS) {
            if (a.source !== "Marine World") {
                expect(a.reefDwellerEffect ?? [], a.id).toEqual([]);
                expect(a.wave ?? false, a.id).toBe(false);
            }
        }
    });
});

describe("赞助商", () => {
    it("等级 1~10，图标认得", () => {
        for (const s of SPONSORS) {
            expect(s.strength, s.id).toBeGreaterThanOrEqual(1);
            expect(s.strength, s.id).toBeLessThanOrEqual(10);
            for (const t of [...s.tags, ...(s.requirements ?? [])]) expect(KNOWN_TAGS.has(t), `${s.id} ${t}`).toBe(true);
        }
    });
    it("效果文字的文案键都是 sponsors.xxx；没有效果文字的只有 205、223、277（只有图标和数值）", () => {
        for (const s of SPONSORS) for (const e of s.effects ?? []) expect(e.effectDesc, s.id).toMatch(/^sponsors\./);
        expect(SPONSORS.filter((s) => (s.effects ?? []).length === 0).map((s) => s.id)).toEqual(["205", "223", "277"]);
    });
});

describe("保护项目", () => {
    it("每张三个格子，位置 1、2、3", () => {
        for (const p of PROJECTS) expect(p.slots.map((s) => s.position), p.id).toEqual([1, 2, 3]);
    });
});

describe("终局计分卡", () => {
    it("分数档位是 4 档或 1 档", () => {
        for (const e of END_GAMES) expect([1, 4], e.id).toContain(e.scoreArray.length);
    });
});

// 效果框架（M4-1）：能力按牌上的顺序做；自动的马上做，没自动化的排一个手动结算，上面写着还剩哪几个
import { describe, expect, it } from "vitest";
import { ABILITY_NAME, abilityLabel, ANIMALS, isAbilityAutomated, manualAbilitiesById } from "../../src/ark/index.js";
import { started } from "../helpers.js";
import { gained, playAnimal } from "./play.js";

describe("效果框架", () => {
    it("曼加利察猪（刨挖 1 + 萌宠动物）：萌宠自动 +3；手动结算只剩刨挖", () => {
        const s = started();
        const seat = s.turn!;
        const r = playAnimal(s, "524");
        expect(gained(r, "appeal", "524")).toBe(3);
        const manual = r.state.pending.filter((d) => d.kind === "manual");
        expect(manual).toHaveLength(1);
        expect(manual[0]).toMatchObject({ seat, card: "524", abilities: ["DIGGING"] });
    });

    it("基础版每个关键词都有中文名；M4-1 自动的 11 个 + 水亲和", () => {
        const base = new Set(ANIMALS.filter((a) => a.source === "Base").flatMap((a) => (a.abilities ?? []).map((x) => x.keyword)));
        expect(base.size).toBe(44);
        for (const k of base) expect(ABILITY_NAME[k]).toBeTruthy();
        const auto = [...base].filter(isAbilityAutomated).sort();
        expect(auto).toEqual(
            ["DOMINANCE", "FULL_THROATED", "ICONIC_ANIMAL", "INVENTIVE", "INVENTIVE_BEAR", "INVENTIVE_PRIMARY", "JUMPING", "PACK", "PETTING_ZOO_ANIMAL", "SPONSOR_MAGNET", "SPRINT"].sort(),
        );
        expect(isAbilityAutomated("WATER_AFFINITY")).toBe(true);
        expect(manualAbilitiesById("519")).toEqual([]);
        expect(abilityLabel("SPRINT", 3)).toBe("疾跑 3");
        expect(abilityLabel("ICONIC_ANIMAL", "Europe")).toBe("标志性动物：欧洲");
        expect(abilityLabel("SNAPPING_2")).toBe("捕捉 2");
    });
});

// 效果框架（M4-1）：能力按牌上的顺序做；自动的马上做，没自动化的排一个手动结算，上面写着还剩哪几个
import { describe, expect, it } from "vitest";
import { ABILITY_NAME, abilityLabel, ANIMALS, applyMove, getLegalMoves, isAbilityAutomated, manualAbilitiesById, validateMove } from "../../src/ark/index.js";
import { addAnimal, give, putCard, started } from "../helpers.js";
import { animalMove, answer, deckTop, gained, placeBuilding, playAnimal } from "./play.js";

describe("效果框架", () => {
    it("曼加利察猪（刨挖 1 + 萌宠动物）：萌宠自动 +3，刨挖排成决定；不弹手动结算", () => {
        const s = started();
        const seat = s.turn!;
        const r = playAnimal(s, "524");
        expect(gained(r, "appeal", "524")).toBe(3);
        expect(r.state.pending.filter((d) => d.kind === "manual")).toHaveLength(0);
        expect(r.state.pending.find((d) => d.kind === "digging")).toMatchObject({ seat, card: "524", keyword: "DIGGING", value: 1, remaining: 1 });
    });

    it("细纹斑马（推动：赞助商 + 群集动物 2）：都自动了，推动排成\"做完以后\"挪行动卡（M4-4），不弹手动结算", () => {
        const s = started();
        const seat = s.turn!;
        for (const [id, size] of [["428", 3], ["430", 2], ["426", 5]] as const) addAnimal(s, seat, id, size); // 三个非洲图标
        const r = playAnimal(s, "429");
        expect(r.state.pending.filter((d) => d.kind === "manual")).toHaveLength(0);
        expect(r.state.pending.find((d) => d.kind === "moveActionCard")).toMatchObject({ seat, card: "429", keyword: "BOOST_SPONSORS", cards: ["sponsors"], to: [1, 5] });
    });

    it("动物行动打两只：第一只的能力（狩猎留哪张）做完才能打第二只", () => {
        const s = started();
        const seat = s.turn!;
        give(s, seat, "445"); // 冠豪猪
        deckTop(s, ["405", "406"]);
        const first = animalMove(s, "404"); // 狞猫（狩猎 2）
        putCard(s, seat, "animals", 4, true); // 动物 II 强度 5：能打两只
        const at = placeBuilding(s, seat, "enclosure1")[0];
        let st = applyMove(s, seat, first).state;
        const second = st.pending.find((d) => d.kind === "playAnimal")!;
        const move = { t: "decide" as const, id: second.id, choice: { kind: "playAnimal" as const, play: { card: "445", from: "hand" as const, at } } };
        expect(validateMove(st, seat, move)).toBe("decision-pending");
        expect(getLegalMoves(st, seat).every((m) => m.t === "decide" && m.choice.kind === "chooseCards")).toBe(true);
        st = answer(st, "chooseCards", { kind: "chooseCards", cards: ["406"] }).state;
        expect(validateMove(st, seat, move)).toBeNull();
    });

    it("基础版每个关键词都有中文名；M4-1 自动的 11 个 + 水亲和，M4-2 再加 10 个，M4-3 再加 3 个，M4-4 再加 15 个，M4-5 再加 5 个：44 个全自动了", () => {
        const base = new Set(ANIMALS.filter((a) => a.source === "Base").flatMap((a) => (a.abilities ?? []).map((x) => x.keyword)));
        expect(base.size).toBe(44);
        for (const k of base) expect(ABILITY_NAME[k]).toBeTruthy();
        const auto = [...base].filter(isAbilityAutomated).sort();
        const m41 = ["DOMINANCE", "FULL_THROATED", "ICONIC_ANIMAL", "INVENTIVE", "INVENTIVE_BEAR", "INVENTIVE_PRIMARY", "JUMPING", "PACK", "PETTING_ZOO_ANIMAL", "SPONSOR_MAGNET", "SPRINT"];
        const m42 = ["SUN_BATHING", "SCAVENGING", "HUNTER", "POUCH", "DIGGING", "SNAPPING_1", "SNAPPING_2", "PERCEPTION_4", "RESISTANCE", "ASSERTION"];
        const m43 = ["POSTURING", "PEACOCKING", "FLOCK_ANIMAL"];
        const m44 = ["CLEVER", "DETERMINATION", ...["ASSOCIATION", "BUILDING", "CARD", "SPONSORS", "ANIMAL"].map((x) => `BOOST_${x}`), ...["ASSOCIATION", "BUILDING", "CARD", "SPONSORS"].map((x) => `MULTIPLIER_${x}`), ...["ASSOCIATION", "BUILDING", "CARDS", "SPONSORS"].map((x) => `ACTION_${x}`)];
        const m45 = ["PILFERING_1", "PILFERING_2", "VENOM", "CONSTRICTION", "HYPNOSIS"];
        expect(auto).toEqual([...m41, ...m42, ...m43, ...m44, ...m45].sort());
        expect(auto).toHaveLength(44);
        expect(isAbilityAutomated("WATER_AFFINITY")).toBe(true);
        expect(manualAbilitiesById("519")).toEqual([]);
        expect(abilityLabel("SPRINT", 3)).toBe("疾跑 3");
        expect(abilityLabel("ICONIC_ANIMAL", "Europe")).toBe("标志性动物：欧洲");
        expect(abilityLabel("SNAPPING_2")).toBe("捕捉 2");
    });
});

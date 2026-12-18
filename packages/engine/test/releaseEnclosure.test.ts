// 放归野外：翻哪个饲养区回空由玩家选（12-18 02:33）
import { describe, expect, it } from "vitest";
import { ANIMALS, applyMove, checkInvariants, flipChoices, getLegalMoves, PROJECTS, validateMove, type Move } from "../src/ark/index.js";
import { give, putCard, started, takeOut } from "./helpers.js";
import { placeBuilding } from "./abilities/play.js";

describe("放归野外翻哪个饲养区", () => {
    it("能翻的几个里挑一个；别的不行；不写就自动挑", () => {
        const s = started(2, "rel-enc");
        const me = s.turn!;
        const p = s.players[me];
        putCard(s, me, "association", 4);
        p.workers = { active: 4, lying: 0, onBoard: 0 };
        p.money = 80;
        const rel = PROJECTS.find((c) => c.type === "Release" && c.tag === "bird" && c.source === "Base")!;
        give(s, me, rel.id);
        // 两只住标准饲养区的小鸟（没岩石、水要求），两个有动物的 3 格饲养区
        const birds = ANIMALS.filter((a) => a.source === "Base" && a.tags.includes("bird" as never) && a.size <= 2 && !(a.rock ?? 0) && !(a.water ?? 0)).slice(0, 2);
        for (const a of birds) {
            takeOut(s, a.id);
            p.animals.push({ card: a.id, housing: "standard", tokens: 0 });
        }
        p.buildings = p.buildings.filter((b) => !b.type.startsWith("enclosure"));
        const e1 = placeBuilding(s, me, "enclosure3", {}, true);
        const e2 = placeBuilding(s, me, "enclosure3", {}, true);
        expect(checkInvariants(s)).toEqual([]);
        expect(flipChoices(p, birds[0]).length).toBe(2);
        const base = getLegalMoves(s, me).find((m) => m.t === "association" && m.tasks[0].task === "project" && m.tasks[0].support.release === birds[0].id) as Extract<Move, { t: "association" }>;
        expect(base).toBeDefined();
        const sup = (enclosure?: string): Move => ({ ...base, tasks: [{ task: "project", support: { ...(base.tasks[0] as { support: object }).support, ...(enclosure ? { enclosure } : {}) } as never }] });
        // 挑第二个
        const r = applyMove(s, me, sup(e2[0]));
        expect(checkInvariants(r.state)).toEqual([]);
        const bs = r.state.players[me].buildings;
        expect(bs.find((b) => b.hexes.includes(e2[0]))!.occupied).toBe(false);
        expect(bs.find((b) => b.hexes.includes(e1[0]))!.occupied).toBe(true);
        // 不是能翻的不行（空着的格子）
        const empty = p.buildings.find((b) => !b.hexes.includes(e1[0]) && !b.hexes.includes(e2[0]))?.hexes[0] ?? "99,99";
        expect(validateMove(s, me, sup(empty))).toBe("wrong-enclosure");
        // 不写：自动挑
        expect(validateMove(s, me, sup())).toBeNull();
    });

    it("只能翻够大的里面最小的那一号；满足岩石、水要求的优先（12-18 13:15）", () => {
        const s = started(2, "rel-small");
        const me = s.turn!;
        const p = s.players[me];
        const bird = ANIMALS.find((a) => a.source === "Base" && a.size === 2 && !(a.rock ?? 0) && !(a.water ?? 0))!;
        p.buildings = p.buildings.filter((b) => !b.type.startsWith("enclosure"));
        const small = placeBuilding(s, me, "enclosure2", {}, true);
        const big = placeBuilding(s, me, "enclosure4", {}, true);
        const tiny = placeBuilding(s, me, "enclosure1", {}, true);
        for (const b of p.buildings) if (b.type.startsWith("enclosure")) b.occupied = true;
        const choices = flipChoices(p, bird).map((b) => b.hexes[0]);
        expect(choices).toEqual([small[0]]);
        expect(choices).not.toContain(big[0]);
        expect(choices).not.toContain(tiny[0]);
    });
});


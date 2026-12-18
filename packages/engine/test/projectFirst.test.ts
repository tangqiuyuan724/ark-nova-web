// 支持保护项目时点一样拿一样（12-18 14:31）：那一档的奖励、地图左边标记的奖励、打出放归野外项目的声望，玩家挑先后
import { describe, expect, it } from "vitest";
import { ANIMALS, applyMove, getLegalMoves, projectById, projectSupportItems, validateMove, type Move, type ProjectSupport } from "../src/ark/index.js";
import { addAnimal, give, putCard, showBaseProjects, started } from "./helpers.js";

function withBirds(seed: string) {
    const s = started(2, seed);
    const me = s.turn!;
    putCard(s, me, "association", 4, true);
    s.players[me].workers = { active: 4, lying: 0, onBoard: 0 };
    showBaseProjects(s, ["112", "111"]);
    for (const a of ANIMALS.filter((x) => x.source === "Base" && x.tags.includes("bird") && x.size <= 2).slice(0, 2)) addAnimal(s, me, a.id, a.size);
    return { s, me };
}

type Assoc = Extract<Move, { t: "association" }>;
const withFirst = (m: Assoc, first: string): Assoc => {
    const t = m.tasks[0] as { task: "project"; support: ProjectSupport };
    return { ...m, tasks: [{ task: "project", support: { ...t.support, first } }] };
};

describe("支持保护项目：点一样拿一样", () => {
    it("基础项目：先拿地图左边的奖励，剩下那一样马上拿", () => {
        const { s, me } = withBirds("pf-base");
        const m = getLegalMoves(s, me).find((x): x is Assoc => x.t === "association" && x.tasks[0].task === "project" && x.tasks[0].support.card === "112")!;
        expect(m).toBeDefined();
        const sup = (m.tasks[0] as { support: ProjectSupport }).support;
        expect(projectSupportItems(s.players[me], projectById(sup.card)!, sup)).toEqual(["bonus:0", "token"]);
        const r = applyMove(s, me, withFirst(m, "token"));
        const whys = r.events.filter((e) => e.type === "gain").map((e) => (e as { why: string }).why);
        const tokenAt = whys.indexOf("地图左边的奖励");
        const bonusAt = whys.indexOf(`保护项目 ${sup.card}`);
        expect(bonusAt).toBeGreaterThanOrEqual(0);
        if (tokenAt >= 0) expect(tokenAt).toBeLessThan(bonusAt);
        expect(r.state.pending.some((d) => d.kind === "projectEffects")).toBe(false);
    });

    it("新打出的放归野外项目：+声望也在那一排里；先拿一样，剩下两样排成决定，再点一样", () => {
        const { s, me } = withBirds("pf-rel");
        // 找一张能放走自己动物的放归野外项目：随便试几张
        let m: Assoc | undefined;
        for (const id of ["119"]) {
            const c = projectById(id);
            if (c?.type !== "Release") continue;
            give(s, me, id);
            m = getLegalMoves(s, me).find((x): x is Assoc => x.t === "association" && x.tasks[0].task === "project" && x.tasks[0].support.card === id);
            if (m) break;
        }
        if (m === undefined) throw new Error("放归野外项目支持不了");
        const sup = (m.tasks[0] as { support: ProjectSupport }).support;
        const items = projectSupportItems(s.players[me], projectById(sup.card)!, sup);
        expect(items).toContain("play");
        const rep = s.players[me].reputation;
        const r = applyMove(s, me, withFirst(m, "play"));
        expect(r.state.players[me].reputation).toBeGreaterThan(rep);
        const d = r.state.pending.find((x) => x.kind === "projectEffects")!;
        expect(d).toMatchObject({ seat: me, items: items.filter((i) => i !== "play") });
        expect(validateMove(r.state, me, { t: "decide", id: d.id, choice: { kind: "projectEffect", item: "token" } })).toBeNull();
    });

    it("first 不在那一排里、和 order 一起写都不行", () => {
        const { s, me } = withBirds("pf-bad");
        const m = getLegalMoves(s, me).find((x): x is Assoc => x.t === "association" && x.tasks[0].task === "project" && x.tasks[0].support.card === "112")!;
        expect(validateMove(s, me, withFirst(m, "play"))).not.toBeNull();
        const t = m.tasks[0] as { task: "project"; support: ProjectSupport };
        expect(validateMove(s, me, { ...m, tasks: [{ task: "project", support: { ...t.support, first: "token", order: ["token"] } }] })).not.toBeNull();
    });
});

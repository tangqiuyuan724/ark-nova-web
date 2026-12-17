// 执着：从没翻开的基础保护项目里挑 1 张拿进手牌（可以不拿）；一张都不剩没效果。拿了哪张别人看不到（12-17 20:29）
import { describe, expect, it } from "vitest";
import { eventsForViewer, getLegalMoves, HIDDEN, moveForViewer, toPlayerView } from "../../src/ark/index.js";
import { showBaseProjects, started } from "../helpers.js";
import { answer, otherOf, playAnimal, tryAnswer } from "./play.js";

describe("执着", () => {
    it("印度犀：自己看得到那一叠，挑「灵长类」拿进手牌；别人看不到挑的哪张", () => {
        const s = started();
        const seat = s.turn!;
        showBaseProjects(s, ["101", "102", "103"]);
        const r = playAnimal(s, "432");
        const pile = [...r.state.board.baseProjectPile].sort();
        expect(r.state.pending.find((x) => x.kind === "takeBaseProject")).toMatchObject({ seat, card: "432", keyword: "ASSERTION", options: pile });
        // 自己那份看得到能挑的；别人那份是背面，那一叠谁的视图里都是背面
        const other = otherOf(s, seat);
        expect(toPlayerView(r.state, seat).pending.find((x) => x.kind === "takeBaseProject")).toMatchObject({ options: pile });
        expect(toPlayerView(r.state, other).pending.find((x) => x.kind === "takeBaseProject")).toMatchObject({ options: pile.map(() => HIDDEN) });
        expect(toPlayerView(r.state, seat).board.baseProjectPile.every((c) => c === HIDDEN)).toBe(true);
        // 能挑那一叠里的每一张，或者不拿
        const legal = getLegalMoves(r.state, seat).filter((m) => m.t === "decide" && m.choice.kind === "takeBaseProject");
        expect(legal).toHaveLength(pile.length + 1);
        expect(tryAnswer(r.state, "takeBaseProject", { kind: "takeBaseProject", project: "101" })).toBe("not-available");
        const choice = { kind: "takeBaseProject" as const, project: "108" };
        const r2 = answer(r.state, "takeBaseProject", choice);
        expect(r2.state.players[seat].hand).toContain("108");
        expect(r2.state.board.baseProjectPile).not.toContain("108");
        expect(r2.events).toEqual([{ type: "tookBaseProject", seat, card: "108", privateTo: seat }]);
        expect(eventsForViewer(r2.events, other)).toEqual([{ type: "tookBaseProject", seat, card: HIDDEN, privateTo: seat }]);
        expect(moveForViewer({ t: "decide", id: "x", choice }, seat, other)).toMatchObject({ choice: { project: HIDDEN } });
        expect(moveForViewer({ t: "decide", id: "x", choice: { kind: "takeBaseProject", project: null } }, seat, other)).toMatchObject({ choice: { project: null } });
    });

    it("可以不拿；那一叠空了就不问", () => {
        const s = started();
        const r = playAnimal(s, "432");
        const pile = [...r.state.board.baseProjectPile];
        const r2 = answer(r.state, "takeBaseProject", { kind: "takeBaseProject", project: null });
        expect(r2.state.board.baseProjectPile).toEqual(pile);

        const s2 = started();
        s2.board.discard.push(...s2.board.baseProjectPile.splice(0)); // 搭场景：那一叠清空（挪进弃牌堆，牌数不变）
        const st = playAnimal(s2, "432").state;
        expect(st.pending.some((x) => x.kind === "takeBaseProject")).toBe(false);
    });
});

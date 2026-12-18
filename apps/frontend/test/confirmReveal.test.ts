// 狩猎、洞察力前也弹"翻开牌库不能撤销"的框（12-18 00:41 / 00:44）：翻牌库的看得出来
// 食腐（从弃牌堆抽）、抵抗（抽终局计分卡）也问（12-18 11:43 / 11:44）
import { ANIMALS, getLegalMoves, toPlayerView, type Move } from "@ark/engine";
import { describe, expect, it } from "vitest";

import { give, putCard, started } from "../../../packages/engine/test/helpers";
import { animalMove } from "../../../packages/engine/test/abilities/play";
import { deckReveals } from "../src/local/table/confirm";

describe("翻牌库要先问", () => {
    const FROM: Record<string, string> = { HUNTER: "deck", PERCEPTION_4: "deck", SCAVENGING: "discard", RESISTANCE: "finalScoring" };
    for (const kw of Object.keys(FROM)) {
        it(kw, () => {
            const a = ANIMALS.find((x) => (x.abilities ?? []).some((b) => b.keyword === kw))!;
            const s = started(2, `fe-reveal-${kw}`);
            // 打出条件先摆好：要的图标塞几只同图标的动物进动物园
            s.players[s.turn!].partnerZoos.push("africa", "asia", "americas", "australia");
            s.players[s.turn!].money = 99;
            for (const c of s.players[s.turn!].actionSlots) if (c.type === "animals") c.upgraded = true;
            // 食腐要弃牌堆里有牌
            s.board.discard.push(...s.board.deck.splice(0, 6));
            for (const req of a.requirements ?? []) {
                const donor = ANIMALS.find((x) => x.id !== a.id && x.tags.includes(req as never));
                if (donor) s.players[s.turn!].animals.push({ card: donor.id, housing: "standard", tokens: 0, shared: true });
            }
            let m: Move;
            try {
                m = animalMove(s, a.id);
            } catch (e) {
                throw new Error(`${a.id}: ${e}`);
            }
            const r = deckReveals(s, s.turn!, m);
            expect(r.looks).toBeGreaterThan(0);
            expect(r.from).toBe(FROM[kw]);
        });
    }
});

// 好莱坞山盖 H 格、推销团队打出时：从牌库翻到赞助商为止，也先问（12-18 13:00）
describe("翻到某种牌为止的也要先问", () => {
    it("好莱坞山：造在 H 格上", () => {
        const s = started(2, "fe-hollywood", { map: "m8" });
        const me = s.turn!;
        s.players[me].money = 50;
        s.players[me].buildings.push({ type: "enclosure1", hexes: ["1,3"], occupied: false });
        const m = getLegalMoves(s, me).find((x) => x.t === "build" && x.x === 0 && x.builds.length === 1 && x.builds[0].hexes.includes("1,4"))!;
        expect(m).toBeDefined();
        expect(deckReveals(s, me, m).until?.keyword).toBe("HOLLYWOOD");
    });

    it("推销团队：打出时", () => {
        const s = started(2, "fe-promo", { promo: true });
        const me = s.turn!;
        give(s, me, "282");
        s.players[me].money = 50;
        putCard(s, me, "sponsors", 4);
        expect(deckReveals(s, me, { t: "sponsors", x: 0, play: { card: "282", from: "hand" } }).until?.keyword).toBe("PROMOTION_TEAM");
    });

    // 联机时牌库是背面：世界动物园协会特别任务不能算成"翻开牌库 130 张"（12-18 13:23）
    it("世界动物园协会特别任务：标了以后翻到第一张那种动物为止（联机视图里也认得出）", () => {
        const s = started(2, "fe-waza");
        const me = s.turn!;
        s.pending.push({ id: "dw", seat: me, kind: "wazaSize" });
        const move = { t: "decide", id: "dw", choice: { kind: "wazaSize", size: "large" } } as const;
        expect(deckReveals(s, me, move).until).toEqual({ keyword: "WAZA", size: "large" });
        const r = deckReveals(toPlayerView(s, me), me, move);
        expect(r.until?.keyword).toBe("WAZA");
        expect(r.looks).toBe(0);
    });
});

// 让保护点第一次到 10 的那一步：先问（12-18 13:17）
describe("保护点到 10 也要先问", () => {
    it("找一步会到 10 的：reach10", () => {
        const s = started(2, "fe-c10");
        const me = s.turn!;
        s.players[me].conservation = 9;
        s.players[me].money = 60;
        putCard(s, me, "association", 4, true);
        const hit = getLegalMoves(s, me).find((m) => deckReveals(s, me, m).reach10);
        expect(hit).toBeDefined();
        s.board.conservation10 = true;
        expect(deckReveals(s, me, hit!).reach10).toBe(false);
    });
});

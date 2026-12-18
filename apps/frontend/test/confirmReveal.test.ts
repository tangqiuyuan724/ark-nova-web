// 狩猎、洞察力前也弹"翻开牌库不能撤销"的框（12-18 00:41 / 00:44）：翻牌库的看得出来
// 食腐（从弃牌堆抽）、抵抗（抽终局计分卡）也问（12-18 11:43 / 11:44）
import { ANIMALS, type Move } from "@ark/engine";
import { describe, expect, it } from "vitest";

import { started } from "../../../packages/engine/test/helpers";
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

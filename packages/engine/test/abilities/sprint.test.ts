// 疾跑 X：从牌库抽 X 张；只有自己看得到抽到什么；抽过牌的一步撤销不了
import { describe, expect, it } from "vitest";
import { eventsForViewer, HIDDEN, validateUndo } from "../../src/ark/index.js";
import { give, started } from "../helpers.js";
import { playAnimal } from "./play.js";

describe("疾跑", () => {
    it("猎豹（疾跑 3）：从牌库顶抽 3 张进手牌", () => {
        const s = started();
        const seat = s.turn!;
        give(s, seat, "401");
        const top = s.board.deck.slice(0, 3);
        const handBefore = s.players[seat].hand.length;
        const r = playAnimal(s, "401");
        const p = r.state.players[seat];
        // 401 从手上打出去了（-1），抽了 3 张
        expect(p.hand.length).toBe(handBefore - 1 + 3);
        expect(p.hand.slice(-3)).toEqual(top);
        const drew = r.events.find((e) => e.type === "drewCards");
        expect(drew).toMatchObject({ seat, cards: top, privateTo: seat });
        // 别人看到的是 3 张背面
        const other = r.state.turnOrder.find((x) => x !== seat)!;
        const seen = eventsForViewer(r.events, other).find((e) => e.type === "drewCards");
        expect(seen?.type === "drewCards" && seen.cards).toEqual([HIDDEN, HIDDEN, HIDDEN]);
        expect(validateUndo(r.state, seat, { seat, events: r.events })).not.toBeNull();
    });

    it("牌库不够：洗弃牌堆接着抽；都没了就抽到哪算哪", () => {
        const s = started();
        const seat = s.turn!;
        const other = s.turnOrder.find((x) => x !== seat)!;
        give(s, seat, "401");
        // 牌库只剩 1 张、弃牌堆 1 张，别的都塞到对手手里
        const b = s.board;
        const one = b.deck.splice(0, 1);
        const rest = [...b.deck.splice(0), ...b.discard.splice(0)];
        b.discard.push(rest.pop()!);
        s.players[other].hand.push(...rest);
        b.deck = one;
        const r = playAnimal(s, "401");
        const drew = r.events.find((e) => e.type === "drewCards");
        expect(drew?.type === "drewCards" && drew.cards.length).toBe(2);
        expect(r.events.some((e) => e.type === "deckReshuffled")).toBe(true);
    });
});

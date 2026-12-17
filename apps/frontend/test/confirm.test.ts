// 12-17 13:46：从牌库盲抽之前问一句；抽了的那一步撤不了
import { getLegalMoves, seatsToAct, toPlayerView, type GameState, type Move, type Seat } from "@ark/engine";
import { beforeEach, describe, expect, it } from "vitest";

import { leaveGame, newGame, send, setStorage, undo, undoBlocked, useLocalGame } from "../src/local/localGame";
import { blindDraws } from "../src/local/table/confirm";

const g = () => useLocalGame.getState();

/** 两个人都留完牌，轮到先手 */
function toActions() {
    newGame({ playerCount: 2, names: ["甲", "乙"], seed: "confirm-test" });
    while (g().state!.phase !== "actions") {
        const seat = seatsToAct(g().state!)[0];
        send(seat, getLegalMoves(g().state!, seat)[0]);
    }
}

/** 卡牌行动不精选、直接抽（I 面）的那条 */
function cardsDraw(state: GameState, seat: Seat): Move {
    return getLegalMoves(state, seat).find((m) => m.t === "cards" && m.snap === undefined)!;
}

beforeEach(() => {
    setStorage(null);
    leaveGame();
});

describe("盲抽", () => {
    it("卡牌行动从牌库抽：算得出抽几张；联机时只有自己的视图也算得出一样的数", () => {
        toActions();
        const s = g().state!;
        const seat = s.turn!;
        const move = cardsDraw(s, seat);
        const n = blindDraws(s, seat, move);
        expect(n).toBeGreaterThan(0);
        expect(blindDraws(toPlayerView(s, seat), seat, move)).toBe(n);
    });

    it("不从牌库抽的（结束回合以外的普通指令、走不了的）是 0", () => {
        toActions();
        const s = g().state!;
        const seat = s.turn!;
        expect(blindDraws(s, seat, { t: "endTurn" })).toBe(0);
        const build = getLegalMoves(s, seat).find((m) => m.t === "build");
        if (build) expect(blindDraws(s, seat, build)).toBe(0);
    });

    it("本地试玩：抽了牌的那一步撤不了，别的照旧能撤", () => {
        toActions();
        expect(undoBlocked(g())).toBeNull(); // 上一步是留牌
        const seat = g().state!.turn!;
        send(seat, cardsDraw(g().state!, seat));
        expect(undoBlocked(g())).toBe("这一步从牌库抽了牌，撤销不了");
        const before = g().steps.length;
        undo();
        expect(g().steps.length).toBe(before);
    });
});

describe("弃终局计分卡（12-17 22:13）", () => {
    it("本地试玩：弃了终局计分卡的那一步撤不了", () => {
        toActions();
        const seat = g().state!.turn!;
        const s = structuredClone(g().state!);
        s.pending = [{ id: "dz", seat, kind: "discardFinalScoring" }];
        useLocalGame.setState({ state: s });
        send(seat, { t: "decide", id: "dz", choice: { kind: "discardFinalScoring", card: s.players[seat].finalScoring[0] } });
        expect(undoBlocked(g())).toBe("弃了终局计分卡，撤销不了");
    });
});

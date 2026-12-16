// 规则书里的例子（M1 的验收：挑 10 条写成测试）。
// 这个文件放 M1-8 新写的三条；前面几课写过的 8 条留在原来的文件里，这里列出来方便查：
//
//  | 页 | 例子 | 测试在哪 |
//  |---|---|---|
//  | 7  | Perform an action：4 号位的建造，强度 4，用完放到 1 号位 | 本文件 |
//  | 9  | Taking cards using side II：强度 5，先拿狮子、抽 2、再拿狞猫、弃 1 | cards.test.ts |
//  | 10 | Building with a placement bonus：只有 7 元，先造的 2 格盖到 5 元，拿来付后造的 3 格 | 本文件 |
//  | 11 | Playing animals (enclosures)：宽吻凯门鳄住标准饲养区或爬行馆 | animals.test.ts |
//  | 13 | Playing animals using side II：强度 5 先 +1 声望，第 3 格进了范围 | animals.test.ts |
//  | 15 | Releasing an animal：放归野外 | association.test.ts |
//  | 16 | Association tasks with side II：强度 6 拿大学 + 声望，再捐 5 元 | association.test.ts |
//  | 17 | Playing a Sponsor card：狐獴窝要声望 3、挨着岩石 | sponsors.test.ts |
//  | 18 | Income：吸引力 7 拿 11 元 | tracks.test.ts |
//  | 19 | Determine Victory Points：蓝 −4、红 +9 | tracks.test.ts |
//  | 19 | Game end：红 64 吸引力、20 保护点，两个标记在同一段，触发结束 | 本文件 |
import { describe, expect, it } from "vitest";
import { applyMove, getLegalMoves, markersMet, targetNumber, validateMove, type BuildSpec, type GameState } from "../src/ark/index.js";
import { putCard, started } from "./helpers.js";

describe("规则书的例子", () => {
    it("第 7 页 Perform an action：4 号位的建造，强度 4；用完放到 1 号位，原来 1~3 号位的往右挪一格，5 号位不动", () => {
        const s = started(2, "rb-perform");
        const seat = s.turn!;
        putCard(s, seat, "build", 3);
        const before = s.players[seat].actionSlots.map((c) => c.type);
        const move = getLegalMoves(s, seat).find((m) => m.t === "build" && m.x === 0)!;
        const r = applyMove(s, seat, move);
        expect(r.events).toContainEqual({ type: "action", seat, card: "build", strength: 4, x: 0 });
        expect(r.state.players[seat].actionSlots.map((c) => c.type)).toEqual(["build", before[0], before[1], before[2], before[4]]);
    });

    it("第 10 页 Building with a placement bonus：5 号位建造 II，只有 7 元要造 2 格 + 3 格（共 10 元）；先造的 2 格盖到 5 元奖励，拿来付 3 格", () => {
        const s = started(2, "rb-bonus");
        const seat = s.turn!;
        putCard(s, seat, "build", 4, true);
        s.players[seat].money = 7;
        const two: BuildSpec = { building: "enclosure2", hexes: ["1,3", "2,3"] }; // 2,3 是 5 元奖励
        const three: BuildSpec = { building: "enclosure3", hexes: ["0,2", "1,1", "1,2"] };
        expect(validateMove(s, seat, { t: "build", x: 0, builds: [three, two] })).toBe("not-enough-money");
        const r = applyMove(s, seat, { t: "build", x: 0, builds: [two, three] });
        expect(r.state.players[seat].money).toBe(7 - 4 + 5 - 6);
    });

    it("第 19 页 Game end：红 64 吸引力、20 保护点，两个标记在同一段（目标数 64），回合结束时触发", () => {
        expect(targetNumber(20)).toBe(64);
        expect(markersMet(64, 20)).toBe(true);
        expect(markersMet(63, 20)).toBe(false);
        let s: GameState = started(2, "rb-end");
        const seat = s.turn!;
        Object.assign(s.players[seat], { appeal: 64, conservation: 20 });
        s = applyMove(s, seat, { t: "xToken", card: "cards" }).state;
        const r = applyMove(s, seat, { t: "endTurn" });
        expect(r.events).toContainEqual({ type: "gameEndTriggered", seat, during: "turn", lastTurns: [1 - seat] });
    });
});

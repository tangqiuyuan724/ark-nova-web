// 轮到的人里每一个都要真有事可做（12-18 14:13：CI 的联机随机对局卡在第 51 步）
// 原来：有待决定、但都要等别人先做的人（"再做一个行动"要等被偷的人选给钱还是给牌）也算轮到他，
// 服务器的电脑挑到他时没有能走的指令，就停下不走了
import { describe, expect, it } from "vitest";
import { applyMove, createGame, getLegalMoves, pickRandomMove, seatsToAct, toPlayerView, type PlayerCount } from "../src/ark/index.js";
import { seeded, started } from "./helpers.js";

describe("轮到谁（seatsToAct）", () => {
    it("只有要等别人的决定的人不算轮到他", () => {
        const s = started(4, "sta-wait");
        const thief = s.turn!;
        const victim = ((thief + 1) % 4) as 0 | 1 | 2 | 3;
        s.acted = true;
        s.pending = [
            { id: "d1", seat: thief, kind: "extraAction", cards: ["association"], xToken: false },
            { id: "d2", seat: victim, kind: "pilfer", thief },
        ] as typeof s.pending;
        expect(getLegalMoves(s, thief)).toEqual([]);
        expect(seatsToAct(s)).toEqual([victim]);
    });

    it("随机打（每个人只看自己的视图，像网页和服务器的电脑一样）：轮到的每个人都有能走的指令", () => {
        for (const [n, g] of [[4, 1], [4, 5], [3, 2]] as [PlayerCount, number][]) {
            const random = seeded(g);
            let s = createGame({ playerCount: n }, `sta-walk-${g}`);
            for (let i = 0; i < 3000 && s.phase !== "ended"; i++) {
                const seats = seatsToAct(s);
                expect(seats.length).toBeGreaterThan(0);
                for (const seat of seats) expect(getLegalMoves(toPlayerView(s, seat), seat).length, `第 ${i} 步座位 ${seat}`).toBeGreaterThan(0);
                const seat = seats[Math.floor(random() * seats.length)];
                s = applyMove(s, seat, pickRandomMove(getLegalMoves(toPlayerView(s, seat), seat), random)).state;
            }
            expect(s.phase).toBe("ended");
        }
    }, 300_000);
});

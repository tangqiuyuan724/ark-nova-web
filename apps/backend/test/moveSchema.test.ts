// 指令格式（zod）：引擎会给出的指令都要能过，乱写的过不了。
// 随机打几局，每一步把所有合法走法都过一遍格式；格式太严会把正常的指令挡在门外，测试就会失败。
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyMove, createGame, getLegalMoves, pickRandomMove, seatsToAct, type PlayerCount } from "@ark/engine";
import { MoveSchema } from "../src/rooms/moveSchema.js";

function seeded(seed: number) {
    let a = seed >>> 0;
    return () => {
        a = (a * 1664525 + 1013904223) >>> 0;
        return a / 4294967296;
    };
}

describe("指令格式", () => {
    // 平时只打一局 3 人局；ARK_LONG_TESTS=1（npm run test:long）时 2、3、4 人各一局
    const games = [[2, "fmt-a"], [3, "fmt-b"], [4, "fmt-c"]] as [PlayerCount, string][];
    for (const [n, seed] of process.env.ARK_LONG_TESTS === "1" ? games : games.slice(1, 2)) {
        it(`${n} 人局随机打完：每一步所有合法走法都能过格式`, () => {
            const random = seeded(n * 31);
            let s = createGame({ playerCount: n, promo: true }, seed);
            let checked = 0;
            const kinds = new Set<string>();
            while (s.phase !== "ended") {
                const seats = seatsToAct(s);
                for (const seat of seats) {
                    for (const m of getLegalMoves(s, seat)) {
                        const r = MoveSchema.safeParse(m);
                        expect(r.success, `${JSON.stringify(m)}：${r.success ? "" : r.error.message}`).toBe(true);
                        kinds.add(m.t === "decide" ? `decide:${m.choice.kind}` : m.t);
                        checked++;
                    }
                }
                const seat = seats[Math.floor(random() * seats.length)];
                s = applyMove(s, seat, pickRandomMove(getLegalMoves(s, seat), random)).state;
            }
            expect(checked).toBeGreaterThan(500);
            expect(kinds.size).toBeGreaterThan(8);
        }, 120_000);
    }

    // 随机打几局碰不到的决定（世界动物园协会特别任务、考古学家……）也要有：对着引擎 types.ts 的 DecisionChoice 一种种查（12-18 13:23）
    it("引擎 DecisionChoice 的每一种 kind 格式里都有", () => {
        const types = readFileSync(new URL("../../../packages/engine/src/ark/types.ts", import.meta.url), "utf8");
        const start = types.indexOf("export type DecisionChoice");
        const body = types.slice(start, types.indexOf(";\n\n", start));
        const kinds = [...body.matchAll(/kind: "(\w+)"/g)].map((m) => m[1]);
        expect(kinds.length).toBeGreaterThan(30);
        const schema = readFileSync(new URL("../src/rooms/moveSchema.ts", import.meta.url), "utf8");
        const missing = kinds.filter((k) => !schema.includes(`kind: z.literal("${k}")`));
        expect(missing).toEqual([]);
    });

    it("乱写的指令过不了：没有这种指令、少字段、多字段、数字超范围、字符串太长", () => {
        const bad: unknown[] = [
            { t: "fly" },
            { t: "build", x: 0 },
            { t: "build", x: 0, builds: [{ building: "castle", hexes: ["0,0"] }] },
            { t: "build", x: 9, builds: [{ building: "kiosk", hexes: ["0,0"] }] },
            { t: "endTurn", extra: 1 },
            { t: "decide", id: "x".repeat(100), choice: { kind: "manualDone" } },
            { t: "decide", id: "d1", choice: { kind: "teleport" } },
            { t: "manual", op: { op: "money", delta: 100000 } },
            { t: "keepCards", keep: "all" },
        ];
        for (const m of bad) expect(MoveSchema.safeParse(m).success, JSON.stringify(m)).toBe(false);
    });
});

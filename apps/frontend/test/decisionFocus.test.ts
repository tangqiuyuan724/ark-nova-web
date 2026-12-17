// 12-17 21:49：好几个待决定时挑先做哪个；免费饲养区开始放时挑一个放得下的方向
import { applyMove, createGame, getLegalMoves, isKeepDecision, pickRandomMove, seatsToAct, type Decision, type GameState } from "@ark/engine";
import { beforeEach, describe, expect, it } from "vitest";

import { decisionBlocked, decisionShort, focusedDecision, myDecisions, setFocus, useFocus } from "../src/local/table/decisionFocus";
import { clearPlace, startFree, usePlace, workingRots } from "../src/local/table/placeMode";

function started(seed: string): GameState {
    let s = createGame({ playerCount: 2 }, seed);
    while (s.phase === "setup") {
        const d = s.pending.filter(isKeepDecision)[0];
        s = applyMove(s, d.seat, { t: "keepCards", keep: d.options.slice(0, 4) }).state;
    }
    return s;
}

function rng(seed: number) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** 随机走，每一步交给 check */
function walk(seed: number, steps: number, check: (s: GameState) => void) {
    let s = started(`focus-${seed}`);
    const random = rng(seed);
    for (let i = 0; i < steps && s.phase !== "ended"; i++) {
        check(s);
        const seat = seatsToAct(s)[0];
        s = applyMove(s, seat, pickRandomMove(getLegalMoves(s, seat), random)).state;
    }
}

beforeEach(() => {
    setFocus(null);
    clearPlace();
});

describe("先做哪个", () => {
    it("没点过：排在最前面、现在能做的；点过的还在就是它；做完了（不在了）回到最前面的", () => {
        const s = started("focus-a");
        const seat = s.turn!;
        const ds: Decision[] = [
            { id: "d1", seat, kind: "playAnimal", remaining: 1 } as Decision,
            { id: "d2", seat, kind: "freeEnclosure", size: 2 },
            { id: "d3", seat, kind: "conservationTile", space: 5 } as Decision,
        ];
        s.pending = ds;
        expect(myDecisions(s, seat).map((d) => d.id)).toEqual(["d1", "d2", "d3"]);
        expect(focusedDecision(s, seat, null)?.id).toBe("d1");
        expect(focusedDecision(s, seat, "d3")?.id).toBe("d3");
        expect(focusedDecision(s, seat, "gone")?.id).toBe("d1");
        expect(myDecisions(s, ((seat + 1) % 2) as 0 | 1)).toEqual([]);
    });

    it("再打一只动物要等动物能力做完：那时不能挑它，没点过就先做动物能力", () => {
        const s = started("focus-b");
        const seat = s.turn!;
        const play = { id: "d1", seat, kind: "playAnimal", remaining: 1 } as Decision;
        const sell = { id: "d2", seat, kind: "sellCards", card: "429", keyword: "SUN_BATHING", value: 2, max: 2 } as unknown as Decision;
        s.pending = [play, sell];
        expect(decisionBlocked(s, play)).toBe(true);
        expect(decisionBlocked(s, sell)).toBe(false);
        expect(focusedDecision(s, seat, null)?.id).toBe("d2");
        expect(focusedDecision(s, seat, "d1")?.id).toBe("d2");
    });

    it("按钮上的字都很短，动物能力写能力名和数字", () => {
        const s = started("focus-c");
        const seat = s.turn!;
        expect(decisionShort({ id: "a", seat, kind: "freeEnclosure", size: 2 })).toBe("2 格饲养区");
        expect(decisionShort({ id: "b", seat, kind: "drawCards", remaining: 3, range: 2, thenDiscard: 0 } as Decision)).toBe("抽 3 张");
        expect(decisionShort({ id: "c", seat, kind: "placeBuilding", card: "518", keyword: "POSTURING", value: 1, buildings: ["kiosk"], remaining: 1 } as Decision)).toBe("姿态 1");
        // 随机走一些局面：每种出现过的决定都有字、不长
        walk(7, 1500, (st) => {
            for (const d of st.pending) {
                const t = decisionShort(d);
                expect(t.length).toBeGreaterThan(0);
                expect(t.length).toBeLessThanOrEqual(12);
            }
        });
    });

    it("useFocus 记的是点过的那个", () => {
        setFocus("d9");
        expect(useFocus.getState().id).toBe("d9");
    });
});

describe("免费饲养区：开始放的时候挑一个放得下的方向（12-17 21:49：以前固定第 0 个，那个方向哪都放不下时放不了）", () => {
    it("随机局面里每次排出免费饲养区：开始放时的方向地图上有地方放（有地方放的话）", () => {
        let seen = 0;
        for (const seed of [1, 2, 3, 4, 5, 6]) {
            walk(seed, 1200, (st) => {
                const d = st.pending.find((x) => x.kind === "freeEnclosure");
                if (d?.kind !== "freeEnclosure") return;
                startFree(d.seat, d.id, d.size, st);
                const m = usePlace.getState().mode!;
                const rots = workingRots(st, m);
                if (rots.length > 0) {
                    expect(rots).toContain(m.rot);
                    seen++;
                }
            });
        }
        expect(seen).toBeGreaterThan(0);
    });
});

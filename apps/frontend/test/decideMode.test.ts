// M2-5：剩下的决定在桌面上点——拼出来的指令和引擎列的合法回答一致；每种决定都进对的模式。
import {
    ACTION_TYPES,
    applyMove,
    createGame,
    getLegalMoves,
    pickRandomMove,
    seatsToAct,
    validateMove,
    waitingForFinalDiscards,
    type Decision,
    type GameState,
    type Move,
    type PlayerCount,
} from "@ark/engine";
import { describe, expect, it } from "vitest";

import { modeForDecision, TABLE_DECISIONS, type ActMode } from "../src/local/table/actMode";
import { cardMoveFor, finalDiscardMove, keepMove, manual, manualDone, moveInMove, moveInPick, sponsorForMoneyChoices, workerMove, type DecideAct } from "../src/local/table/decideMode";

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

/** 随机打几局，碰到的每个决定交给 check */
function eachDecision(games: number, check: (s: GameState, d: Decision) => void) {
    const seen = new Set<string>();
    for (let g = 0; g < games; g++) {
        const players = (2 + (g % 3)) as PlayerCount;
        let s = createGame({ playerCount: players }, `decide-${g}`);
        const random = rng(100 + g);
        for (let i = 0; i < 4000 && s.phase !== "ended"; i++) {
            for (const d of s.pending) {
                check(s, d);
                seen.add(d.kind);
            }
            const seat = seatsToAct(s)[0];
            s = applyMove(s, seat, pickRandomMove(getLegalMoves(s, seat), random)).state;
        }
    }
    return seen;
}

const legalChoices = (s: GameState, d: Decision) =>
    getLegalMoves(s, d.seat).filter((m): m is Extract<Move, { t: "decide" }> => m.t === "decide" && m.id === d.id).map((m) => JSON.stringify(m.choice));
const ok = (s: GameState, d: Decision, m: Move | null) => m !== null && validateMove(s, d.seat, m) === null;

describe("每种决定都能在桌面上回答", () => {
    it("随机打几局：碰到的决定都进了对的模式；拼出来的回答和引擎列的一致", () => {
        const seen = eachDecision(6, (s, d) => {
            const m = modeForDecision(s, d.seat, d.id);
            if (!(TABLE_DECISIONS as readonly string[]).includes(d.kind)) return; // 板上点的（拿大学、选板块……）M2-4 测过
            expect(m).not.toBeNull();
            if (d.kind === "manual") {
                expect(m!.kind).toBe("toolkit");
                // 大家在弃终局计分卡（第一次有人到保护点 10）时，谁都只能先弃牌（M1-7 的规矩），"结算完了"要等一下
                expect(ok(s, d, manualDone(d.id))).toBe(!waitingForFinalDiscards(s));
                return;
            }
            if (m!.kind !== "decide") return; // 动物、抽牌、赞助商、弃牌：M2-3 测过
            const dm = m as DecideAct;
            const legal = new Set(legalChoices(s, d));
            const mine = new Set<string>();
            const add = (mv: Move | null) => {
                if (ok(s, d, mv) && mv!.t === "decide") mine.add(JSON.stringify(mv!.choice));
            };
            switch (dm.dkind) {
                case "upgradeAction":
                case "placeMultiplier":
                    ACTION_TYPES.forEach((c) => add(cardMoveFor(dm, c)));
                    expect(mine).toEqual(legal);
                    break;
                case "conservation2":
                    ACTION_TYPES.forEach((c) => add(cardMoveFor(dm, c)));
                    add(workerMove(dm));
                    expect(mine).toEqual(legal);
                    break;
                case "discardFinalScoring":
                    s.players[d.seat].finalScoring.forEach((c) => add(finalDiscardMove(dm, c)));
                    expect(mine).toEqual(legal);
                    break;
                case "sponsorForMoney": {
                    const cards = new Set(sponsorForMoneyChoices(s, dm).map((c) => c.card));
                    const legalCards = new Set(
                        getLegalMoves(s, d.seat).flatMap((mv) =>
                            mv.t === "decide" && mv.id === d.id && mv.choice.kind === "sponsorForMoney" && mv.choice.play ? [mv.choice.play.card] : [],
                        ),
                    );
                    expect(cards).toEqual(legalCards);
                    break;
                }
                case "keepCards":
                    if (d.kind === "keepCards") expect(ok(s, d, keepMove({ ...dm, picked: d.options.slice(0, d.keep) }))).toBe(true);
                    break;
                case "finalScore":
                    break; // 填分的范围引擎查（M1-8 测过）
                case "moveIn": {
                    // 引擎列的每一种搬法，都能在动物那一列一只只点出来（M4-3-1）
                    for (const c of legal) {
                        const cards = (JSON.parse(c) as { cards: string[] }).cards;
                        let picked: string[] = [];
                        for (const card of cards) {
                            expect(moveInPick(s, { ...dm, picked }, card)).toBe("can");
                            picked = [...picked, card];
                        }
                        add(moveInMove({ ...dm, picked }, picked));
                    }
                    add(moveInMove(dm, []));
                    expect(mine).toEqual(legal);
                    break;
                }
            }
        });
        // 至少碰到这几种（随机局面里常见的）
        for (const k of ["keepCards", "manual", "upgradeAction", "conservation2", "discardFinalScoring", "finalScore"]) expect(seen.has(k as Decision["kind"])).toBe(true);
    }, 60_000); // 随机打 6 局整局，慢的电脑上要十来秒
});

describe("工具箱", () => {
    it("点行动卡：只有'升级行动卡…'按下时才有用", () => {
        const tool: ActMode = { kind: "toolkit", seat: 0, decision: null, sub: null };
        expect(cardMoveFor(tool, "build")).toBeNull();
        expect(cardMoveFor({ ...tool, sub: "upgrade" }, "build")).toEqual(manual({ op: "upgrade", card: "build" }));
    });

    it("自己回合里随时能用（不用有手动结算的决定）；别人回合不行", () => {
        let s = createGame({ playerCount: 2 }, "tool");
        const random = rng(7);
        while (s.phase !== "actions" || s.pending.length > 0) {
            const seat = seatsToAct(s)[0];
            s = applyMove(s, seat, pickRandomMove(getLegalMoves(s, seat), random)).state;
        }
        const me = s.turn!;
        const other = s.turnOrder.find((x) => x !== me)!;
        expect(validateMove(s, me, manual({ op: "money", delta: 1 }))).toBeNull();
        expect(validateMove(s, other, manual({ op: "money", delta: 1 }))).not.toBeNull();
    });
});

// M4-2、M4-3：动物能力的决定在桌面上点——能点的和引擎列的合法回答一模一样；每种都进"ability"模式。
// 桌面上能点的照 picks.ts、keepDock.tsx、ActPanel 的写法拼：都只用 abilityMode.ts 里的函数。
import {
    applyMove,
    createGame,
    getLegalMoves,
    isAbilityDecision,
    pickRandomMove,
    seatsToAct,
    validateMove,
    type AbilityDecision,
    type DecisionChoice,
    type GameState,
    type Move,
    type PlayerCount,
} from "@ark/engine";
import { describe, expect, it } from "vitest";

import { abilityMove, canKeep, pickedMove, skipMove, type AbilityAct } from "../src/local/table/abilityMode";
import { legalSpots, moveFor, shapesOf, type PlaceMode } from "../src/local/table/placeMode";
import { modeForDecision } from "../src/local/table/actMode";
import { cardMoveFor } from "../src/local/table/decideMode";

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

const legal = (s: GameState, d: AbilityDecision) =>
    new Set(getLegalMoves(s, d.seat).flatMap((m) => (m.t === "decide" && m.id === d.id ? [JSON.stringify(m.choice)] : [])));

/** 桌面上能点出来的每一种回答（选牌的：引擎列的每一种选法都要能点出来、交得上去） */
function onTable(s: GameState, d: AbilityDecision, m: AbilityAct): Set<string> {
    const out = new Set<string>();
    const add = (mv: Move | null) => {
        if (mv && mv.t === "decide" && validateMove(s, d.seat, mv) === null) out.add(JSON.stringify(mv.choice));
    };
    const skip = skipMove(s, m, d);
    add(skip);
    switch (d.kind) {
        case "chooseCards":
        case "sellCards":
        case "tuckCards":
            // 选牌：引擎列的每一种选法，按同样的牌点选上（留牌只能点能留的）再交
            for (const c of legal(s, d)) {
                const cards = (JSON.parse(c) as { cards: string[] }).cards;
                if (d.kind === "chooseCards") expect(cards.every((x) => canKeep(d, x))).toBe(true);
                add(pickedMove({ ...m, picked: cards }, d));
            }
            break;
        case "digging":
            s.board.display.forEach((c, slot) => c && add(abilityMove(m, { kind: "digging", slot })));
            s.players[d.seat].hand.forEach((discard) => add(abilityMove(m, { kind: "digging", discard })));
            break;
        case "snapCard":
            s.board.display.forEach((c, slot) => c && add(abilityMove(m, { kind: "snapCard", slot })));
            if (d.canRefill) add(abilityMove(m, { kind: "snapCard", refill: true }));
            break;
        case "placeBuilding":
            // 放建筑的小窗：每种能放的建筑、每个方向，地图上亮出来能放的位置（placeMode）
            for (const type of d.buildings)
                for (let rot = 0; rot < shapesOf(type).length; rot++) {
                    const mode: PlaceMode = { kind: "ability", seat: d.seat, decision: d.id, types: d.buildings, type, rot };
                    legalSpots(s, mode).forEach((hexes) => add(moveFor(mode, hexes)));
                }
            break;
        case "moveActionCard":
            // 机灵、推动（M4-4）：点行动卡挪到 1 号位；推动的面板上还有挪到 5 号位
            for (const card of d.cards) add(cardMoveFor(m, card));
            if (d.cards.length === 1) d.to.forEach((to) => add(abilityMove(m, { kind: "moveActionCard", card: d.cards[0], to })));
            break;
        case "pickPlayer":
            // 偷窃、催眠并列（M4-5）：面板上每人一个按钮
            d.options.forEach((seat) => add(abilityMove(m, { kind: "pickPlayer", seat })));
            break;
        case "hypnosis":
            // 催眠（M4-5）：不做了走 skipMove；做的话发的是带 hypnosis 的行动指令，不是 decide，不在这里比
            break;
        case "takeBaseProject":
            // 小窗里摆的是决定里照抄的那几张（BaseProjectWindow）
            d.options.forEach((project) => add(abilityMove(m, { kind: "takeBaseProject", project })));
            break;
    }
    return out;
}

describe("动物能力的决定都能在桌面上回答", () => {
    it("随机打几局：碰到的都进 ability 模式；桌面上能点的回答和引擎列的一样", () => {
        const seen = new Set<string>();
        for (let g = 0; g < 8; g++) {
            const players = (2 + (g % 3)) as PlayerCount;
            let s = createGame({ playerCount: players }, `ability-${g}`);
            const random = rng(300 + g);
            for (let i = 0; i < 4000 && s.phase !== "ended"; i++) {
                for (const d of s.pending) {
                    if (!isAbilityDecision(d)) continue;
                    const m = modeForDecision(s, d.seat, d.id);
                    expect(m).toMatchObject({ kind: "ability", decision: d.id, dkind: d.kind, picked: [] });
                    expect(onTable(s, d, m as AbilityAct)).toEqual(legal(s, d));
                    seen.add(d.kind);
                }
                const seat = seatsToAct(s)[0];
                s = applyMove(s, seat, pickRandomMove(getLegalMoves(s, seat), random)).state;
            }
        }
        for (const k of ["chooseCards", "sellCards", "tuckCards", "digging", "snapCard", "placeBuilding", "moveActionCard"]) expect(seen.has(k)).toBe(true);
    }, 90_000);

    it("放弃的按钮：卖、压、挖、执着能不做；留牌、捕捉（展示区有牌时）不行", () => {
        const s = createGame({ playerCount: 2 }, "skip");
        const base = { id: "x", seat: 0, card: "404", keyword: "K" };
        const m: AbilityAct = { kind: "ability", seat: 0, decision: "x", dkind: "sellCards", picked: [] };
        const with_ = (d: AbilityDecision) => ({ ...s, phase: "actions" as const, turn: 0, pending: [d] });
        const cases: [AbilityDecision, DecisionChoice | null][] = [
            [{ ...base, kind: "sellCards", max: 2 }, { kind: "sellCards", cards: [] }],
            [{ ...base, kind: "tuckCards", max: 2 }, { kind: "tuckCards", cards: [] }],
            [{ ...base, kind: "digging", remaining: 2 }, { kind: "digging" }],
            [{ ...base, kind: "takeBaseProject", options: ["108"] }, { kind: "takeBaseProject", project: null }],
            [{ ...base, kind: "placeBuilding", buildings: ["kiosk", "pavilion"], remaining: 1 }, { kind: "placeBuilding" }],
            [{ ...base, kind: "chooseCards", options: ["401", "402"], keep: 1 }, null],
        ];
        for (const [d, choice] of cases) {
            const st = with_(d) as GameState;
            st.board = { ...st.board, displayRevealed: true };
            st.players = st.players.map((p) => ({ ...p, animals: [{ card: "404", housing: "standard", tokens: 0 }] }));
            expect(skipMove(st, { ...m, dkind: d.kind }, d)).toEqual(choice === null ? null : { t: "decide", id: "x", choice });
        }
    });
});

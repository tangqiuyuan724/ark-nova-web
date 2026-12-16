// 能走哪些指令，和随机电脑（只给测试、陪练用）。
//  - 开局选牌：从 8 张里留 4 张，70 种
//  - 有待决定：只能回答待决定
//  - 还没做主行动：X 标记行动、建造（只列"不花 X 标记、造 1 个建筑"的走法；造好几个、花 X 标记的走法
//    validateMove 认，但不一个个列出来，组合太多。随机电脑够用，M6 的电脑再细挑）、
//    卡牌（不花 X 标记：普通抽牌一种，能精选时每个有牌的格子一种）
//  - 卡牌 II 继续抽：从牌库抽 1 张、把剩下的都从牌库抽、拿声望范围内展示区的某一格
//  - 弃牌：手牌里挑几张的所有组合
//  - 动物：不花 X 标记时能打的每一只、每一个能住的饲养区（II 面强度 5 时都带上 +1 声望）；第二只的决定同样列，外加"不打了"
//  - 主行动做完：结束回合
import { BUILD_COST_PER_HEX, BUILDING_TYPES, BUILDINGS } from "./buildings.js";
import { animalPlayOptions, animalsCount } from "./animals.js";
import { cardsTable } from "./cardsAction.js";
import { clone } from "./clone.js";
import { gainReputation } from "./resources.js";
import { ANIMALS_II_REPUTATION_MIN } from "./constants.js";
import { takeableSlots } from "./decide.js";
import { placements } from "./hex.js";
import { ACTION_TYPES, MAX_X_TOKENS } from "./constants.js";
import { isUpgraded, strengthOf } from "./turn.js";
import { isKeepDecision, type BuildSpec, type GameState, type Move, type Seat } from "./types.js";
import { buildableHexes, validatePlacement } from "./zoo.js";

/** 从 items 里挑 k 个的所有组合（保持原来的顺序） */
export function combinations<T>(items: readonly T[], k: number): T[][] {
    if (k === 0) return [[]];
    if (items.length < k) return [];
    const [first, ...rest] = items;
    return [...combinations(rest, k - 1).map((c) => [first, ...c]), ...combinations(rest, k)];
}

export function getLegalMoves(state: GameState, seat: Seat): Move[] {
    if (state.phase === "setup") {
        const d = state.pending.filter(isKeepDecision).find((x) => x.seat === seat);
        if (d === undefined) return [];
        return combinations(d.options, d.keep).map((keep) => ({ t: "keepCards", keep }));
    }
    if (state.phase !== "actions" || state.turn !== seat) return [];

    const mine = state.pending.filter((d) => d.seat === seat);
    if (mine.length > 0) {
        return mine.flatMap((d): Move[] => {
            switch (d.kind) {
                case "keepCards":
                    return [];
                case "takeFromDisplay": {
                    const slots = takeableSlots(state, d.range);
                    if (slots.length === 0) return [{ t: "decide", id: d.id, choice: { kind: "takeFromDisplay", slot: null } }];
                    return slots.map((slot) => ({ t: "decide", id: d.id, choice: { kind: "takeFromDisplay", slot } }));
                }
                case "drawCards": {
                    const batches = [{ deck: 1, slots: [] as number[] }, ...takeableSlots(state, d.range).map((s) => ({ deck: 0, slots: [s] }))];
                    if (d.remaining > 1) batches.push({ deck: d.remaining, slots: [] });
                    return batches.map((b) => ({ t: "decide", id: d.id, choice: { kind: "drawCards", ...b } }));
                }
                case "discardCards":
                    return combinations(state.players[seat].hand, d.count).map((cards) => ({ t: "decide", id: d.id, choice: { kind: "discardCards", cards } }));
                case "playAnimal":
                    return [null, ...animalPlayOptions(state, seat, isUpgraded(state, seat, "animals"))].map((play) => ({
                        t: "decide",
                        id: d.id,
                        choice: { kind: "playAnimal", play },
                    }));
            }
        });
    }

    if (state.acted) return [{ t: "endTurn" }];

    const moves: Move[] = [];
    if (state.players[seat].xTokens < MAX_X_TOKENS) {
        for (const card of ACTION_TYPES) moves.push({ t: "xToken", card });
    }
    for (const b of singleBuildOptions(state, seat)) moves.push({ t: "build", x: 0, builds: [b] });
    moves.push(...animalMoves(state, seat));
    moves.push({ t: "cards", x: 0 });
    if (cardsTable(isUpgraded(state, seat, "cards"), strengthOf(state, seat, "cards", 0)).snap) {
        state.board.display.forEach((c, snap) => {
            if (c !== null) moves.push({ t: "cards", x: 0, snap });
        });
    }
    return moves;
}

/** 不花 X 标记时，能造的每一个建筑、每一种放法 */
export function singleBuildOptions(state: GameState, seat: Seat): BuildSpec[] {
    const p = state.players[seat];
    const strength = strengthOf(state, seat, "build", 0);
    const upgraded = isUpgraded(state, seat, "build");
    const out: BuildSpec[] = [];
    const seen = new Set<string>();
    for (const building of BUILDING_TYPES) {
        const info = BUILDINGS[building];
        if (info.size > strength || info.size * BUILD_COST_PER_HEX > p.money) continue;
        for (const at of buildableHexes(p)) {
            for (const hexes of placements(info.shape, info.allowMirror, at)) {
                const key = `${building}:${[...hexes].sort().join(" ")}`;
                if (seen.has(key)) continue;
                seen.add(key);
                if (validatePlacement(p, building, hexes, upgraded) === null) out.push({ building, hexes });
            }
        }
    }
    return out;
}

/** 现在有谁能走（开局选牌时是所有还没选的人） */
export function seatsToAct(state: GameState): Seat[] {
    if (state.phase === "setup") return state.pending.filter((d) => d.kind === "keepCards").map((d) => d.seat);
    if (state.phase === "actions" && state.turn !== null) return [state.turn];
    return [];
}

/**
 * 随机电脑：先随便挑一种走法（建造、打动物、抽牌、回答某种决定……），再在这种里随便挑一个。
 * 不分种类直接挑的话，建造的放法有几百种，别的行动几乎轮不到。random 不传就用 Math.random；测试里传带种子的
 */
export function pickRandomMove(moves: readonly Move[], random: () => number = Math.random): Move {
    if (moves.length === 0) throw new Error("没有能走的指令");
    const kindOf = (m: Move) => (m.t === "decide" ? `decide:${m.choice.kind}` : m.t);
    const kinds = [...new Set(moves.map(kindOf))];
    const kind = kinds[Math.floor(random() * kinds.length)];
    const ofKind = moves.filter((m) => kindOf(m) === kind);
    return ofKind[Math.floor(random() * ofKind.length)];
}

/** 不花 X 标记的动物行动 */
function animalMoves(state: GameState, seat: Seat): Move[] {
    const upgraded = isUpgraded(state, seat, "animals");
    const strength = strengthOf(state, seat, "animals", 0);
    if (animalsCount(upgraded, strength) === 0) return [];
    const reputation = upgraded && strength >= ANIMALS_II_REPUTATION_MIN;
    let view = state;
    if (reputation) {
        view = clone(state);
        gainReputation(view, seat, 1, "", []);
    }
    return animalPlayOptions(view, seat, upgraded).map((play) => ({ t: "animals", x: 0, play, ...(reputation ? { reputation: true } : {}) }));
}

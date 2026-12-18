// 休息轨和休息（规则书第 7 页 The Break Track、第 18 页 Break）。
//  - 推休息标记：走到终点就叫休息，叫的人拿 1 个 X 标记；多出来的格数不算
//  - 叫休息的那个回合结束后休息。休息有要选的东西，局面进到"休息"阶段，大家同时选，都选完才轮到下一个人：
//      ① 手牌弃到上限（3 张，有那所大学 5 张）—— 大家同时弃
//      ② 拿掉行动卡上的倍数标记（毒液、缠绕以后有了再加）
//      ③ 工人收回，协会板补齐
//      ④ 展示区第 1、2 格弃掉，其余往前挪，补满
//      ⑤ 收入：吸引力对着的钱、贩售亭、地图左边拿走标记的紫色格子再拿一次、带收入的赞助商（手动结算）。
//         "从展示区任意拿 1 张"从叫休息的人起顺时针一个个来，每拿完一个补展示区（官方 FAQ）
//      ⑥ 休息标记回到起点
import { clone } from "./clone.js";
import { checkEndAtBreak, lastTurnsDone, startFinalScoring } from "./endGame.js";
import { resetAssociation } from "./association.js";
import { takeMapBonus } from "./bonuses.js";
import { BUILDINGS } from "./buildings.js";
import { BREAK_CALLER_X_TOKENS, BREAK_DISPLAY_DISCARD, BREAK_TRACK_LENGTH, DISPLAY_SIZE, HAND_LIMIT, HAND_LIMIT_UNIVERSITY } from "./constants.js";
import { zooMap } from "./content/maps/index.js";
import { refillDisplay, reputationRange } from "./display.js";
import { runSponsorIncome, sponsorIncomeCards } from "./effects/sponsors/index.js";
import { neighbors } from "./hex.js";
import { queueManual } from "./manual.js";
import { gainMoney, gainXTokens } from "./resources.js";
import { appealIncome } from "./tracks.js";
import { mapIncome } from "./mapAbilities.js";
import type { CardId, GameEvent, GameState, PlayerState, Seat } from "./types.js";

/** 推休息标记 steps 格。已经在终点（这一轮已经有人叫了休息）就不动 */
export function advanceBreak(state: GameState, seat: Seat, steps: number, events: GameEvent[]) {
    const b = state.board;
    if (steps <= 0 || b.breakRemaining === 0) return;
    const moved = Math.min(steps, b.breakRemaining);
    b.breakRemaining -= moved;
    events.push({ type: "breakAdvanced", seat, steps: moved, remaining: b.breakRemaining });
    if (b.breakRemaining === 0) {
        b.breakCalledBy = seat;
        events.push({ type: "breakCalled", seat });
        gainXTokens(state, seat, BREAK_CALLER_X_TOKENS, "叫休息", events);
    }
}

export const handLimit = (p: PlayerState) => (p.universities.includes("handLimit") ? HAND_LIMIT_UNIVERSITY : HAND_LIMIT) + (p.handBonus ?? 0); // 精选和手牌 +1 板块（M7-4）

/** 从叫休息的人起顺时针的座位顺序 */
function fromCaller(state: GameState): Seat[] {
    const order = state.turnOrder;
    const start = order.indexOf(state.board.breakCalledBy!);
    return order.map((_, i) => order[(start + i) % order.length]);
}

/** 开始休息（叫休息的那个回合结束、补完展示区以后）。nextTurn：休息完轮到谁 */
export function startBreak(state: GameState, nextTurn: Seat, events: GameEvent[]) {
    const b = state.board;
    state.phase = "break";
    state.turn = null;
    state.acted = false;
    b.breakNextTurn = nextTurn;
    b.breakStage = "discard";
    events.push({ type: "phase", phase: "break", turn: null }, { type: "breakStage", stage: "discard" });
    // ① 手牌超过上限的，大家同时弃
    for (const seat of fromCaller(state)) {
        const p = state.players[seat];
        const over = p.hand.length - handLimit(p);
        if (over > 0) state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "discardCards", count: over });
    }
    continueBreak(state, events);
}

/** 休息里每回答完一个决定都调一下：这一步的都选完了就往下走 */
export function continueBreak(state: GameState, events: GameEvent[]) {
    const b = state.board;
    if (state.phase !== "break") return;
    if (b.breakStage === "discard") {
        if (state.pending.some((d) => d.kind === "discardCards")) return;
        b.breakStage = "income";
        events.push({ type: "breakStage", stage: "income" });
        runIncomeStage(state, events);
    }
    if (b.breakStage === "income") {
        if (state.pending.length > 0) return;
        // "从展示区任意拿 1 张"一个个来：补满展示区，轮到下一个
        if (b.breakDisplayQueue.length > 0) {
            refillDisplay(state, events);
            const seat = b.breakDisplayQueue.shift()!;
            state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "takeFromDisplay", range: DISPLAY_SIZE });
            return;
        }
        // 科学实验室（201）的收入：从牌库或声望范围拿 1 张，也一个个来（M5-1）
        if (b.breakDrawQueue.length > 0) {
            refillDisplay(state, events);
            const seat = b.breakDrawQueue.shift()!;
            state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "drawCards", remaining: 1, range: reputationRange(state, seat), thenDiscard: 0 });
            return;
        }
        finishBreak(state, events);
    }
}

/** ②~⑤：没有要选的直接做；要选的排成决定 */
function runIncomeStage(state: GameState, events: GameEvent[]) {
    const b = state.board;
    const calledBy = b.breakCalledBy!;

    // ② 行动卡上的倍数标记拿掉
    // 倍数标记、毒液、缠绕标记休息时都拿掉（M4-5 加后两种）
    for (const p of state.players)
        for (const c of p.actionSlots) {
            delete c.multipliers;
            delete c.venom;
            delete c.constriction;
        }

    // ③ 工人收回，协会板补齐
    resetAssociation(state, events);

    // ④ 展示区第 1、2 格弃掉，其余往前挪，补满
    const displayDiscarded = b.display.slice(0, BREAK_DISPLAY_DISCARD).filter((c): c is CardId => c !== null);
    events.push({ type: "break", calledBy, displayDiscarded });
    for (let i = 0; i < BREAK_DISPLAY_DISCARD; i++) b.display[i] = null;
    b.discard.push(...displayDiscarded);
    refillDisplay(state, events);

    // ⑤ 收入，从叫休息的人起顺时针
    // 每人的收入有好几样（钱、地图左边紫色的格子、带收入的赞助商）：只有一样直接做，好几样排成决定让玩家点先后（12-18 12:18）
    for (const seat of fromCaller(state)) {
        const items = incomeItems(state, seat);
        if (items.length === 1) runIncomeItem(state, seat, items[0], events);
        else state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "incomeEffects", items });
        // 还没自动的带收入的赞助商：排手动结算
        for (const id of sponsorIncomeCards(state, seat).manual) queueManual(state, seat, id);
    }
}

/**
 * 这个人休息收入的几样（默认顺序）：钱、地图左边紫色的格子（从上到下）、带收入的赞助商（自动的，按打出的先后）。
 * 这次什么也拿不到的赞助商（比如灵长类资助计划没有灵长图标）不列（12-18 12:48）
 */
export function incomeItems(state: GameState, seat: Seat): string[] {
    const p = state.players[seat];
    const left = zooMap(p.map).leftSide;
    return [
        "money",
        ...[...p.leftTaken].sort((x, y) => x - y).filter((i) => left[i].recurring).map((i) => `left:${i}`),
        ...sponsorIncomeCards(state, seat)
            .auto.map((id) => `sponsor:${id}`)
            .filter((item) => incomeYields(state, seat, item)),
    ];
}

/** 在拷贝上做一遍这一样收入，看拿没拿到东西（钱、标记、排出来的决定、排队抽牌） */
function incomeYields(state: GameState, seat: Seat, item: string): boolean {
    const s = clone(state);
    const events: GameEvent[] = [];
    const before = s.pending.length + s.board.breakDisplayQueue.length + s.board.breakDrawQueue.length;
    runIncomeItem(s, seat, item, events);
    return events.some((e) => (e.type === "gain" && e.amount !== 0) || e.type === "drewCards") || s.pending.length + s.board.breakDisplayQueue.length + s.board.breakDrawQueue.length > before;
}

/**
 * 休息里"从展示区任意拿 1 张"（12-18 13:09）：前面没人排着、也没人正在拿，就马上拿（排成决定，点了收入那一样就能拿）；
 * 不然排队，前面的拿完、补满展示区再轮到（官方 FAQ：一个个来，每拿完一个补展示区）
 */
export function breakDisplayTake(state: GameState, seat: Seat) {
    const b = state.board;
    if (b.breakDisplayQueue.length === 0 && !state.pending.some((d) => d.kind === "takeFromDisplay")) {
        refillDisplay(state, []);
        state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "takeFromDisplay", range: DISPLAY_SIZE });
    } else b.breakDisplayQueue.push(seat);
}

/** 休息里科学实验室（201）的"从牌库或声望范围拿 1 张"：和上面一样，没人在前面就马上拿 */
export function breakDrawOne(state: GameState, seat: Seat) {
    const b = state.board;
    if (b.breakDrawQueue.length === 0 && !state.pending.some((d) => d.kind === "drawCards")) {
        refillDisplay(state, []);
        state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "drawCards", remaining: 1, range: reputationRange(state, seat), thenDiscard: 0 });
    } else b.breakDrawQueue.push(seat);
}

/** 收入的钱：吸引力 + 贩售亭 + 地图（餐厅、冰淇淋） */
export function incomeMoney(p: PlayerState): { appeal: number; kiosks: number; map: number } {
    return { appeal: appealIncome(p.appeal), kiosks: kioskIncome(p), map: mapIncome(p) };
}

/** 结算休息收入的一样 */
export function runIncomeItem(state: GameState, seat: Seat, item: string, events: GameEvent[]) {
    const p = state.players[seat];
    if (item === "money") {
        const { appeal, kiosks, map } = incomeMoney(p);
        events.push({ type: "income", seat, appeal, kiosks, ...(map > 0 ? { map } : {}) });
        gainMoney(state, seat, appeal + kiosks + map, "休息收入", events);
    } else if (item.startsWith("left:")) {
        // 地图左边拿走了标记的紫色格子，再拿一次
        const bonus = zooMap(p.map).leftSide[Number(item.slice("left:".length))].bonus;
        if (bonus === "displayCard") breakDisplayTake(state, seat);
        else takeMapBonus(state, seat, bonus, "地图左边的收入", events);
    } else if (item.startsWith("sponsor:")) runSponsorIncome(state, seat, item.slice("sponsor:".length), events);
}

/** ⑥ 休息标记回到起点，看游戏结束；轮到下一个人（最后一回合都走完了就终局计分） */
function finishBreak(state: GameState, events: GameEvent[]) {
    const b = state.board;
    refillDisplay(state, events);
    checkEndAtBreak(state, b.breakCalledBy!, b.breakNextTurn!, events);
    b.breakRemaining = BREAK_TRACK_LENGTH[state.options.playerCount];
    b.breakCalledBy = null;
    b.breakStage = null;
    if (lastTurnsDone(state)) {
        b.breakNextTurn = null;
        events.push({ type: "breakStage", stage: "done" });
        startFinalScoring(state, events);
        return;
    }
    state.phase = "actions";
    state.turn = b.breakNextTurn;
    b.breakNextTurn = null;
    state.acted = false;
    events.push({ type: "breakStage", stage: "done" }, { type: "phase", phase: "actions", turn: state.turn }, { type: "turn", seat: state.turn! });
}

/**
 * 贩售亭收入（规则书第 18 页）：每个贩售亭分开算，挨着它（共一条边）的每个独特建筑、特殊饲养区（空的也算）、
 * 有动物的标准饲养区、休憩亭 1 元
 */
export function kioskIncome(p: PlayerState): number {
    let total = 0;
    for (const kiosk of p.buildings.filter((b) => b.type === "kiosk")) {
        const around = new Set(kiosk.hexes.flatMap((h) => neighbors(h)));
        for (const b of p.buildings) {
            if (b === kiosk || !b.hexes.some((h) => around.has(h))) continue;
            const info = BUILDINGS[b.type];
            if (info.sponsor !== undefined || info.special || b.type === "pavilion" || (info.standard && b.occupied)) total += 1;
        }
    }
    return total;
}

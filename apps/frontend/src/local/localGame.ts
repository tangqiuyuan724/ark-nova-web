// 本地试玩：不连服务器，在浏览器里直接调引擎。几个人坐在一台电脑前轮流点。
// 一条指令的流程和服务器上一样：validateMove 通过了才 applyMove（计划 2.1 节）。
//
// 联机（M3-3）也用这个 store 画桌面：net.ts 把服务器发来的局面（自己座位的视图）、日志放进来，再挂上 online。
// online 不是 null 时，send、undo、离开都交给服务器（online 里的几个函数），这里不跑 applyMove、不存档。
// 桌面的组件不用管是本地还是联机。
//  - 撤销：随时能撤，不限步数（退回那一步执行前的局面）；从牌库盲抽了牌的那一步撤不了（12-17 13:46）
//  - 自动存档：浏览器里存"开局设置 + 每一步的指令"，刷新后从开局重放（引擎是确定的，同样的指令结果一样）
//  - 随机走：替现在该操作的人走，走一步 / 走到下一次休息结束 / 走到游戏结束
import {
    applyMove,
    CONTRACT_VERSION,
    createGame,
    getLegalMoves,
    pickRandomMove,
    seatsToAct,
    validateMove,
    validateUndo,
    type GameEvent,
    type GameState,
    type Move,
    type PlayerCount,
    type Seat,
} from "@ark/engine";
import { create } from "zustand";

import { RULE_ERROR_TEXT } from "./labels";
import type { MapOptions } from "./mapSetup";

export interface LocalStart {
    playerCount: PlayerCount;
    names: string[];
    seed: string;
    /** 开局分地图（M5-6）；没有是都用地图 A（旧存档） */
    maps?: MapOptions;
    /** 海洋世界扩展（M7） */
    marine?: boolean;
    /** 变体行动卡（M7-5） */
    variantCards?: boolean;
}

/** 开局设置 → 引擎的开局选项 */
const setupOf = (start: LocalStart) => ({ playerCount: start.playerCount, ...start.maps, ...(start.marine === true ? { marine: true } : {}), ...(start.variantCards === true ? { variantCards: true } : {}) });

/** 走过的一步：谁、什么指令、引擎说发生了什么、执行之前的局面（本地撤销时退回去；联机的没有） */
export interface Step {
    seat: Seat;
    move: Move;
    events: GameEvent[];
    before?: GameState;
}

/**
 * 谁的眼睛在看：上帝视角（所有牌都看得到）、某个座位的视图（toPlayerView），
 * 或者公开视角（联机旁观的人：谁的手牌都看不到）
 */
export type Viewer = "all" | Seat | "public";

/** 联机时挂上的：我坐哪、指令和撤销发给服务器、离开房间 */
export interface OnlineLink {
    /** 我坐哪个座位；旁观是 null */
    you: Seat | null;
    send: (move: Move) => void;
    undo: () => void;
    leave: () => void;
}

export type AutoGoal = "step" | "break" | "end";
export type AutoSpeed = "slow" | "normal" | "fast";

/** 每种速度：一批走几步、两批之间停多久（毫秒） */
export const AUTO_SPEEDS: Record<AutoSpeed, { batch: number; delay: number; label: string }> = {
    slow: { batch: 1, delay: 700, label: "慢" },
    normal: { batch: 1, delay: 150, label: "中" },
    fast: { batch: 25, delay: 0, label: "快" },
};
/** 一次随机走最多走几步（防止原地打转） */
const AUTO_LIMIT = 6000;

export interface Notice {
    kind: "error" | "info";
    text: string;
}

export interface AutoRun {
    goal: AutoGoal;
    done: number;
}

interface LocalGame {
    start: LocalStart | null;
    state: GameState | null;
    steps: Step[];
    notice: Notice | null;
    viewer: Viewer;
    /** 上帝视角下好几个人都能操作时（开局选牌、休息），现在替谁操作 */
    picked: Seat | null;
    auto: AutoRun | null;
    autoSpeed: AutoSpeed;
    /** 联机时不是 null（见文件开头） */
    online: OnlineLink | null;
}

const SAVE_KEY = "ark-local-v1";
const SPEED_KEY = "ark-auto-speed";

/** 浏览器存储。测试里换成假的；拿不到（隐私模式等）就不存 */
interface Storage {
    getItem(k: string): string | null;
    setItem(k: string, v: string): void;
    removeItem(k: string): void;
}
let storage: Storage | null = (() => {
    try {
        return typeof localStorage === "undefined" ? null : localStorage;
    } catch {
        return null;
    }
})();
export function setStorage(s: Storage | null) {
    storage = s;
}
function read(k: string): string | null {
    try {
        return storage?.getItem(k) ?? null;
    } catch {
        return null;
    }
}
function write(k: string, v: string | null) {
    try {
        if (v === null) storage?.removeItem(k);
        else storage?.setItem(k, v);
    } catch {
        /* 存不下就算了，不影响打 */
    }
}

function savedSpeed(): AutoSpeed {
    const v = read(SPEED_KEY);
    return v === "slow" || v === "normal" || v === "fast" ? v : "normal";
}

export const useLocalGame = create<LocalGame>(() => ({
    start: null,
    state: null,
    steps: [],
    notice: null,
    viewer: "all",
    picked: null,
    auto: null,
    autoSpeed: savedSpeed(),
    online: null,
}));

const get = () => useLocalGame.getState();
const set = (p: Partial<LocalGame>) => useLocalGame.setState(p);

// ---------- 存档 ----------

interface SaveFile {
    contract: number;
    start: LocalStart;
    moves: { seat: Seat; move: Move }[];
}

function save() {
    const { start, steps, online } = get();
    if (start === null || online !== null) return;
    const file: SaveFile = { contract: CONTRACT_VERSION, start, moves: steps.map((s) => ({ seat: s.seat, move: s.move })) };
    write(SAVE_KEY, JSON.stringify(file));
}

/** 浏览器里有没有上次的试玩（给开始页用）：几个人、走了几步 */
export function savedGame(): { start: LocalStart; moves: number; stale: boolean } | null {
    const raw = read(SAVE_KEY);
    if (raw === null) return null;
    try {
        const f = JSON.parse(raw) as SaveFile;
        return { start: f.start, moves: f.moves.length, stale: f.contract !== CONTRACT_VERSION };
    } catch {
        return null;
    }
}

// ---------- 开局、执行、撤销 ----------

export function newGame(start: LocalStart) {
    stopAuto();
    const state = createGame(setupOf(start), start.seed);
    set({ start, state, steps: [], notice: null, viewer: "all", picked: null, online: null });
    save();
}

/** 从存档接着打：从开局把每一步重放一遍。中途有一步引擎不认了（规则改过），停在那一步之前 */
export function resume(): boolean {
    const raw = read(SAVE_KEY);
    if (raw === null) return false;
    let file: SaveFile;
    try {
        file = JSON.parse(raw) as SaveFile;
    } catch {
        return false;
    }
    stopAuto();
    let state = createGame(setupOf(file.start), file.start.seed);
    const steps: Step[] = [];
    let notice: Notice | null = null;
    for (const [i, { seat, move }] of file.moves.entries()) {
        const err = validateMove(state, seat, move);
        if (err !== null) {
            notice = { kind: "error", text: `存档第 ${i + 1} 步重放不了（${RULE_ERROR_TEXT[err]}），停在它前面。规则改过以后旧存档可能接不上。` };
            break;
        }
        const r = applyMove(state, seat, move);
        steps.push({ seat, move, events: r.events, before: state });
        state = r.state;
    }
    set({ start: file.start, state, steps, notice: notice ?? { kind: "info", text: `接着上次的试玩，已经走了 ${steps.length} 步` }, viewer: "all", picked: null, online: null });
    if (notice !== null) save();
    return true;
}

/** 回到开始页（存档留着）；联机时是离开房间 */
export function leaveGame() {
    stopAuto();
    const online = get().online;
    set({ start: null, state: null, steps: [], notice: null, picked: null, online: null });
    online?.leave();
}

/**
 * 执行一条指令。引擎不认就在提示条上写原因，返回 false。
 * 联机时先在自己的视图上查一遍（查不过的不发），过了就发给服务器、返回 true；服务器拒绝了再在提示条上写原因
 */
/**
 * 发之前要先问一句的（保护点第一次到 10，12-18 13:17）：guard 返回 true 是它弹框问了，这次先不发，点了确认它再带 confirmed 发。
 * confirm.tsx 装上；sendChecked 自己已经问过，发的时候带 confirmed
 */
let guard: ((seat: Seat, move: Move) => boolean) | null = null;
export function setSendGuard(g: typeof guard) {
    guard = g;
}

export function send(seat: Seat, move: Move, confirmed = false): boolean {
    const { state, steps, online } = get();
    if (state === null) return false;
    if (!confirmed && guard !== null && guard(seat, move)) return false;
    if (online !== null) {
        const err = online.you === null ? "not-your-turn" : validateMove(state, online.you, move);
        if (err !== null) {
            set({ notice: { kind: "error", text: RULE_ERROR_TEXT[err] } });
            return false;
        }
        online.send(move);
        return true;
    }
    const err = validateMove(state, seat, move);
    if (err !== null) {
        set({ notice: { kind: "error", text: RULE_ERROR_TEXT[err] } });
        return false;
    }
    const r = applyMove(state, seat, move);
    set({ state: r.state, steps: [...steps, { seat, move, events: r.events, before: state }], notice: null });
    save();
    return true;
}

export function undo() {
    const { steps, online } = get();
    if (online !== null) return online.undo();
    if (undoBlocked(get()) !== null) return;
    const last = steps[steps.length - 1];
    if (last.before === undefined) return;
    set({ state: last.before, steps: steps.slice(0, -1), notice: { kind: "info", text: "撤销了一步" } });
    save();
}

/**
 * 现在能不能撤销：本地随时能撤（随机走的时候、上一步从牌库抽了牌时不行）；联机按引擎的规矩（validateUndo：只能撤自己的、没翻出新牌的那一步）。
 * 不能撤的话给原因（鼠标停在按钮上看）
 */
export function undoBlocked(s: Pick<LocalGame, "state" | "steps" | "auto" | "online">): string | null {
    if (s.online !== null) {
        if (s.state === null || s.online.you === null) return "旁观的人不能撤销";
        const err = validateUndo(s.state, s.online.you, s.steps.at(-1));
        return err === null ? null : RULE_ERROR_TEXT[err];
    }
    if (s.auto !== null) return "随机走的时候不能撤销";
    if (s.steps.length === 0) return "还没有能撤销的";
    // 从牌库盲抽的那一步撤不了（12-17 13:46：抽之前已经问过"抽了不能撤销"）
    const lastEvents = s.steps[s.steps.length - 1].events;
    if (lastEvents.some((e) => e.type === "drewCards")) return "这一步从牌库抽了牌，撤销不了";
    // 动物能力翻开、抽出了牌（狩猎、洞察力、食腐、抵抗，M4-2）
    if (lastEvents.some((e) => e.type === "lookedAtCards")) return "这一步翻开、抽出了牌，撤销不了";
    // 弃终局计分卡（12-17 22:13）
    if (lastEvents.some((e) => e.type === "finalScoringDiscarded")) return "弃了终局计分卡，撤销不了";
    if (lastEvents.some((e) => e.type === "conservation10")) return "这一步保护点到了 10、大家都要弃终局计分卡，撤销不了";
    return null;
}

/** 联机：net.ts 把服务器发来的局面、日志放进来（patch 里有什么改什么） */
export function showOnline(patch: Partial<Pick<LocalGame, "start" | "state" | "steps" | "notice" | "viewer" | "online">>) {
    stopAuto();
    set({ ...patch, picked: null });
}

export function setViewer(viewer: Viewer) {
    set({ viewer, picked: null });
}

export function pickActor(seat: Seat) {
    set({ picked: seat });
}

export function clearNotice() {
    set({ notice: null });
}

/**
 * 现在界面替谁操作：
 *  - 某个座位的视角：只有轮到他（或者他有要做的决定）时是他，不然是 null（等别人）
 *  - 上帝视角：能操作的人里挑的那个，没挑就是第一个
 */
export function actorOf(state: GameState, viewer: Viewer, picked: Seat | null): Seat | null {
    if (viewer === "public") return null;
    const acting = seatsToAct(state);
    if (viewer !== "all") return acting.includes(viewer) ? viewer : null;
    if (picked !== null && acting.includes(picked)) return picked;
    return acting[0] ?? null;
}

// ---------- 随机走 ----------

let timer: ReturnType<typeof setTimeout> | null = null;

export function setAutoSpeed(speed: AutoSpeed) {
    set({ autoSpeed: speed });
    write(SPEED_KEY, speed);
}

export function stopAuto() {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    if (get().auto !== null) set({ auto: null });
}

/** 替现在该操作的人随机走一步。返回走了以后是否到了目标 */
export function autoStep(goal: AutoGoal): "continue" | "reached" | "stuck" {
    const { state } = get();
    if (state === null || state.phase === "ended") return "reached";
    const seat = seatsToAct(state)[0];
    const moves = seat === undefined ? [] : getLegalMoves(state, seat);
    if (seat === undefined || moves.length === 0) {
        set({ notice: { kind: "error", text: `随机走停下了：${seat === undefined ? "没有人能操作" : "这个人没有能走的指令"}（这是引擎的问题，请截图给 Claude）` } });
        return "stuck";
    }
    const move = pickRandomMove(moves);
    if (!send(seat, move, true)) return "stuck";
    if (goal === "step") return "reached";
    const now = get().state!;
    if (now.phase === "ended") return "reached";
    const last = get().steps[get().steps.length - 1];
    if (goal === "break" && last.events.some((e) => e.type === "breakStage" && e.stage === "done")) return "reached";
    return "continue";
}

/** 开始随机走（按设的速度一批批走，界面能看到每一步） */
export function startAuto(goal: AutoGoal) {
    stopAuto();
    set({ auto: { goal, done: 0 } });
    const tick = () => {
        const run = get().auto;
        if (run === null) return;
        const { batch, delay } = AUTO_SPEEDS[get().autoSpeed];
        for (let i = 0; i < batch; i++) {
            const r = autoStep(goal);
            const done = get().auto!.done + 1;
            set({ auto: { goal, done } });
            if (r !== "continue") return stopAuto();
            if (done >= AUTO_LIMIT) {
                set({ notice: { kind: "error", text: `随机走了 ${AUTO_LIMIT} 步还没到，先停下` } });
                return stopAuto();
            }
        }
        timer = setTimeout(tick, delay);
    };
    timer = setTimeout(tick, 0);
}

/** 一口气随机走到目标（不等计时器，测试用） */
export function runAutoNow(goal: AutoGoal, limit = AUTO_LIMIT): number {
    for (let n = 1; n <= limit; n++) {
        const r = autoStep(goal);
        if (r !== "continue") return n;
    }
    return limit;
}

// 本地试玩：不连服务器，在浏览器里直接调引擎。几个人坐在一台电脑前轮流点。
// 一条指令的流程和服务器上一样：validateMove 通过了才 applyMove（计划 2.1 节）。M3 接服务器时把 send 换成"发给服务器"。
//  - 撤销：随时能撤，不限步数（退回那一步执行前的局面）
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
    type GameEvent,
    type GameState,
    type Move,
    type PlayerCount,
    type Seat,
} from "@ark/engine";
import { create } from "zustand";

import { RULE_ERROR_TEXT } from "./labels";

export interface LocalStart {
    playerCount: PlayerCount;
    names: string[];
    seed: string;
}

/** 走过的一步：谁、什么指令、引擎说发生了什么、执行之前的局面（撤销时退回去） */
export interface Step {
    seat: Seat;
    move: Move;
    events: GameEvent[];
    before: GameState;
}

/** 谁的眼睛在看：上帝视角（所有牌都看得到），或者某个座位的视图（toPlayerView） */
export type Viewer = "all" | Seat;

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
    const { start, steps } = get();
    if (start === null) return;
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
    const state = createGame({ playerCount: start.playerCount }, start.seed);
    set({ start, state, steps: [], notice: null, viewer: "all", picked: null });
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
    let state = createGame({ playerCount: file.start.playerCount }, file.start.seed);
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
    set({ start: file.start, state, steps, notice: notice ?? { kind: "info", text: `接着上次的试玩，已经走了 ${steps.length} 步` }, viewer: "all", picked: null });
    if (notice !== null) save();
    return true;
}

/** 回到开始页（存档留着） */
export function leaveGame() {
    stopAuto();
    set({ start: null, state: null, steps: [], notice: null, picked: null });
}

/** 执行一条指令。引擎不认就在提示条上写原因，返回 false */
export function send(seat: Seat, move: Move): boolean {
    const { state, steps } = get();
    if (state === null) return false;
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
    const { steps } = get();
    if (steps.length === 0 || get().auto !== null) return;
    const last = steps[steps.length - 1];
    set({ state: last.before, steps: steps.slice(0, -1), notice: { kind: "info", text: "撤销了一步" } });
    save();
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
    if (!send(seat, move)) return "stuck";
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

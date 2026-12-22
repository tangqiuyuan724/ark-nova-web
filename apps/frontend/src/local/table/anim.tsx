// 桌面行动动画的小工具：数字滚动、飘字 +n/−n、新出现的元素、行动卡 FLIP 归位、行动完成后再移动卡位。
import type { ActionCardState, ActionType, GameState, Seat } from "@ark/engine";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

export function prefersReducedMotion(): boolean {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** 数值变化时返回要飘出来的 delta（没有变化是 null）；tick 每次变化 +1，用来重新播动画 */
export function useDelta(value: number): { delta: number | null; tick: number } {
    const prev = useRef(value);
    const [state, setState] = useState<{ delta: number | null; tick: number }>({ delta: null, tick: 0 });
    useEffect(() => {
        if (prev.current === value) return;
        const delta = value - prev.current;
        prev.current = value;
        setState((s) => ({ delta, tick: s.tick + 1 }));
    }, [value]);
    useEffect(() => {
        if (state.delta === null) return;
        const t = window.setTimeout(() => setState((s) => ({ ...s, delta: null })), 1100);
        return () => window.clearTimeout(t);
    }, [state.tick, state.delta]);
    return state;
}

/** 数字平滑滚到新值（尊重系统的"减少动画"） */
export function useRollingNumber(value: number, duration = 460): number {
    const [shown, setShown] = useState(value);
    const fromRef = useRef(value);
    useEffect(() => {
        const from = fromRef.current;
        if (from === value) return;
        fromRef.current = value;
        if (prefersReducedMotion()) {
            setShown(value);
            return;
        }
        const t0 = performance.now();
        let raf = 0;
        const step = (now: number) => {
            const p = Math.min(1, (now - t0) / duration);
            const eased = 1 - Math.pow(1 - p, 3);
            setShown(Math.round(from + (value - from) * eased));
            if (p < 1) raf = requestAnimationFrame(step);
        };
        raf = requestAnimationFrame(step);
        return () => cancelAnimationFrame(raf);
    }, [value, duration]);
    return shown;
}

/** 包住一个带数字的图标：数值变了就在旁边飘 +n / −n */
export function AnimRes({
    value,
    large = false,
    className = "",
    children,
}: {
    value: number;
    large?: boolean;
    className?: string;
    children: (shown: number) => ReactNode;
}) {
    const shown = useRollingNumber(value);
    const { delta, tick } = useDelta(value);
    return (
        <span className={`an-res${className ? ` ${className}` : ""}`}>
            {children(shown)}
            {delta !== null && delta !== 0 && !prefersReducedMotion() && (
                <span key={tick} className={`an-float${delta > 0 ? " up" : " down"}${large ? " lg" : ""}`} aria-hidden>
                    {delta > 0 ? `+${delta}` : `−${Math.abs(delta)}`}
                </span>
            )}
        </span>
    );
}

/** 数值变了就返回一个会变的 tick（给数字加 .anim-bump） */
export function useBump(value: number | string): number {
    const prev = useRef(value);
    const [tick, setTick] = useState(0);
    useEffect(() => {
        if (prev.current === value) return;
        prev.current = value;
        setTick((t) => t + 1);
    }, [value]);
    return tick;
}

/** 记下上一帧有哪些 key：只有"刚出现"的 key 才在返回集合里（第一次挂载不播动画） */
export function useNewKeys(keys: readonly string[]): Set<string> {
    const prevRef = useRef<Set<string> | null>(null);
    const activeRef = useRef<Set<string>>(new Set());
    const joined = keys.join("\u0001");
    const lastJoinedRef = useRef(joined);

    if (prevRef.current !== null && lastJoinedRef.current !== joined) {
        const prev = prevRef.current;
        const added = new Set<string>();
        for (const k of keys) if (!prev.has(k)) added.add(k);
        if (added.size > 0) activeRef.current = added;
    }

    useEffect(() => {
        prevRef.current = new Set(keys);
        lastJoinedRef.current = joined;
        if (activeRef.current.size > 0) {
            const t = window.setTimeout(() => {
                activeRef.current = new Set();
            }, 650);
            return () => window.clearTimeout(t);
        }
        return;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [joined]);

    return activeRef.current;
}

/** 行动卡 FLIP 归位：当 order 变了，记录每个元素的水平位移并用 WAAPI 滑到新位置，同时标记刚刚滑到 1 号位的那张 */
export function useFlipRow<T extends HTMLElement>(order: readonly string[]) {
    const refs = useRef(new Map<string, T>());
    const prevRects = useRef<Map<string, number> | null>(null);
    const prevOrder = useRef<readonly string[] | null>(null);
    const [used, setUsed] = useState<{ key: string; tick: number } | null>(null);

    const setRef = (key: string) => (el: T | null) => {
        if (el) refs.current.set(key, el);
        else refs.current.delete(key);
    };

    const keyStr = order.join(",");
    useLayoutEffect(() => {
        const rects = new Map<string, number>();
        for (const [k, el] of refs.current) rects.set(k, el.getBoundingClientRect().left);

        if (prevRects.current !== null && prevOrder.current !== null && !prefersReducedMotion()) {
            const changed = prevOrder.current.join(",") !== keyStr;
            if (changed) {
                for (const [k, el] of refs.current) {
                    const oldLeft = prevRects.current.get(k);
                    const newLeft = rects.get(k);
                    if (oldLeft === undefined || newLeft === undefined) continue;
                    const dx = oldLeft - newLeft;
                    if (Math.abs(dx) < 2) continue;
                    el.animate?.(
                        [{ transform: `translateX(${dx}px)` }, { transform: "translateX(0px)" }],
                        { duration: 480, easing: "cubic-bezier(0.22, 0.8, 0.22, 1)" },
                    );
                }
                if (order[0] && order[0] !== prevOrder.current[0]) {
                    setUsed((u) => ({ key: order[0], tick: (u?.tick ?? 0) + 1 }));
                }
            }
        }
        prevRects.current = rects;
        prevOrder.current = [...order];
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [keyStr]);

    useEffect(() => {
        if (!used) return;
        const t = window.setTimeout(() => setUsed(null), 650);
        return () => window.clearTimeout(t);
    }, [used]);

    return { setRef, usedKey: used?.key ?? null };
}

/** 会直接操作/观察行动卡真实位置的决定：出现这些时立刻展示真实顺序 */
const SLOT_DECISIONS = new Set(["moveActionCard", "placeMultiplier", "hypnosis"]);

/** 这一位是否正处于"主行动还没全部结算完、可以先保留行动前卡位"的状态 */
export function shouldHoldSlots(state: GameState | null, seat: Seat): boolean {
    if (!state || state.phase !== "actions" || !state.acted) return false;
    const mine = state.pending.filter((d) => d.seat === seat);
    if (mine.length === 0) return false;
    if (mine.some((d) => SLOT_DECISIONS.has(d.kind))) return false;
    if (mine.every((d) => d.kind === "extraAction")) return false;
    return true;
}

/** 行动卡行动尚未全部结算完时，暂时保留行动前的卡位顺序；全部结算完再切换为真实顺序并播放归位动画 */
export function useDeferredSlots(state: GameState | null, seat: Seat, realSlots: readonly ActionCardState[]): { slots: ActionCardState[]; held: boolean } {
    const held = shouldHoldSlots(state, seat);
    const lastOrder = useRef<ActionType[]>(realSlots.map((c) => c.type));
    const lastSeat = useRef<Seat>(seat);

    if (lastSeat.current !== seat) {
        lastSeat.current = seat;
        lastOrder.current = realSlots.map((c) => c.type);
    } else if (!held) {
        lastOrder.current = realSlots.map((c) => c.type);
    }

    if (!held) return { slots: [...realSlots], held: false };
    const byType = new Map(realSlots.map((c) => [c.type, c]));
    const ordered = lastOrder.current.map((t) => byType.get(t)).filter((c): c is ActionCardState => c !== undefined);
    // 防止新旧集合不一致时漏掉卡
    if (ordered.length !== realSlots.length) return { slots: [...realSlots], held: false };
    return { slots: ordered, held: true };
}

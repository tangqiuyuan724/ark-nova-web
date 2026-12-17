// 能拖的小窗：工具箱（M3-3）、放建筑（12-17 18:07）共用。按住标题栏拖，不拖出屏幕；拖到哪里记在浏览器里，下次打开还在那里。
import { useState, type ReactNode } from "react";

interface Pos {
    x: number;
    y: number;
}

function savedPos(key: string, fallback: () => Pos): Pos {
    try {
        const v = JSON.parse(localStorage.getItem(key) ?? "null") as Pos | null;
        if (v && Number.isFinite(v.x) && Number.isFinite(v.y)) return clamp(v);
    } catch {
        /* 没存过 */
    }
    return fallback();
}

const clamp = (p: Pos): Pos => ({
    x: Math.min(Math.max(0, p.x), Math.max(0, window.innerWidth - 120)),
    y: Math.min(Math.max(0, p.y), Math.max(0, window.innerHeight - 40)),
});

export function FloatWindow({
    storeKey,
    fallback,
    title,
    label,
    onClose,
    closeLabel,
    className,
    children,
}: {
    /** 位置存在 localStorage 的哪个键 */
    storeKey: string;
    /** 没存过时放哪 */
    fallback: () => Pos;
    title: ReactNode;
    /** 读屏用的名字 */
    label: string;
    /** 给了就在标题栏右边放 × */
    onClose?: () => void;
    closeLabel?: string;
    className?: string;
    children: ReactNode;
}) {
    const [pos, setPos] = useState(() => savedPos(storeKey, fallback));

    const startDrag = (e: React.PointerEvent) => {
        if ((e.target as HTMLElement).closest("button")) return;
        e.preventDefault();
        const dx = e.clientX - pos.x;
        const dy = e.clientY - pos.y;
        let last = pos;
        const move = (ev: PointerEvent) => {
            last = clamp({ x: ev.clientX - dx, y: ev.clientY - dy });
            setPos(last);
        };
        const up = () => {
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", up);
            try {
                localStorage.setItem(storeKey, JSON.stringify(last));
            } catch {
                /* 存不了就算了 */
            }
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
    };

    return (
        <section className={`tw${className ? ` ${className}` : ""}`} style={{ left: pos.x, top: pos.y }} role="dialog" aria-label={label}>
            <header className="tw-head" onPointerDown={startDrag}>
                <span className="tw-title">{title}</span>
                {onClose && (
                    <button className="lp-btn lp-btn-ghost" onClick={onClose} aria-label={closeLabel ?? "关掉"} title="关掉">
                        ×
                    </button>
                )}
            </header>
            <div className="tw-body lp-act">
                <div className="zt-bar">{children}</div>
            </div>
        </section>
    );
}

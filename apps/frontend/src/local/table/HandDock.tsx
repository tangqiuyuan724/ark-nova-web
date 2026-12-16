// 底部悬浮框：手牌和终局计分卡（你 12-17 说的）。一直贴在屏幕底边，滚到哪里都看得到。
//  - 显示的是桌面上正在看的那个人的（点右边概况换人，它跟着换）
//  - 能收起来，只剩一条"手牌 3 张、终局计分卡 2 张"；收不收记在浏览器里
//  - 手牌里有能点的牌（打动物、打赞助商、弃牌）时自己展开，免得点不到
//  - 自己的高度写进 --dock-h，页面底下留出同样高的空，最下面的东西不会被它挡住
import type { PlayerState } from "@ark/engine";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { CardRow } from "./Pieces";
import type { CardPick } from "./picks";

const KEY = "ark-dock-open";

function savedOpen(): boolean {
    try {
        return localStorage.getItem(KEY) !== "0";
    } catch {
        return true;
    }
}

export function HandDock({ p, name, color, pick }: { p: PlayerState; name: string; color: string; pick: (card: string) => CardPick | null }) {
    const [open, setOpen] = useState(savedOpen);
    const box = useRef<HTMLElement>(null);

    const toggle = (v: boolean) => {
        setOpen(v);
        try {
            localStorage.setItem(KEY, v ? "1" : "0");
        } catch {
            /* 存不了就算了 */
        }
    };

    // 手牌里有能点的：自己展开（不改记住的设置）
    const wanted = p.hand.some((c) => pick(c)?.ready);
    useEffect(() => {
        if (wanted) setOpen(true);
    }, [wanted]);

    // 把自己的高度告诉页面
    useLayoutEffect(() => {
        const el = box.current;
        const page = el?.closest<HTMLElement>(".lp");
        if (!el || !page) return;
        const ro = new ResizeObserver(() => page.style.setProperty("--dock-h", `${el.offsetHeight}px`));
        ro.observe(el);
        return () => {
            ro.disconnect();
            page.style.removeProperty("--dock-h");
        };
    }, []);

    return (
        <section ref={box} className={`hd${open ? " open" : ""}`} style={{ "--who": color } as React.CSSProperties} aria-label={`${name}的手牌和终局计分卡`}>
            <header className="hd-head">
                <span className="hd-who">{name}</span>
                <span>
                    手牌 <b className="lp-num">{p.hand.length}</b> 张
                </span>
                <span>
                    终局计分卡 <b className="lp-num">{p.finalScoring.length}</b> 张
                </span>
                {wanted && <span className="hd-tip">描绿边的能点</span>}
                <button className="lp-btn lp-btn-ghost hd-toggle" onClick={() => toggle(!open)} aria-expanded={open}>
                    {open ? "收起" : "展开"}
                </button>
            </header>
            {open && (
                <div className="hd-body">
                    <div className="hd-hand">
                        <CardRow ids={p.hand} scale={0.3} empty="没有手牌" pick={pick} />
                    </div>
                    <div className="hd-final">
                        <CardRow ids={p.finalScoring} scale={0.3} kind="endgame" empty="没有终局计分卡" />
                    </div>
                </div>
            )}
        </section>
    );
}

// 底部悬浮框：手牌和终局计分卡（你 12-17 说的）。一直贴在屏幕底边，滚到哪里都看得到。
//  - 从左到右（12-17 13:10 改的）：手牌 / 终局计分卡的切换 → 牌 → 行动栏（行动卡、X 标记）→ 名字那一栏
//  - 手牌、终局计分卡共用左边那块地方，最左边点着切换。有能点的牌（比如休息时弃终局计分卡）自己切过去
//  - 显示的是桌面上正在看的那个人的（点右边概况换人，它跟着换）
//  - 能收起来，只剩一条"手牌 3 张、终局计分卡 2 张"；收不收记在浏览器里
//  - 手牌里有能点的牌（打动物、打赞助商、弃牌）时自己展开，免得点不到
//  - 自己的高度写进 --dock-h，页面底下留出同样高的空，最下面的东西不会被它挡住
import { animalById, animalCost, handLimit, type PlayerState } from "@ark/engine";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { Ico } from "./Icon";
import { CardRow } from "./Pieces";
import type { CardPick } from "./picks";

const KEY = "ark-dock-open";
const H_KEY = "ark-dock-h";
/** 牌那一栏的高度（像素）：最矮、最高（最高不超过屏幕的 70%）、默认 */
const H_MIN = 90;
const H_DEFAULT = 180;
const hMax = () => Math.max(H_MIN, Math.round(window.innerHeight * 0.7));
/** 牌比牌那一栏矮这么多（上下留白、角上的小牌子） */
const CARD_PAD = 22;

function savedHeight(): number {
    try {
        const v = Number(localStorage.getItem(H_KEY));
        return Number.isFinite(v) && v >= H_MIN ? v : H_DEFAULT;
    } catch {
        return H_DEFAULT;
    }
}

function savedOpen(): boolean {
    try {
        return localStorage.getItem(KEY) !== "0";
    } catch {
        return true;
    }
}

export function HandDock({
    p,
    name,
    color,
    pick,
    finalPick,
    finalPoints,
    keep,
    actions,
    urgent = false,
    exit,
    breakAt,
    breakTotal,
}: {
    p: PlayerState;
    name: string;
    color: string;
    pick: (card: string) => CardPick | null;
    /** 终局计分卡能点（弃一张的时候） */
    finalPick?: (card: string) => CardPick | null;
    /** 终局计分卡按现在的动物园能拿几个保护点（写在卡面的盾牌上，M5-5） */
    finalPoints?: (card: string) => number;
    /** 开局留牌时，左边换成发的那几张（标题、牌、能不能点、确定按钮）；M4-2 起动物能力翻开、抽出的牌也是 */
    keep?: { title: string; ids: readonly string[]; pick: (card: string) => CardPick | null; action: ReactNode; tab?: string; kind?: "zoo" | "endgame"; body?: ReactNode } | null;
    /** 行动栏：做决定的按钮、操作的人的行动卡和 X 标记（table/DockActions.tsx）；什么都没有是 null */
    actions?: ReactNode;
    /** 有要现在做的决定：收着的话自己展开 */
    urgent?: boolean;
    /** 退出按钮：放在名字上面（12-17 13:36） */
    exit?: ReactNode;
    /** 休息轨还差几格 */
    /** 休息标记已经推了几格、一共几格 */
    breakAt: number;
    breakTotal: number;
}) {
    const [open, setOpen] = useState(savedOpen);
    const [h, setH] = useState(savedHeight);
    // 牌跟着高度放大缩小（原卡 522 高）
    const scale = Math.max(0.12, (Math.min(h, hMax()) - CARD_PAD) / 522);

    // 拖上边那条改高度
    const startDrag = (e: React.PointerEvent) => {
        e.preventDefault();
        if (!open) toggle(true);
        const y0 = e.clientY;
        const h0 = h;
        const move = (ev: PointerEvent) => setH(Math.max(H_MIN, Math.min(hMax(), h0 + (y0 - ev.clientY))));
        const up = () => {
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", up);
            setH((v) => {
                try {
                    localStorage.setItem(H_KEY, String(Math.round(v)));
                } catch {
                    /* 存不了就算了 */
                }
                return v;
            });
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
    };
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
    const handWanted = Boolean(keep) || p.hand.some((c) => pick(c)?.ready);
    const finalWanted = p.finalScoring.some((c) => finalPick?.(c)?.ready);
    const wanted = handWanted || finalWanted || urgent;
    useEffect(() => {
        if (wanted) setOpen(true);
    }, [wanted]);

    // 左边显示手牌还是终局计分卡：点最左边的切换；哪边有能点的牌就自己切过去
    const [tab, setTab] = useState<"hand" | "final">("hand");
    useEffect(() => {
        if (finalWanted) setTab("final");
        else if (handWanted) setTab("hand");
    }, [handWanted, finalWanted]);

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

    // 右边一栏（M2-6 挪到右边）：名字、手牌 / 手牌上限、休息、收起（开局留牌的确定 12-17 13:18 挪到了行动栏）
    const limit = handLimit(p);
    const side = (
        <>
            {exit}
            <span className="hd-who">{name}</span>
            {keep ? (
                <span className="hd-keep">{keep.title}</span>
            ) : (
                <span className={`hd-count${p.hand.length > limit ? " over" : ""}`} title={`手牌 ${p.hand.length}，上限 ${limit}（休息时弃到上限）`}>
                    <Ico name="hand" size={26} n={p.hand.length} />
                    <small>/{limit}</small>
                </span>
            )}
            <span className="hd-count" title={`休息轨：推了 ${breakAt} 格，一共 ${breakTotal} 格`}>
                <Ico name="break" size={24} />
                <b className="lp-num">{breakAt}</b>
                <small>/{breakTotal}</small>
            </span>
            <button className="lp-btn lp-btn-ghost hd-toggle" onClick={() => toggle(!open)} aria-expanded={open} title={open ? "收起" : "展开"}>
                {open ? "▾" : "▴"}
            </button>
        </>
    );

    return (
        <section ref={box} className={`hd${open ? " open" : ""}`} style={{ "--who": color } as React.CSSProperties} aria-label={`${name}的手牌和终局计分卡`}>
            {open ? (
                <>
                    <div className="hd-grip" onPointerDown={startDrag} role="separator" aria-orientation="horizontal" aria-label="拖动改高度" title="拖动改高度" />
                    <div className={`hd-body${actions ? " with-acts" : ""}`} style={{ height: Math.min(h, hMax()) }}>
                        <nav className="hd-tabs" role="tablist" aria-label="看手牌还是终局计分卡">
                            <button role="tab" aria-selected={tab === "hand"} className={tab === "hand" ? "on" : ""} onClick={() => setTab("hand")}>
                                {keep ? (keep.tab ?? "发牌") : "手牌"}
                                <b className="lp-num">{keep ? keep.ids.length : p.hand.length}</b>
                            </button>
                            <button role="tab" aria-selected={tab === "final"} className={tab === "final" ? "on" : ""} onClick={() => setTab("final")} title="终局计分卡">
                                终局
                                <b className="lp-num">{p.finalScoring.length}</b>
                            </button>
                        </nav>
                        <div className="hd-hand" role="tabpanel">
                            {tab === "final" ? (
                                <CardRow ids={p.finalScoring} scale={scale} kind="endgame" pick={finalPick} current={finalPoints} />
                            ) : keep?.body ? (
                                keep.body
                            ) : keep ? (
                                <CardRow ids={keep.ids} scale={scale} pick={keep.pick} kind={keep.kind} current={keep.kind === "endgame" ? finalPoints : undefined} />
                            ) : (
                                <CardRow ids={p.hand} scale={scale} pick={pick} cost={(id) => discountedCost(p, id)} />
                            )}
                        </div>
                        {actions && <div className="hd-acts">{actions}</div>}
                        <aside className="hd-side">{side}</aside>
                    </div>
                </>
            ) : (
                <div className="hd-mini">
                    {actions && <div className="hd-acts">{actions}</div>}
                    {side}
                </div>
            )}
        </section>
    );
}

/** 手牌里的动物打折后要花多少钱：伙伴动物园、小型 / 大型动物专家（engine 的 animalCost）；和牌上印的一样就不写 */
function discountedCost(p: PlayerState, id: string): number | undefined {
    const a = animalById(id);
    if (a === undefined) return undefined;
    const c = animalCost(p, a, "hand");
    return c !== a.price ? c : undefined;
}

// 本地试玩的桌面（布局 A：全摆开，你 12-17 选的）：
//   顶上导览牌
//   左边大栏：公共的（展示区、协会板和保护项目、公共信息）在上，某个人的动物园（地图、手牌、打出的牌）在下，
//             最下面"能做的"（万能按钮，还没搬到桌面上的操作先在这里点）
//   右边窄栏：每个人的概况（点了看他的动物园，分数在卡片上）、日志（M2-6 去掉了单独的分数栏）
//   "所有人的动物园"打开（12-17 21:49）：左边一个接一个摆所有人的地图、动物、赞助商，自己的在最上面；日志跟着拉长
//   做行动时的面板（这次多强、按钮、取消）在顶上那条里（M2-6）
import { BREAK_TRACK_LENGTH, scoreFinalCard, seatsToAct, toPlayerView, type Seat } from "@ark/engine";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { playerColor } from "./colors";
import { LogPanel } from "./LogPanel";
import { PlaceWindow } from "./table/PlacePanel";
import { actorOf, clearNotice, leaveGame, pickActor, useLocalGame } from "./localGame";
import { MovesPanel } from "./MovesPanel";
import { ResultSheet } from "./ResultSheet";
import { SignBar } from "./SignBar";
import { CardZoom } from "./TablePanels";
import { PlayerMini, Tableau, ZooIcons } from "./table/Pieces";
import { PublicBoard } from "./table/PublicBoard";
import { TABLE_DECISIONS } from "./table/actMode";
import { ToolWindow } from "./table/ActPanel";
import { BaseProjectWindow } from "./table/BaseProjectWindow";
import { ConfirmDraw } from "./table/confirm";
import { ActionToast } from "./table/ActionToast";
import { useDockActions } from "./table/DockActions";
import { HandDock } from "./table/HandDock";
import { useKeepDock } from "./table/keepDock";
import { usePicks } from "./table/picks";
import { ZooTable } from "./table/ZooTable";
import "./table/table.css";
import "./table/anim.css";

export function GameScreen() {
    const start = useLocalGame((s) => s.start)!;
    const state = useLocalGame((s) => s.state)!;
    const notice = useLocalGame((s) => s.notice);
    const viewer = useLocalGame((s) => s.viewer);
    const picked = useLocalGame((s) => s.picked);
    const online = useLocalGame((s) => s.online !== null);
    const names = start.names;

    // 联机时服务器发来的本来就是自己座位的视图（旁观的人是公开视角），不用再过滤
    const view = useMemo(() => (viewer === "all" || online ? state : toPlayerView(state, viewer === "public" ? null : viewer)), [state, viewer, online]);
    const actor = actorOf(state, viewer, picked);
    const acting = seatsToAct(state);

    // 看谁的动物园：点右边的人换；没点过就跟着现在操作的人（某个人的视角下默认是他自己）
    const [focus, setFocus] = useState<Seat | null>(null);
    useEffect(() => setFocus(null), [actor, viewer]);
    const seat = focus ?? (viewer !== "all" && viewer !== "public" ? viewer : (actor ?? state.turn ?? state.turnOrder[0]));
    const me = view.players[seat];
    // 展示区、手牌里能点的牌（只看真实局面：视图里别人的手牌是背面）
    const picks = usePicks(state, seat, actor);
    const keep = useKeepDock(state, seat, actor);
    // 底部悬浮框的行动栏：做决定的按钮、行动卡（12-17 13:18）
    const dock = useDockActions(state, actor, keep?.action ?? null);
    // 退出放在悬浮框名字上面（12-17 13:36）：本地试玩回开始页，联机回首页（座位留着）
    const exit = (
        <button className="lp-btn lp-btn-ghost hd-exit" onClick={leaveGame} title={online ? "回首页。座位还给你留着，从“我的对局”回来" : "回开始页（存档留着）"}>
            退出
        </button>
    );
    // 有桌面上还点不了的决定：把"全部走法"打开（M2-5 起每种决定都能在桌面上点，正常不会打开）
    const onTable: readonly string[] = [...TABLE_DECISIONS, "freeEnclosure", "takeFromDisplay", "takeUniversity", "takePartnerZoo", "conservationTile"];
    const needList = actor !== null && state.pending.some((d) => d.seat === actor && !onTable.includes(d.kind));
    const color = playerColor(seat);
    const aside = useRef<HTMLElement>(null);
    const main = useRef<HTMLDivElement>(null);
    useFitSticky(aside);

    // 同时看所有人的动物园（12-17 21:49）：自己的在最上面，往下按出牌顺序；日志跟着拉长到和左边一样高
    const [allZoos, setAllZoos] = useState(() => readFlag(ALL_ZOOS_KEY));
    const toggleAllZoos = (on: boolean) => {
        setAllZoos(on);
        writeFlag(ALL_ZOOS_KEY, on);
    };
    const self = viewer !== "all" && viewer !== "public" ? viewer : (actor ?? state.turn ?? state.turnOrder[0]);
    const zooOrder = useMemo(() => {
        const order = state.turnOrder;
        const i = Math.max(0, order.indexOf(self));
        return [...order.slice(i), ...order.slice(0, i)];
    }, [state.turnOrder, self]);
    useLongLog(allZoos, main, aside);
    // 看所有人时点右边的人：滚到他的动物园
    const pickPlayer = (s: Seat) => {
        if (!allZoos) return setFocus(s);
        const el = document.getElementById(`da-zoo-${s}`);
        if (el) window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - 12, behavior: "smooth" });
    };

    // 打完了自动打开成绩表；撤销回打完之前就关掉
    const ended = state.phase === "ended";
    const [showResult, setShowResult] = useState(ended);
    useEffect(() => {
        setShowResult(ended);
    }, [ended]);

    return (
        <>
            <ActionToast names={names} />
            {notice && (
                <div className={`lp-notice lp-notice-${notice.kind}`} role={notice.kind === "error" ? "alert" : "status"}>
                    <span>{notice.text}</span>
                    <button className="lp-btn lp-btn-ghost" onClick={clearNotice} aria-label="关掉提示">
                        知道了
                    </button>
                </div>
            )}
            {/* 游戏进入结束（12-18 12:35）：页面顶部一条横幅，谁触发的、还有谁各走一回合；终局计分时不显示 */}
            {state.endGame !== null && state.endGame.lastTurns.length > 0 && state.phase !== "ended" && (
                <div className="lp-endbanner" role="status">
                    <b style={{ color: playerColor(state.endGame.triggeredBy) }}>{names[state.endGame.triggeredBy]}</b>触发游戏结束，
                    {state.endGame.lastTurns.map((x, i) => (
                        <span key={x}>
                            {i > 0 && "、"}
                            <b style={{ color: playerColor(x) }}>{names[x]}</b>
                        </span>
                    ))}
                    {state.endGame.lastTurns.length > 1 ? "各" : ""}还有一回合
                </div>
            )}
            {dock.stripNode && (
                <div className="lp-panel top-acts" aria-label="行动卡栏">
                    {dock.stripNode}
                </div>
            )}
            <div className="da">
                <div className="da-main" ref={main}>
                    <PublicBoard state={state} view={view} seat={seat} actor={actor} names={names} displayPick={picks.display} />

                    {(allZoos ? zooOrder : [seat]).map((s) => (
                        <section
                            key={s}
                            id={`da-zoo-${s}`}
                            className="lp-panel da-mine"
                            style={{ "--who": playerColor(s) } as React.CSSProperties}
                            aria-label={`${names[s]}的动物园`}
                        >
                            <div className="da-zoo">
                                <div className="zoo-head">
                                    <h2 className="lp-h">
                                        <span style={{ color: playerColor(s) }}>{names[s]}</span>的动物园
                                    </h2>
                                    <ZooIcons p={view.players[s]} marine={view.options.marine === true} />
                                </div>
                                <ZooTable state={state} view={view} seat={s} actor={actor} color={playerColor(s)} />
                            </div>
                            <div className="da-side">
                                <Tableau p={view.players[s]} state={view} pick={s === seat ? picks.zoo : undefined} />
                            </div>
                        </section>
                    ))}

                    <details className="da-dev" key={needList ? "need" : "free"} open={needList}>
                        <summary>全部走法（试规则用）</summary>
                        <MovesPanel state={state} actor={actor} names={names} />
                    </details>
                </div>

                <aside className="da-aside" ref={aside}>
                    <SignBar state={state} actor={actor} names={names} onShowResult={() => setShowResult(true)} />
                    <section className="lp-panel">
                        <PlayerMini view={view} names={names} focus={seat} onPick={pickPlayer} order={zooOrder} />
                        <label className="da-all">
                            <input type="checkbox" checked={allZoos} onChange={(e) => toggleAllZoos(e.target.checked)} />
                            所有人的动物园
                        </label>
                        {viewer === "all" && acting.length > 1 && (
                            <p className="da-acting" aria-label="替谁操作">
                                {acting.map((s) => (
                                    <button
                                        key={s}
                                        className={`lp-pill${s === actor ? " on" : ""}`}
                                        style={{ "--who": playerColor(s) } as React.CSSProperties}
                                        onClick={() => pickActor(s)}
                                        aria-pressed={s === actor}
                                        title={`替${names[s]}操作（大家同时做的）`}
                                    >
                                        {names[s]}
                                    </button>
                                ))}
                            </p>
                        )}
                    </section>
                    <LogPanel names={names} />
                </aside>
            </div>
            <HandDock p={me} name={names[seat]} color={color} pick={picks.hand} finalPick={picks.final} finalPoints={(c) => scoreFinalCard(view, seat, c).conservation} keep={keep} actions={dock.node} urgent={dock.urgent} exit={exit} breakAt={BREAK_TRACK_LENGTH[view.options.playerCount] - view.board.breakRemaining} breakTotal={BREAK_TRACK_LENGTH[view.options.playerCount]} />
            <CardZoom />
            <ToolWindow state={state} actor={actor} />
            <BaseProjectWindow state={state} actor={actor} />
            <PlaceWindow state={state} actor={actor} />
            <ConfirmDraw />
            {ended && showResult && <ResultSheet result={state.result!} names={names} onClose={() => setShowResult(false)} />}
        </>
    );
}

const ALL_ZOOS_KEY = "ark-all-zoos";
function readFlag(key: string): boolean {
    try {
        return localStorage.getItem(key) === "1";
    } catch {
        return false;
    }
}
function writeFlag(key: string, on: boolean) {
    try {
        localStorage.setItem(key, on ? "1" : "0");
    } catch {
        /* 存不了就算了 */
    }
}

/** 看所有人的动物园时，日志框拉长：右边那栏和左边一样高（日志以外的部分高度不变） */
function useLongLog(on: boolean, main: React.RefObject<HTMLElement | null>, aside: React.RefObject<HTMLElement | null>) {
    useLayoutEffect(() => {
        const m = main.current;
        const a = aside.current;
        const log = a?.querySelector<HTMLElement>(".lp-log");
        if (!m || !a || !log) return;
        if (!on) {
            log.style.maxHeight = "";
            return;
        }
        const fit = () => {
            const rest = a.offsetHeight - log.offsetHeight;
            log.style.maxHeight = `${Math.max(200, m.offsetHeight - rest)}px`;
        };
        fit();
        const ro = new ResizeObserver(fit);
        ro.observe(m);
        return () => {
            ro.disconnect();
            log.style.maxHeight = "";
        };
    }, [on, main, aside]);
}

/**
 * 右边那栏比屏幕矮：贴着顶上不动；比屏幕高（日志长了，12-17 18:07）：先跟着页面往上走，走到最下面露出来
 * （下沿碰到底部悬浮框）再停住。CSS 的 sticky 只会贴顶，所以这里按高度算 top
 */
function useFitSticky(ref: React.RefObject<HTMLElement | null>) {
    useLayoutEffect(() => {
        const el = ref.current;
        if (!el) return;
        const page = el.closest<HTMLElement>(".lp") ?? document.documentElement;
        const fit = () => {
            const dock = parseFloat(getComputedStyle(page).getPropertyValue("--dock-h")) || 0;
            el.style.top = `${Math.min(12, window.innerHeight - dock - el.offsetHeight - 12)}px`;
        };
        fit();
        const ro = new ResizeObserver(fit);
        ro.observe(el);
        const dock = document.querySelector(".hd");
        if (dock) ro.observe(dock);
        window.addEventListener("resize", fit);
        return () => {
            ro.disconnect();
            window.removeEventListener("resize", fit);
        };
    }, [ref]);
}

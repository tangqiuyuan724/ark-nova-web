// 本地试玩的桌面（M2-1 的临时摆法）：顶上导览牌，左边玩家，中间能做的（万能按钮）、展示区、手牌、公共信息、保护项目，右边日志。
import { seatsToAct, toPlayerView, type Seat } from "@ark/engine";
import { useEffect, useMemo, useState } from "react";

import { LogPanel } from "./LogPanel";
import { actorOf, clearNotice, useLocalGame } from "./localGame";
import { MovesPanel } from "./MovesPanel";
import { PlayersPanel } from "./PlayersPanel";
import { ResultSheet } from "./ResultSheet";
import { SignBar } from "./SignBar";
import { BoardStrip, CardZoom, DisplayRow, HandRow, ProjectsRow } from "./TablePanels";

export function GameScreen() {
    const start = useLocalGame((s) => s.start)!;
    const state = useLocalGame((s) => s.state)!;
    const notice = useLocalGame((s) => s.notice);
    const viewer = useLocalGame((s) => s.viewer);
    const picked = useLocalGame((s) => s.picked);
    const names = start.names;

    const view = useMemo(() => (viewer === "all" ? state : toPlayerView(state, viewer)), [state, viewer]);
    const actor = actorOf(state, viewer, picked);
    const acting = seatsToAct(state);

    // 中间看谁的手牌：某个人的视角下就是他；上帝视角下点左边的人换，不点就跟着现在操作的人
    const [focus, setFocus] = useState<Seat | null>(null);
    const focusSeat = viewer !== "all" ? viewer : (focus ?? actor ?? state.turn ?? state.turnOrder[0]);

    // 打完了自动打开成绩表；撤销回打完之前就关掉
    const ended = state.phase === "ended";
    const [showResult, setShowResult] = useState(ended);
    useEffect(() => {
        setShowResult(ended);
    }, [ended]);

    return (
        <>
            <SignBar state={state} actor={actor} names={names} onShowResult={() => setShowResult(true)} />
            {notice && (
                <div className={`lp-notice lp-notice-${notice.kind}`} role={notice.kind === "error" ? "alert" : "status"}>
                    <span>{notice.text}</span>
                    <button className="lp-btn lp-btn-ghost" onClick={clearNotice} aria-label="关掉提示">
                        知道了
                    </button>
                </div>
            )}
            <div className="lp-table">
                <PlayersPanel view={view} names={names} focus={focusSeat} onFocus={viewer === "all" ? setFocus : null} acting={acting} />
                <section className="lp-center">
                    <MovesPanel state={state} actor={actor} names={names} />
                    <DisplayRow view={view} seat={focusSeat} names={names} />
                    <HandRow view={view} seat={focusSeat} names={names} />
                    <BoardStrip view={view} names={names} />
                    <ProjectsRow view={view} names={names} />
                </section>
                <LogPanel names={names} />
            </div>
            <CardZoom />
            {ended && showResult && <ResultSheet result={state.result!} names={names} onClose={() => setShowResult(false)} />}
        </>
    );
}

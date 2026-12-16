// 本地试玩的桌面（布局 A：全摆开，你 12-17 选的）：
//   顶上导览牌
//   左边大栏：公共的（展示区、协会板和保护项目、公共信息）在上，某个人的动物园（地图、手牌、打出的牌）在下，
//             最下面"能做的"（万能按钮，还没搬到桌面上的操作先在这里点）
//   右边窄栏：分数、每个人的概况（点了看他的动物园）、日志
import { seatsToAct, toPlayerView, type Seat } from "@ark/engine";
import { useEffect, useMemo, useState } from "react";

import { playerColor } from "./colors";
import { LogPanel } from "./LogPanel";
import { actorOf, clearNotice, useLocalGame } from "./localGame";
import { MovesPanel } from "./MovesPanel";
import { ResultSheet } from "./ResultSheet";
import { SignBar } from "./SignBar";
import { BoardStrip, CardZoom, DisplayRow } from "./TablePanels";
import { AssociationPanel, PlayerMini, Tableau } from "./table/Pieces";
import { Scores } from "./table/ScoreRace";
import { TABLE_DECISIONS } from "./table/actMode";
import { ActPanel, useActingFor } from "./table/ActPanel";
import { HandDock } from "./table/HandDock";
import { usePicks } from "./table/picks";
import { PlacePanel, usePlacingFor } from "./table/PlacePanel";
import { ZooTable } from "./table/ZooTable";
import "./table/table.css";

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

    // 看谁的动物园：点右边的人换；没点过就跟着现在操作的人（某个人的视角下默认是他自己）
    const [focus, setFocus] = useState<Seat | null>(null);
    useEffect(() => setFocus(null), [actor, viewer]);
    const seat = focus ?? (viewer !== "all" ? viewer : (actor ?? state.turn ?? state.turnOrder[0]));
    const me = view.players[seat];
    const placing = usePlacingFor(seat, actor);
    const doing = useActingFor(seat, actor);
    // 展示区、手牌里能点的牌（只看真实局面：视图里别人的手牌是背面）
    const picks = usePicks(state, seat, actor);
    // 有桌面上还点不了的决定（升级行动卡、保护点奖励……）：把"其他操作"打开
    const onTable: readonly string[] = [...TABLE_DECISIONS, "freeEnclosure", "takeFromDisplay"];
    const needList = actor !== null && state.pending.some((d) => d.seat === actor && !onTable.includes(d.kind));
    const color = playerColor(seat);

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
            <div className="da">
                <div className="da-main">
                    <section className="lp-panel da-public" aria-label="公共的">
                        <div className="da-display">
                            <DisplayRow view={view} seat={seat} names={names} pick={picks.display} />
                        </div>
                        <div className="da-assoc">
                            <h2 className="lp-h">协会和保护项目</h2>
                            <AssociationPanel view={view} names={names} scale={0.24} />
                        </div>
                        <div className="da-facts">
                            <BoardStrip view={view} names={names} />
                        </div>
                    </section>

                    <section className="lp-panel da-mine" style={{ "--who": color } as React.CSSProperties} aria-label={`${names[seat]}的动物园`}>
                        <div className="da-zoo">
                            <h2 className="lp-h">
                                <span style={{ color }}>{names[seat]}</span>的动物园
                                {seat !== actor && actor !== null && <small>现在是{names[actor]}操作；点右边的名字换着看</small>}
                            </h2>
                            <ZooTable state={state} view={view} seat={seat} actor={actor} color={color} />
                        </div>
                        <div className="da-side">
                            {placing ? (
                                <PlacePanel state={state} seat={seat} />
                            ) : (
                                <>
                                    {doing && <ActPanel state={state} />}
                                    <Tableau p={me} scale={0.22} />
                                </>
                            )}
                        </div>
                    </section>

                    <details className="da-dev" key={needList ? "need" : "free"} open={needList}>
                        <summary>其他操作（协会行动、手动结算和桌面上还点不了的决定在这里点）</summary>
                        <MovesPanel state={state} actor={actor} names={names} />
                    </details>
                </div>

                <aside className="da-aside">
                    <section className="lp-panel">
                        <h2 className="lp-h">
                            分数<small>到 100 触发结束</small>
                        </h2>
                        <Scores view={view} names={names} />
                    </section>
                    <section className="lp-panel">
                        <PlayerMini view={view} names={names} focus={seat} onPick={setFocus} />
                        {acting.length > 0 && <p className="lp-hint da-acting">要操作的：{acting.map((s) => names[s]).join("、")}</p>}
                    </section>
                    <LogPanel names={names} />
                </aside>
            </div>
            <HandDock p={me} name={names[seat]} color={color} pick={picks.hand} />
            <CardZoom />
            {ended && showResult && <ResultSheet result={state.result!} names={names} onClose={() => setShowResult(false)} />}
        </>
    );
}

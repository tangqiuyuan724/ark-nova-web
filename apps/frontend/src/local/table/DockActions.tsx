// 底部悬浮框的行动栏（12-17 13:18）：所有做决定的按钮都在这里，旁边是行动卡、X 标记（ActionStrip）。
//   - 好几个待决定：最上面一排按钮挑先做哪个（12-17 21:49，decisionFocus.ts）
//   - 正在做行动：行动面板（图标和强度、选项、确定、取消）。放建筑在单独的小窗里（PlaceWindow，12-17 18:07）
//   - 开局留牌："留下这 4 张"
//   - 协会板上没有能拿的大学、伙伴动物园：跳过
//   - 主行动做完、决定都答完了："结束回合"（手动结算还能先点，所以不自动结束）
//   - 撤销（12-17 13:25 从右边那栏挪过来）：一直在；撤不了时是灰的，鼠标停上去看原因。旁观的人没有。
//     有行动卡那一排时放在工具箱右边（12-17 13:36），没有时（开局留牌、等别人）放在这些按钮里
// 原来这些在页面顶上那条里（导览牌的位置），顶上那条挪到右边那栏以后都搬到这里。
import { validateMove, type GameState, type Seat } from "@ark/engine";
import type { ReactNode } from "react";

import { playerColor } from "../colors";
import { RULE_ERROR_TEXT } from "../labels";
import { send, undo, undoBlocked, useLocalGame } from "../localGame";
import { ActionStrip } from "./ActionStrip";
import { ActPanel, useActingFor } from "./ActPanel";
import { useAct } from "./actMode";
import { StagedEffects, useEffectStage } from "./effectStage";
import { boardPickSkip } from "./boardHot";
import { usePlacingFor } from "./PlacePanel";
import { blockedWhy, decisionBlocked, decisionShort, myDecisions, setFocus, useFocused, useLockedOut } from "./decisionFocus";

export interface DockActions {
    /** 行动栏里的东西；什么都没有是 null（悬浮框就不留这一栏） */
    node: ReactNode | null;
    /** 有要现在做的决定：悬浮框收着的话自己展开 */
    urgent: boolean;
}

export function useDockActions(state: GameState, actor: Seat | null, keepAction: ReactNode | null): DockActions {
    const auto = useLocalGame((s) => s.auto !== null);
    const undoWhy = useLocalGame(undoBlocked);
    const watching = useLocalGame((s) => s.online !== null && s.online.you === null);
    const me = actor ?? (-1 as Seat);
    // 工具箱（手动结算）、执着挑基础保护项目在单独的小窗里（ToolWindow、BaseProjectWindow），不放这里
    const toolkit = useAct((s) => s.mode?.kind === "toolkit" || (s.mode?.kind === "ability" && s.mode.dkind === "takeBaseProject"));
    // 放建筑时（赞助商牌带的建筑也是）行动面板先收起来，只看放建筑的小窗
    const placing = usePlacingFor(me, actor);
    // 选地图（M5-6-4）：地图、"用这张地图"都在上面那排里，行动面板没东西，不显示（12-18 12:08）
    const choosingMap = useAct((x) => x.mode?.kind === "decide" && (x.mode.dkind === "chooseMap" || x.mode.dkind === "draftPick"));
    const doing = useActingFor(me, actor) && !toolkit && !placing && !choosingMap;
    const focused = useFocused(state, actor);
    const skip = boardPickSkip(state, actor, focused?.id ?? null);
    // 好几个待决定：一排按钮挑先做哪个（12-17 21:49）
    // 双重标记的"再做一次"要等这次行动的决定全部结算完再展示，不在还没做完时提前挂出来
    const decisions = (watching || auto ? [] : myDecisions(state, actor)).filter(
        (d) => !(d.kind === "extraAction" && d.remaining !== undefined && decisionBlocked(state, d)),
    );
    const lockedOut = useLockedOut(state, actor);
    const switcher =
        decisions.length > 1 && actor !== null ? (
            <div className="hd-pending" role="group" aria-label="先做哪个">
                {decisions.map((d) => {
                    const on = d.id === focused?.id;
                    const why = blockedWhy(state, d) ?? (lockedOut(d) ? "先做完刚才那个带出来的" : undefined);
                    return (
                        <button
                            key={d.id}
                            className={`lp-btn${on ? " lp-btn-on" : " lp-btn-ghost"}`}
                            aria-pressed={on}
                            disabled={why !== undefined}
                            title={why}
                            onClick={() => setFocus(d.id)}
                        >
                            {decisionShort(d)}
                        </button>
                    );
                })}
            </div>
        ) : null;
    const endErr = actor !== null && !auto ? validateMove(state, actor, { t: "endTurn" }) : "not-your-turn";
    const canEnd = endErr === null;
    // 毒液没钱付（M4-5）：结束回合按钮还在，灰掉，鼠标放上去说为什么
    const venomStuck = endErr === "venom-unpaid";
    const strip = actor !== null && state.phase === "actions";

    // 赞助商摆着等点先后（M5-2）：这时面板就是那一排
    const stage = useEffectStage((x) => x.stage);
    const staged = stage !== null && actor !== null && stage.seat === actor ? stage : null;
    const panel = doing || staged !== null;
    const undoButton = watching ? null : (
        <button className="lp-btn hd-undo" onClick={undo} disabled={undoWhy !== null} title={undoWhy ?? "撤销刚走的一步"}>
            撤销
        </button>
    );
    const buttons = keepAction !== null || skip !== null || canEnd || venomStuck || (!strip && undoButton !== null);
    if (!panel && !buttons && !strip && !switcher) return { node: null, urgent: false };

    const color = actor !== null ? playerColor(actor) : undefined;
    return {
        urgent: panel || keepAction !== null || skip !== null || switcher !== null,
        node: (
            <>
                {(panel || buttons || switcher) && (
                    <div className="hd-decide" style={color ? ({ "--who": color } as React.CSSProperties) : undefined}>
                        {switcher}
                        {panel && <div className="lp-act">{staged ? <StagedEffects stage={staged} /> : <ActPanel state={state} />}</div>}
                        {buttons && (
                            <div className="hd-decide-btns">
                                {keepAction}
                                {skip !== null && actor !== null && (
                                    <button className="lp-btn" onClick={() => send(actor, skip.move)}>
                                        {skip.label}
                                    </button>
                                )}
                                {canEnd && actor !== null && (
                                    <button className="lp-btn lp-btn-main" onClick={() => send(actor, { t: "endTurn" })}>
                                        结束回合
                                    </button>
                                )}
                                {venomStuck && (
                                    <button className="lp-btn lp-btn-main" disabled title={RULE_ERROR_TEXT["venom-unpaid"]}>
                                        结束回合
                                    </button>
                                )}
                                {!strip && undoButton}
                            </div>
                        )}
                    </div>
                )}
                {strip && <ActionStrip state={state} actor={actor} extra={undoButton} />}
            </>
        ),
    };
}

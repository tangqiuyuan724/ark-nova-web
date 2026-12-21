// 桌面上方公共的一块（M2-4；M2-6 照 E 神的摆法重排位置，图案还是原来的）：
//   左边：保护点轨在上；中间 6 格展示区；每格下面是对着它的那一段声望轨
//         （第 1 格对 0~1，第 2 格对 2~3……第 6 格对 13~15）
//   右边：上面一行是打出来的保护项目（盾牌开头，至少留 2 个空位）；中间协会板；
//         下面一行是基础保护项目。项目牌缩成一条：左边大图标、右边三档（要求、标记位、奖励）
// 牌的大小跟着板子的宽度算（量板子有多宽，6 格 / 3 张平分），所以窗口宽窄都铺满。
import { HIDDEN, reputationRange, type GameState, type Seat } from "@ark/engine";
import { useEffect, useMemo, useRef, useState } from "react";

import { playerColor } from "../colors";
import type { Names } from "../describe";
import { useLocalGame } from "../localGame";
import { CardThumb } from "../TablePanels";
import { useNewKeys } from "./anim";
import { AssocBoard } from "./AssocBoard";
import { useBoardHot } from "./boardHot";
import { Ico } from "./Icon";
import type { CardPick } from "./picks";
import { CUBE_SPRITE, SpriteImg } from "./sprites";
import { ConservationTrack, RepSegment } from "./Tracks";

/** 量一个元素的宽度（窗口变了跟着变） */
function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
    const ref = useRef<T>(null);
    const [w, setW] = useState(0);
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const ro = new ResizeObserver(() => setW(el.clientWidth));
        ro.observe(el);
        setW(el.clientWidth);
        return () => ro.disconnect();
    }, []);
    return [ref, w];
}

export function PublicBoard({
    state,
    view,
    seat,
    actor,
    names,
    displayPick,
}: {
    state: GameState;
    view: GameState;
    seat: Seat;
    actor: Seat | null;
    names: Names;
    displayPick: (slot: number) => CardPick | null;
}) {
    const hot = useBoardHot(state, actor);
    // 谁捐的（引擎只记次数；从走过的每一步里找"捐赠"事件，按顺序放各人的方块）
    const steps = useLocalGame((s) => s.steps);
    const donors = useMemo(() => steps.flatMap((st) => st.events.flatMap((e) => (e.type === "donated" ? [e.seat] : []))), [steps]);
    const b = view.board;
    const range = reputationRange(view, seat);
    const displayKeys = b.display.map((c, i) => (c && c !== HIDDEN ? `${i}:${c}` : ""));
    const freshDisplay = useNewKeys(displayKeys.filter(Boolean));
    const markKeys = (b.marks ?? []).map((mk) => `${mk.card}:${mk.seat}`);
    const freshMarks = useNewKeys(markKeys);

    // 牌的缩放：展示区 6 格平分左板的宽；项目 3 张（加一个盾牌）平分右板的宽
    const [leftRef, lw] = useWidth<HTMLDivElement>();
    const [rightRef, rw] = useWidth<HTMLDivElement>();
    // 左板：内宽（去掉面板左右各 16 的边距）6 格平分（间隔 6），每格再去掉左右各 3 的内边距
    const cardScale = lw > 0 ? Math.max(0.2, ((lw - 2 * 16 - 5 * 6) / 6 - 8) / 375) : 0.3;
    // 右板：内宽（clientWidth 去掉面板左右各 16 的边距）= 盾牌（110/375 张牌宽，加 4px 边）+ 3 张 + 3 个间隔，再留 4px 余量
    const projScale = rw > 0 ? Math.max(0.3, (rw - 2 * 16 - 3 * 8 - 4 - 4) / (3 + 110 / 375) / 375) : 0.45;

    return (
        <section className="pbx" aria-label="公共的">
            <div className="lp-panel pbx-board pbx-left" ref={leftRef} style={{ "--arkNovaZooCardScale": cardScale } as React.CSSProperties}>
                <ConservationTrack view={view} names={names} hot={hot.cons} />
                <div className="pbx-slots" aria-label="展示区">
                    {b.display.map((c, i) => (
                        <div key={i} className={`lp-slot${i < range ? " in" : ""}`} style={{ "--who": playerColor(seat) } as React.CSSProperties}>
                            <span className="lp-slot-no">{i + 1}</span>
                            {/* 标示（海洋世界，M7-2）：牌上放着谁的标记 */}
                            {b.marks
                                ?.filter((mk) => mk.card === c)
                                .map((mk) => (
                                    <span
                                        key={mk.seat}
                                        className={`pbx-mark${freshMarks.has(`${mk.card}:${mk.seat}`) ? " anim-pop" : ""}`}
                                        style={{ background: playerColor(mk.seat) }}
                                        title={`${names[mk.seat]}标示了这张`}
                                    />
                                ))}
                            {/* 开局大家留牌的时候展示区还没翻开（视图里是背面）：先什么都不放，留完牌翻开了再显示 */}
                            {c === null ? (
                                <div className="lp-card-empty pbx-empty">空</div>
                            ) : c === HIDDEN ? null : (
                                <div key={c} className={freshDisplay.has(`${i}:${c}`) ? "anim-card-in" : undefined}>
                                    <CardThumb id={c} pick={displayPick(i)} />
                                </div>
                            )}
                            <RepSegment view={view} slot={i} names={names} />
                        </div>
                    ))}
                </div>
            </div>

            <div className="lp-panel pbx-board pbx-right" ref={rightRef} style={{ "--arkNovaZooCardScale": projScale } as React.CSSProperties}>
                <ProjectRow kind="played" projects={b.projects} names={names} hot={hot.project} />
                <AssocBoard view={view} names={names} hot={hot.assoc} donors={donors} />
                <ProjectRow kind="base" projects={b.baseProjects} names={names} hot={hot.project} />
            </div>
        </section>
    );
}

// ---------- 保护项目：一行（盾牌 + 缩成一条的项目牌） ----------

type ProjectOnBoard = GameState["board"]["projects"][number];

function ProjectRow({
    kind,
    projects,
    names,
    hot,
}: {
    kind: "played" | "base";
    projects: readonly ProjectOnBoard[];
    names: Names;
    hot: (card: string) => CardPick | null;
}) {
    // 打出来的项目：至少留 2 个空位（实物板上就是两格）
    const empty = kind === "played" ? Math.max(0, 2 - projects.length) : 0;
    const freshProjects = useNewKeys(projects.map((p) => p.card));
    const tokenKeys = projects.flatMap((p) => p.tokens.map((t, i) => (t !== null && t !== "blocked" ? `${p.card}:${i}:${t}` : "")).filter(Boolean));
    const freshTokens = useNewKeys(tokenKeys);
    return (
        <div className={`pj-row ${kind}`} aria-label={kind === "played" ? "打出的保护项目" : "基础保护项目"}>
            <span className="pj-shield" title={kind === "played" ? "打出的保护项目" : "基础保护项目"}>
                <Ico name="conservation" size={34} />
            </span>
            {projects.map((p) => (
                <figure key={p.card} className={`pj-tile pj-compact${freshProjects.has(p.card) ? " anim-card-in" : ""}`}>
                    <CardThumb id={p.card} pick={hot(p.card)} />
                    <ol className="pj-tokens" aria-label="三档">
                        {p.tokens.map((t, i) => (
                            <li key={i} title={t === null ? `第 ${i + 1} 档空着` : t === "blocked" ? "2 人局挡住了" : `${names[t]}支持了第 ${i + 1} 档`}>
                                {t === null ? null : t === "blocked" ? (
                                    <span className="pj-blocked" />
                                ) : (
                                    <span className={freshTokens.has(`${p.card}:${i}:${t}`) ? "anim-pop" : undefined} style={{ display: "inline-flex" }}>
                                        <SpriteImg sheet={CUBE_SPRITE} index={t} size={22} />
                                    </span>
                                )}
                            </li>
                        ))}
                    </ol>
                </figure>
            ))}
            {Array.from({ length: empty }, (_, i) => (
                <span key={`e${i}`} className="pj-tile pj-empty" />
            ))}
        </div>
    );
}

// 桌面上方公共的一块（M2-4）：
//   左：声望轨 + 展示区（每格上面对着那一段声望）、保护点轨（圆柱、奖励板块）、休息轨和牌库
//   右：协会板（伙伴动物园、大学、工人、捐赠，能点的描边）、保护项目（牌下面是三档的标记）
import { type GameState, type Seat } from "@ark/engine";

import { playerColor } from "../colors";
import type { Names } from "../describe";
import { send } from "../localGame";
import { CardThumb, DisplayRow } from "../TablePanels";
import { AssocBoard } from "./AssocBoard";
import { boardPickDecision } from "./assocMode";
import { boardPickSkip, useBoardHot } from "./boardHot";
import type { CardPick } from "./picks";
import { BreakTrack, ConservationTrack } from "./Tracks";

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
    const b = view.board;
    const pick = boardPickDecision(state, actor);
    const skip = boardPickSkip(state, actor);
    const tile = actor !== null ? state.pending.find((d) => d.seat === actor && d.kind === "conservationTile") : undefined;
    const projects = [...b.projects.map((p) => ({ p, base: false })), ...b.baseProjects.map((p) => ({ p, base: true }))];

    return (
        <section className="lp-panel pb" aria-label="公共的">
            <div className="pb-left">
                <DisplayRow view={view} seat={seat} names={names} pick={displayPick} track />
                <div className="pb-cons">
                    <h3 className="tb-h3">
                        保护点轨<small>5、8 格：拿旁边一块板块或者 5 元；第一次有人到 10，所有人弃一张终局计分卡</small>
                    </h3>
                    <ConservationTrack view={view} names={names} hot={hot.cons} />
                    {tile?.kind === "conservationTile" && <p className="pb-ask">保护点 {tile.space} 格：点旁边的一块板块，或者点下面印着的 5 元</p>}
                </div>
                <div className="pb-foot">
                    <BreakTrack view={view} names={names} />
                    <span className="pb-pile">
                        牌库 <b className="lp-num">{b.deck.length}</b> 张
                    </span>
                    <span className="pb-pile">
                        弃牌堆 <b className="lp-num">{b.discard.length}</b> 张
                    </span>
                </div>
            </div>

            <div className="pb-right">
                <h2 className="lp-h">
                    协会板<small>下面一排是保护项目，牌下面三格是三档，圆点是谁支持了</small>
                </h2>
                <AssocBoard view={view} names={names} hot={hot.assoc} />
                {pick && (
                    <p className="pb-ask">
                        {pick.kind === "takePartnerZoo" ? "奖励：在协会板上点一个伙伴动物园" : "奖励：在协会板上点一所大学"}
                        {skip && (
                            <button className="lp-btn" onClick={() => actor !== null && send(actor, skip.move)}>
                                {skip.label}
                            </button>
                        )}
                    </p>
                )}
                <div className="pb-projects">
                    {projects.map(({ p, base }) => (
                        <figure key={p.card} className="pb-project">
                            <CardThumb id={p.card} pick={hot.project(p.card)} />
                            <ol className="lp-tokens" aria-label="三档">
                                {p.tokens.map((t, i) => (
                                    <li key={i} title={t === null ? `第 ${i + 1} 档空着` : t === "blocked" ? "2 人局挡住了" : `${names[t]}支持了第 ${i + 1} 档`}>
                                        {t === null ? "" : t === "blocked" ? "挡" : <span className="lp-dot" style={{ background: playerColor(t) }} />}
                                    </li>
                                ))}
                            </ol>
                            {base && <figcaption>基础项目</figcaption>}
                        </figure>
                    ))}
                </div>
            </div>
        </section>
    );
}

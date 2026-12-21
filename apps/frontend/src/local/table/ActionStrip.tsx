// 操作的人的五张行动卡（图标 + 强度，能点的叶绿边、正在用的黄边、II 面紫色底）、X 标记 − n +、X 标记行动、工具箱。
// 原来在顶上那条里（M2-6），12-17 13:10 你说挪到底部悬浮框：放在名字那一栏的左边，单独一栏。
import { boostablePlayedCount, overtimeTasks, validateMove, zooMap, type ActionType, type AssociationTaskType, type GameState, type KeptTile, type Move, type Seat } from "@ark/engine";
import type { ReactNode } from "react";

import { playerColor } from "../colors";
import { variantName } from "../actionArt";
import { ACTION_LABEL, BONUS_TILE_IMG, BONUS_TILE_LABEL } from "../labels";
import { send } from "../localGame";

const TASK_SHORT: Record<AssociationTaskType, string> = { reputation: "声望", partnerZoo: "伙伴动物园", university: "大学", project: "保护项目" };
const KEPT_SHORT: Record<KeptTile, string> = {
    ignore3: "忽略3条件",
    baseIcon: "基础项目+1",
    overtime: "加班",
    sponsorMoney: "钱赞",
};
import { toggleHarbor, useHarbor } from "./actMode";
import { useBump, useFlipRow } from "./anim";
import { useCardControls } from "./cardControls";
import { ACTION_ICON, CardTokens, Ico, VariantBadge } from "./Icon";

function StripStrength({ value, boosted }: { value: number; boosted: boolean }) {
    const tick = useBump(value);
    return (
        <b key={tick} className={`lp-num${boosted ? " as-boost" : ""}${tick > 0 ? " anim-bump" : ""}`}>
            {value}
        </b>
    );
}

/** 操作的人的五张行动卡、X 标记、X 标记行动、工具箱 */
/** extra：跟在工具箱右边的（撤销，12-17 13:36） */
export function ActionStrip({ state, actor, extra }: { state: GameState; actor: Seat | null; extra?: ReactNode }) {
    const c = useCardControls(state, actor, actor);
    const harborOn = useHarbor((s) => s.seat) === actor;
    const slotOrder = actor !== null && state.phase === "actions" ? state.players[actor].actionSlots.map((s) => s.type) : [];
    const flip = useFlipRow<HTMLButtonElement>(slotOrder);
    if (c === null || actor === null || state.phase !== "actions") return null;
    const p = state.players[actor];
    const slots = p.actionSlots;
    // 商业港口（地图 4，M5-6）：连上了、这回合没用过、有手牌才能点
    const hasHarbor = zooMap(p.map).harbor !== undefined;
    const canHarbor = p.hand.some((card) => validateMove(state, actor, { t: "harbor", card }) === null);
    const kept = p.keptTiles ?? [];
    const boostLeft = boostablePlayedCount(state, actor);
    const boostErr = boostLeft > 0 ? validateMove(state, actor, { t: "boostAnimal" }) : null;
    return (
        <div className="as-wrap">
            <nav className="as" aria-label="行动卡" style={{ "--who": playerColor(actor) } as React.CSSProperties}>
            {slots.map((s) => {
                const t: ActionType = s.type;
                const ready = c.ready(t);
                const used = flip.usedKey === t;
                return (
                    <button
                        key={t}
                        ref={flip.setRef(t)}
                        className={`as-card${s.upgraded ? " up" : ""}${ready ? " ready" : ""}${ready && c.xMode ? " x" : ""}${c.on === t ? " on" : ""}${used ? " anim-card-used" : ""}`}
                        disabled={!ready}
                        onClick={() => c.click(t)}
                        title={`${variantName(t, s.variant) ?? ACTION_LABEL[t]}${s.upgraded ? " II" : " I"}，强度 ${c.strength(t)}`}
                        aria-pressed={c.on === t}
                    >
                        <Ico name={ACTION_ICON[t]} size={24} />
                        <VariantBadge type={t} variant={s.variant} upgraded={s.upgraded} size={22} />
                        <StripStrength value={c.strength(t)} boosted={c.boosted(t)} />
                        <CardTokens c={s} />
                    </button>
                );
            })}
            <span className={`as-x${c.canSetX ? "" : " off"}`} title="这次花几个 X 标记（加在用的那张卡的强度上）">
                <button className="lp-btn" onClick={() => c.setX(c.x - 1)} disabled={!c.canSetX || c.x === 0} aria-label="少花一个 X 标记">
                    −
                </button>
                <Ico name="xtoken" size={22} title={`花 ${c.x} 个，手上 ${c.maxX} 个`} />
                <b className="as-xn lp-num">{c.x}</b>
                <button className="lp-btn" onClick={() => c.setX(c.x + 1)} disabled={!c.canSetX || c.x >= c.maxX} aria-label="多花一个 X 标记">
                    +
                </button>
                <small className="as-have">/{c.maxX}</small>
            </span>
            <button className={`lp-btn as-xact${c.xMode ? " lp-btn-on" : ""}`} onClick={c.toggleX} disabled={!c.canX && !c.xMode} title="X 标记行动：一张卡挪到 1 号位，拿 1 个 X 标记">
                <Ico name="xtoken" size={18} />
                +1
            </button>
            {hasHarbor && (
                <button
                    className={`lp-btn${harborOn ? " lp-btn-on" : ""}`}
                    onClick={() => toggleHarbor(actor)}
                    disabled={!canHarbor && !harborOn}
                    title={state.harborUsed ? "这回合用过港口了" : canHarbor ? "商业港口：弃 1 张手牌换 3 元（每回合 1 次）" : "港口还没连上"}
                >
                    港口
                </button>
            )}
            {/* 留着的奖励板块（海洋世界，M7-4）：加班（收回哪项任务上的工人）、付钱打赞助商 */}
            {(p.keptTiles ?? []).includes("overtime") &&
                overtimeTasks(p).map((task) => {
                    const move: Move = { t: "tile", tile: "overtime", task };
                    return (
                        <button key={task} className="lp-btn" disabled={validateMove(state, actor, move) !== null} onClick={() => send(actor, move)} title="加班：收回协会板上的 1 个工人（用一次）">
                            加班·{TASK_SHORT[task]}
                        </button>
                    );
                })}
            {(p.keptTiles ?? []).includes("sponsorMoney") && (
                <button
                    className="lp-btn"
                    disabled={validateMove(state, actor, { t: "tile", tile: "sponsorMoney" }) !== null}
                    onClick={() => send(actor, { t: "tile", tile: "sponsorMoney" })}
                    title="付钱打赞助商：从手牌打一张，付等级那么多钱（用一次）"
                >
                    付钱打赞助商
                </button>
            )}
            {boostLeft > 0 && (
                <button
                    className="lp-btn lp-btn-main"
                    disabled={boostErr !== null}
                    onClick={() => send(actor, { t: "boostAnimal" })}
                    title={boostErr !== null ? "钱不够多付 2 元" : "动物 -2C II：立即付 2 元换 1 吸引力（每只动物限一次）"}
                >
                    <Ico name="money" size={16} n="-2" /> → <Ico name="appeal" size={16} n="+1" />
                    {boostLeft > 1 ? ` ×${boostLeft}` : ""}
                </button>
            )}
            {c.canTool && (
                <button className="lp-btn" onClick={c.openTool} title="手动结算工具箱">
                    工具箱
                </button>
            )}
            {extra}
            </nav>
            {kept.length > 0 && (
                <div className="as-kept" aria-label="已拿到的板块">
                    {kept.map((tile, i) => (
                        <span key={`${tile}-${i}`} className="as-kept-tile" title={BONUS_TILE_LABEL[tile]}>
                            <img src={`/img/project-bonuses/${BONUS_TILE_IMG[tile]}.webp`} alt="" />
                            <span>{KEPT_SHORT[tile]}</span>
                        </span>
                    ))}
                </div>
            )}
        </div>
    );
}

// 行动卡怎么点（地图下面的五张、顶上那一排共用，M2-6）：
//  - 还没做主行动：点一张开始那个行动（建造走 placeMode，别的走 actMode）
//  - X 标记行动：先按 X 按钮，再点一张卡挪到 1 号位
//  - 决定、工具箱要点卡（升级、倍数标记）：点一张就答
// X 标记数：正在做的行动里用的；还没开始行动时先调好的（preX，开始时带进去）
import { isUpgraded, strengthOf, validateMainAction, validateMove, type ActionType, type GameState, type Seat } from "@ark/engine";

import { send } from "../localGame";
import { clearAct, openToolkit, setActX, setPreX, setSub, startAction, startXToken, useAct } from "./actMode";
import { cardMoveFor } from "./decideMode";
import { setX as setBuildX, startBuild, usePlace } from "./placeMode";

export interface CardControls {
    ready: (t: ActionType) => boolean;
    click: (t: ActionType) => void;
    /** 正在用的那张 */
    on: ActionType | null;
    /** X 标记行动中（能点的卡换黄色） */
    xMode: boolean;
    /** 能不能做 X 标记行动 */
    canX: boolean;
    toggleX: () => void;
    /** 现在花几个 X 标记、最多几个、能不能调 */
    x: number;
    maxX: number;
    canSetX: boolean;
    setX: (x: number) => void;
    /** 这张卡现在的强度（算上花的 X：没开始行动时每张都算，开始了只算正在用的那张） */
    strength: (t: ActionType) => number;
    /** 这张卡的强度里算上了 X 标记（数字换颜色提醒） */
    boosted: (t: ActionType) => boolean;
    upgraded: (t: ActionType) => boolean;
    canTool: boolean;
    openTool: () => void;
}

export function useCardControls(state: GameState, seat: Seat | null, actor: Seat | null): CardControls | null {
    const place = usePlace((s) => s.mode);
    const act = useAct((s) => s.mode);
    const preX = useAct((s) => s.preX);
    if (seat === null || actor !== seat) return null;
    const active = place !== null && place.seat === seat ? place : null;
    const acting = act !== null && act.seat === seat ? act : null;
    const canMain = validateMainAction(state, seat, 0) === null;
    const xMode = acting?.kind === "xtoken";
    const cardDecide = acting && cardMoveFor(acting, "cards") !== null ? acting : null;

    const on: ActionType | null =
        active?.kind === "build"
            ? "build"
            : acting && (acting.kind === "animals" || acting.kind === "cards" || acting.kind === "sponsors" || acting.kind === "association")
              ? acting.kind
              : null;

    // 现在的 X：建造模式、行动模式里的；都不在就是先调好的
    const modeX = active?.kind === "build" ? active.x : acting && "x" in acting && on !== null ? acting.x : null;
    const x = modeX ?? preX;
    const canSetX = canMain && !xMode && cardDecide === null && (on !== null || (acting === null && active === null));

    return {
        ready: (t) => {
            if (cardDecide && !active) {
                const mv = cardMoveFor(cardDecide, t);
                return mv !== null && validateMove(state, seat, mv) === null;
            }
            if (!canMain || active) return false;
            if (xMode) return validateMove(state, seat, { t: "xToken", card: t }) === null;
            return acting === null;
        },
        click: (t) => {
            if (cardDecide) {
                const mv = cardMoveFor(cardDecide, t);
                if (mv && send(seat, mv) && cardDecide.kind === "toolkit") setSub(null);
                return;
            }
            if (xMode) {
                if (send(seat, { t: "xToken", card: t })) clearAct();
                return;
            }
            if (t === "build") startBuild(seat);
            else startAction(seat, t);
        },
        on,
        xMode,
        canX: canMain && validateMove(state, seat, { t: "xToken", card: "cards" }) === null,
        toggleX: () => (xMode ? clearAct() : acting === null && active === null ? startXToken(seat) : undefined),
        x,
        maxX: state.players[seat].xTokens,
        canSetX,
        setX: (n) => {
            const v = Math.max(0, Math.min(n, state.players[seat].xTokens));
            if (active?.kind === "build") setBuildX(v);
            else if (modeX !== null) setActX(v);
            else setPreX(v);
        },
        // 先调好的 X（还没开始行动）每张卡都加上；开始了只加在正在用的那张
        strength: (t) => strengthOf(state, seat, t, t === on || (on === null && canSetX) ? x : 0),
        boosted: (t) => x > 0 && (t === on || (on === null && canSetX)),
        upgraded: (t) => isUpgraded(state, seat, t),
        canTool: state.phase === "actions" && state.turn === seat && acting === null && active === null,
        openTool: () => openToolkit(seat),
    };
}

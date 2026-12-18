// 公共版图上哪些东西现在能点、点了做什么（M2-4）：
//  - 做协会行动时：协会板上的任务、捐赠格；协会板上的项目牌
//  - 奖励板块"拿一所大学 / 一个伙伴动物园"的决定：协会板上能拿的
//  - 保护点 5、8 格"拿板块还是拿 5 元"的决定：保护点轨上的板块和 5 元
// 只有桌面上正在操作的人能点。
import { donationCost, validateMove, type ContinentTag, type GameState, type Move, type Seat, type UniversityId } from "@ark/engine";
import { useMemo } from "react";

import { CONTINENT_LABEL, UNIVERSITY_LABEL } from "../labels";
import { send } from "../localGame";
import { useAct } from "./actMode";
import { useFocused } from "./decisionFocus";
import type { AssocHot, Hot } from "./AssocBoard";
import { answerDonate, askingDonate, doTask, pickProject, projectCardCheck, takeUniMove, takeZooMove, taskState } from "./assocMode";
import type { CardPick } from "./picks";
import type { ConservationHot } from "./Tracks";

export interface BoardHot {
    assoc: AssocHot;
    cons: ConservationHot;
    /** 协会板上的项目牌 */
    project: (card: string) => CardPick | null;
}

const NONE: BoardHot = { assoc: {}, cons: {}, project: () => null };

export function useBoardHot(state: GameState, actor: Seat | null): BoardHot {
    const act = useAct((s) => s.mode);
    // 好几个待决定时只亮正在做的那个（12-17 21:49，decisionFocus.ts）
    const focus = useFocused(state, actor)?.id ?? null;
    return useMemo(() => {
        if (actor === null) return NONE;
        const m = act && act.seat === actor ? act : null;

        // 做协会行动：点了就做（12-17）。II 面接着做的时候只亮还能做的；都做不了了，亮捐赠格问捐不捐
        if (m?.kind === "association") {
            const asking = askingDonate(state, m);
            const hotOf = (t: Parameters<typeof taskState>[2], title: string): Hot | null => {
                if (m.askDonate) return null;
                const st = taskState(state, m, t);
                if (st.err !== null) return null;
                return { on: false, title, onClick: () => doTask(state, t) };
            };
            return {
                assoc: {
                    section: (t) =>
                        t === "reputation"
                            ? hotOf({ task: "reputation" }, "声望 +2（任务强度 2）")
                            : null /* 保护项目点项目牌，不点这一栏 */,
                    zoo: (c) => hotOf({ task: "partnerZoo", continent: c }, `伙伴动物园：${CONTINENT_LABEL[c]}（任务强度 3）`),
                    uni: (u) => hotOf({ task: "university", university: u }, `${UNIVERSITY_LABEL[u]}（任务强度 4）`),
                    donate: asking ? { on: false, title: `捐 1 次：${donationCost(state, m.seat)} 元，+1 保护点`, onClick: () => answerDonate(true) } : null,
                },
                cons: {},
                project: (card) => {
                    const on = m.draft?.card === card && m.draft.from === "board";
                    if (!on && projectCardCheck(state, m, card, "board") !== null) return null;
                    return { ready: true, on, badge: on ? "支持这张" : "能支持", onClick: () => pickProject(state, card, "board") };
                },
            };
        }

        // 奖励板块：拿一所大学 / 一个伙伴动物园
        // 回答别的决定、开着工具箱的时候也能点（不冲突）
        const free = m === null || m.kind === "decide" || m.kind === "toolkit";
        const pick = free ? focusedBoardPick(state, actor, focus) : null;
        if (pick) {
            const tryHot = (move: Move, title: string): Hot | null => (validateMove(state, actor, move) === null ? { title, onClick: () => void send(actor, move) } : null);
            return {
                ...NONE,
                assoc:
                    pick.kind === "takePartnerZoo"
                        ? { zoo: (c: ContinentTag) => tryHot(takeZooMove(pick.id, c), `拿伙伴动物园：${CONTINENT_LABEL[c]}`) }
                        : { uni: (u: UniversityId) => tryHot(takeUniMove(pick.id, u), `拿${UNIVERSITY_LABEL[u]}`) },
            };
        }

        // 保护点 5、8 格：拿板块还是 5 元
        const tile = free ? state.pending.find((d) => d.seat === actor && d.kind === "conservationTile" && d.id === focus) : undefined;
        if (tile?.kind === "conservationTile") {
            const move = (t: number | null): Move => ({ t: "decide", id: tile.id, choice: { kind: "conservationTile", tile: t } });
            return {
                ...NONE,
                cons: {
                    tile: (space, i) => (space === tile.space ? { title: "拿这块", onClick: () => void send(actor, move(i)) } : null),
                    money: (space) => (space === tile.space ? { title: "拿 5 元", onClick: () => void send(actor, move(null)) } : null),
                },
            };
        }
        return NONE;
    }, [state, actor, act, focus]);
}

/** 拿大学 / 伙伴动物园的决定里，板上一个都拿不了时的"跳过" */
/** 正在做的那个是"拿大学 / 伙伴动物园"就是它 */
function focusedBoardPick(state: GameState, actor: Seat | null, focus: string | null) {
    const d = state.pending.find((x) => x.seat === actor && x.id === focus);
    return d && (d.kind === "takeUniversity" || d.kind === "takePartnerZoo") ? { id: d.id, kind: d.kind } : null;
}

export function boardPickSkip(state: GameState, actor: Seat | null, focus: string | null): { move: Move; label: string } | null {
    const pick = focusedBoardPick(state, actor, focus);
    if (!pick || actor === null) return null;
    const move = pick.kind === "takePartnerZoo" ? takeZooMove(pick.id, null) : takeUniMove(pick.id, null);
    if (validateMove(state, actor, move) !== null) return null;
    return { move, label: pick.kind === "takePartnerZoo" ? "板上没有你能拿的伙伴动物园，跳过" : "板上没有你能拿的大学，跳过" };
}

/** 板上能拿的东西的提示（导览牌下面的小字用不上，面板里写） */
export const boardPickWhat = (kind: "takeUniversity" | "takePartnerZoo") => (kind === "takePartnerZoo" ? "在协会板上点一个伙伴动物园" : "在协会板上点一所大学");

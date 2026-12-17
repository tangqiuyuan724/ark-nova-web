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
import type { AssocHot, Hot } from "./AssocBoard";
import { assocUpgraded, boardPickDecision, pickProject, projectCardCheck, setDonate, takeUniMove, takeZooMove, taskState, toggleTask } from "./assocMode";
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
    return useMemo(() => {
        if (actor === null) return NONE;
        const m = act && act.seat === actor ? act : null;

        // 做协会行动
        if (m?.kind === "association") {
            const hotOf = (t: Parameters<typeof taskState>[2], title: string): Hot | null => {
                const st = taskState(state, m, t);
                if (!st.on && st.err !== null) return null;
                return { on: st.on, title: st.on ? `${title}（再点取消）` : title, onClick: () => toggleTask(state, t) };
            };
            const upgraded = assocUpgraded(state, actor);
            // 捐不捐：II 面、钱够（这次至少要做 1 项任务，确定时再查）
            const donateOk = upgraded && (m.donate || state.players[actor].money >= donationCost(state));
            return {
                assoc: {
                    section: (t) =>
                        t === "reputation"
                            ? hotOf({ task: "reputation" }, "声望 +2（任务强度 2）")
                            : null /* 保护项目点项目牌，不点这一栏 */,
                    zoo: (c) => hotOf({ task: "partnerZoo", continent: c }, `伙伴动物园：${CONTINENT_LABEL[c]}（任务强度 3）`),
                    uni: (u) => hotOf({ task: "university", university: u }, `${UNIVERSITY_LABEL[u]}（任务强度 4）`),
                    donate: donateOk
                        ? { on: m.donate, title: m.donate ? "这次捐 1 次（再点取消）" : `捐 1 次：${donationCost(state)} 元，+1 保护点`, onClick: () => setDonate(!m.donate) }
                        : null,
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
        const pick = free ? boardPickDecision(state, actor) : null;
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
        const tile = free ? state.pending.find((d) => d.seat === actor && d.kind === "conservationTile") : undefined;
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
    }, [state, actor, act]);
}

/** 拿大学 / 伙伴动物园的决定里，板上一个都拿不了时的"跳过" */
export function boardPickSkip(state: GameState, actor: Seat | null): { move: Move; label: string } | null {
    const pick = boardPickDecision(state, actor);
    if (!pick || actor === null) return null;
    const move = pick.kind === "takePartnerZoo" ? takeZooMove(pick.id, null) : takeUniMove(pick.id, null);
    if (validateMove(state, actor, move) !== null) return null;
    return { move, label: pick.kind === "takePartnerZoo" ? "板上没有你能拿的伙伴动物园，跳过" : "板上没有你能拿的大学，跳过" };
}

/** 板上能拿的东西的提示（导览牌下面的小字用不上，面板里写） */
export const boardPickWhat = (kind: "takeUniversity" | "takePartnerZoo") => (kind === "takePartnerZoo" ? "在协会板上点一个伙伴动物园" : "在协会板上点一所大学");

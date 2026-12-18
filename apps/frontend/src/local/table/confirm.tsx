// 从牌库盲抽之前先问一句（12-17 13:46）：抽出来的牌大家都没见过，抽了就撤销不了。
// 弃终局计分卡之前也问一句（12-17 22:13）：弃了不能撤销。让保护点第一次到 10 的那一步也问（12-18 13:17）：大家都要马上弃。
// 卡牌行动抽牌、接着抽、地图奖励"抽 1 张"、工具箱里抽牌（刨挖也是在工具箱里弃 1 张再抽 1 张）都走这里。
//
// 怎么知道一条指令会不会从牌库抽：在现在的局面上试着走一下，看引擎报的事件里有没有"抽了牌"。
// 联机时手上只有自己的视图（牌库是一堆背面），照样能试：抽出来的是背面，张数是对的。
import { applyMove, HOLLYWOOD_KEYWORD, MARINE_UNIVERSITIES, validateMove, type GameState, type Move, type Seat, type UniversityId } from "@ark/engine";
import { useEffect, useRef } from "react";
import { create } from "zustand";

import { UNIVERSITY_LABEL } from "../labels";
import { send, setSendGuard, useLocalGame } from "../localGame";

interface Ask {
    /** 框里写的那句 */
    text: React.ReactNode;
    /** 确认按钮上的字 */
    ok: string;
    run: () => void;
}

const useConfirm = create<{ ask: Ask | null }>(() => ({ ask: null }));

type LookFrom = "deck" | "discard" | "finalScoring";

/** 推销团队（282）、世界动物园协会特别任务（227）翻牌时的关键词（engine 的 promo.ts、waza.ts） */
const PROMOTION_KEYWORD = "PROMOTION_TEAM";
const WAZA_KEYWORD = "WAZA";
/** 海洋世界的新大学（M7-4）：从牌库顶一张张翻，拿第一张带那种动物图标的，别的按顺序放到牌库底 */
const MARINE_UNIVERSITY_KEYWORD = "MARINE_UNIVERSITY";

/** 从牌库顶一张张翻、翻到要的那张为止的（好莱坞山、推销团队、世界动物园协会特别任务）：翻几张事先不知道 */
type Until = { keyword: string; size?: "small" | "large"; university?: UniversityId };

/**
 * 这条指令会从牌库盲抽几张、翻开几张（狩猎、洞察力 12-18 00:41；食腐从弃牌堆抽、抵抗抽终局计分卡 12-18 11:43）；
 * 走不了、都没有是 0。from：翻开的是哪一叠。reach10：会让保护点第一次到 10、大家都要弃终局计分卡（12-18 13:17）
 */
export function deckReveals(state: GameState, seat: Seat, move: Move): { draws: number; looks: number; from: LookFrom; until?: Until; reach10?: boolean } {
    if (validateMove(state, seat, move) !== null) return { draws: 0, looks: 0, from: "deck" };
    try {
        const r = applyMove(state, seat, move);
        let draws = 0;
        let looks = 0;
        let from: LookFrom = "deck";
        let until: Until | undefined;
        const reach10 = r.events.some((e) => e.type === "conservation10");
        for (const e of r.events) {
            if (e.type === "drewCards" && e.seat === seat) draws += e.cards.length;
            if (e.type === "lookedAtCards" && e.seat === seat) {
                if (e.keyword === MARINE_UNIVERSITY_KEYWORD) {
                    // 翻几张事先不知道（联机时牌库是背面，试走会一直翻到底），不报张数
                    const university = r.state.players[seat].universities.find((u) => (MARINE_UNIVERSITIES as readonly string[]).includes(u));
                    until = { keyword: e.keyword, university };
                    continue;
                }
                if (e.keyword === HOLLYWOOD_KEYWORD || e.keyword === PROMOTION_KEYWORD || e.keyword === WAZA_KEYWORD) {
                    until = { keyword: e.keyword, size: r.state.players[seat].wazaSize };
                    continue;
                }
                looks += e.cards.length;
                from = e.from;
            }
        }
        if (until) return { draws: 0, looks: 0, from, until, reach10 };
        return { draws, looks, from, reach10 };
    } catch {
        return { draws: 0, looks: 0, from: "deck" };
    }
}
export const blindDraws = (state: GameState, seat: Seat, move: Move) => deckReveals(state, seat, move).draws;

const UNTIL_TEXT = (u: Until): string =>
    u.keyword === MARINE_UNIVERSITY_KEYWORD
        ? `拿${u.university ? UNIVERSITY_LABEL[u.university] : "新大学"}要从牌库顶一张张翻，拿第一张带这种动物图标的牌，别的按顺序放到牌库底`
        : u.keyword === PROMOTION_KEYWORD
        ? "推销团队要从牌库顶一张张翻，拿第一张人物赞助商，别的进弃牌堆"
        : u.keyword === WAZA_KEYWORD
          ? `世界动物园协会特别任务要从牌库顶一张张翻，拿第一张${u.size === "large" ? "大型" : "小型"}动物，别的进弃牌堆`
          : "盖住 H 格要从牌库顶一张张翻，拿第一张赞助商，别的进弃牌堆";
const REACH10_TEXT = "保护点到 10：所有人都要马上弃一张终局计分卡";

/**
 * 发一条指令；要从牌库盲抽、翻牌，或者会让保护点第一次到 10 的，先弹框问，点了确认才发。after：发出去以后接着做的（比如关掉行动面板）。
 * 返回值和 send 一样：马上发了、发成功是 true；要问的先返回 false，点了确认以后再发、再做 after
 */
export function sendChecked(state: GameState, seat: Seat, move: Move, after?: () => void): boolean {
    const { draws: n, looks, from, until, reach10 } = deckReveals(state, seat, move);
    const run = () => {
        if (send(seat, move, true)) after?.();
    };
    const tail = reach10 ? `；${REACH10_TEXT}` : "";
    if (until) {
        useConfirm.setState({ ask: { text: `${UNTIL_TEXT(until)}${tail}，翻了不能撤销`, ok: "翻", run } });
        return false;
    }
    if (n === 0 && looks === 0) {
        if (reach10) {
            useConfirm.setState({ ask: { text: `${REACH10_TEXT}，做了不能撤销`, ok: "确定", run } });
            return false;
        }
        const ok = send(seat, move, true);
        if (ok) after?.();
        return ok;
    }
    useConfirm.setState({
        ask: {
            text:
                looks > 0 ? (
                    // 狩猎、洞察力这些要翻开牌库的牌（12-18 00:41）；食腐从弃牌堆抽、抵抗抽终局计分卡（12-18 11:43）
                    <>
                        {LOOK_TEXT[from]} <b className="lp-num">{looks}</b> 张{tail}，{from === "deck" ? "翻" : "抽"}了不能撤销
                    </>
                ) : (
                    <>
                        从牌库抽 <b className="lp-num">{n}</b> 张{tail}，抽了不能撤销
                    </>
                ),
            ok: looks > 0 && from === "deck" ? "翻开" : "抽",
            run,
        },
    });
    return false;
}

// 不走 sendChecked 直接发的指令：会让保护点第一次到 10 的也先问（12-18 13:17）
setSendGuard((seat, move) => {
    const state = useLocalGame.getState().state;
    if (state === null || state.board.conservation10) return false;
    if (!deckReveals(state, seat, move).reach10) return false;
    useConfirm.setState({ ask: { text: `${REACH10_TEXT}，做了不能撤销`, ok: "确定", run: () => void send(seat, move, true) } });
    return true;
});

const LOOK_TEXT: Record<LookFrom, string> = {
    deck: "要翻开牌库的",
    discard: "要从弃牌堆抽",
    finalScoring: "要抽终局计分卡",
};

/** 做了不能反悔的，先问一句（弃终局计分卡，12-17 22:13） */
export function confirmThen(text: React.ReactNode, ok: string, run: () => void) {
    useConfirm.setState({ ask: { text, ok, run } });
}

/** 问的那个框。GameScreen 里放一个 */
export function ConfirmDraw() {
    const ask = useConfirm((s) => s.ask);
    const box = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const d = box.current;
        if (!d) return;
        if (ask && !d.open) d.showModal();
        if (!ask && d.open) d.close();
    }, [ask]);
    const close = () => useConfirm.setState({ ask: null });
    return (
        <dialog ref={box} className="cf" onCancel={(e) => (e.preventDefault(), close())} aria-label="确认">
            {ask && (
                <>
                    <p className="cf-text">{ask.text}</p>
                    <div className="cf-btns">
                        <button className="lp-btn lp-btn-ghost" onClick={close}>
                            取消
                        </button>
                        <button
                            className="lp-btn lp-btn-main"
                            autoFocus
                            onClick={() => {
                                const run = ask.run;
                                close();
                                run();
                            }}
                        >
                            {ask.ok}
                        </button>
                    </div>
                </>
            )}
        </dialog>
    );
}

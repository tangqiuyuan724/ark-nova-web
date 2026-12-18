// 从牌库盲抽之前先问一句（12-17 13:46）：抽出来的牌大家都没见过，抽了就撤销不了。
// 弃终局计分卡之前也问一句（12-17 22:13）：弃了不能撤销。
// 卡牌行动抽牌、接着抽、地图奖励"抽 1 张"、工具箱里抽牌（刨挖也是在工具箱里弃 1 张再抽 1 张）都走这里。
//
// 怎么知道一条指令会不会从牌库抽：在现在的局面上试着走一下，看引擎报的事件里有没有"抽了牌"。
// 联机时手上只有自己的视图（牌库是一堆背面），照样能试：抽出来的是背面，张数是对的。
import { applyMove, HOLLYWOOD_KEYWORD, validateMove, type GameState, type Move, type Seat } from "@ark/engine";
import { useEffect, useRef } from "react";
import { create } from "zustand";

import { send } from "../localGame";

interface Ask {
    /** 框里写的那句 */
    text: React.ReactNode;
    /** 确认按钮上的字 */
    ok: string;
    run: () => void;
}

const useConfirm = create<{ ask: Ask | null }>(() => ({ ask: null }));

type LookFrom = "deck" | "discard" | "finalScoring";

/** 推销团队（282）翻牌时的关键词（engine 的 promo.ts） */
const PROMOTION_KEYWORD = "PROMOTION_TEAM";

/**
 * 这条指令会从牌库盲抽几张、翻开几张（狩猎、洞察力 12-18 00:41；食腐从弃牌堆抽、抵抗抽终局计分卡 12-18 11:43）；
 * 走不了、都没有是 0。from：翻开的是哪一叠
 */
export function deckReveals(state: GameState, seat: Seat, move: Move): { draws: number; looks: number; from: LookFrom; untilSponsor?: string } {
    if (validateMove(state, seat, move) !== null) return { draws: 0, looks: 0, from: "deck" };
    try {
        const r = applyMove(state, seat, move);
        let draws = 0;
        let looks = 0;
        let from: LookFrom = "deck";
        // 好莱坞山（M5-7）：翻到赞助商为止，翻几张事先不知道
        let untilSponsor: string | false = false;
        for (const e of r.events) {
            if (e.type === "drewCards" && e.seat === seat) draws += e.cards.length;
            if (e.type === "lookedAtCards" && e.seat === seat) {
                if (e.keyword === HOLLYWOOD_KEYWORD || e.keyword === PROMOTION_KEYWORD) {
                    untilSponsor = e.keyword;
                    continue;
                }
                looks += e.cards.length;
                from = e.from;
            }
        }
        if (untilSponsor) return { draws: 0, looks: 0, from, untilSponsor };
        return { draws, looks, from };
    } catch {
        return { draws: 0, looks: 0, from: "deck" };
    }
}
export const blindDraws = (state: GameState, seat: Seat, move: Move) => deckReveals(state, seat, move).draws;

/**
 * 发一条指令；要从牌库盲抽的，先弹框问，点了"抽"才发。after：发出去以后接着做的（比如关掉行动面板）。
 * 返回值和 send 一样：马上发了、发成功是 true；要问的先返回 false，点了"抽"以后再发、再做 after
 */
export function sendChecked(state: GameState, seat: Seat, move: Move, after?: () => void): boolean {
    const { draws: n, looks, from, untilSponsor } = deckReveals(state, seat, move);
    if (untilSponsor) {
        const text = untilSponsor === PROMOTION_KEYWORD ? "推销团队要从牌库一张张翻，翻到人物赞助商为止，翻了不能撤销" : "盖住 H 格要从牌库一张张翻，翻到赞助商为止，翻了不能撤销";
        useConfirm.setState({ ask: { text, ok: "翻", run: () => void (send(seat, move) && after?.()) } });
        return false;
    }
    if (n === 0 && looks === 0) {
        const ok = send(seat, move);
        if (ok) after?.();
        return ok;
    }
    useConfirm.setState({
        ask: {
            text:
                looks > 0 ? (
                    // 狩猎、洞察力这些要翻开牌库的牌（12-18 00:41）；食腐从弃牌堆抽、抵抗抽终局计分卡（12-18 11:43）
                    <>
                        {LOOK_TEXT[from]} <b className="lp-num">{looks}</b> 张，{from === "deck" ? "翻" : "抽"}了不能撤销
                    </>
                ) : (
                    <>
                        从牌库抽 <b className="lp-num">{n}</b> 张，抽了不能撤销
                    </>
                ),
            ok: looks > 0 && from === "deck" ? "翻开" : "抽",
            run: () => {
                if (send(seat, move)) after?.();
            },
        },
    });
    return false;
}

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

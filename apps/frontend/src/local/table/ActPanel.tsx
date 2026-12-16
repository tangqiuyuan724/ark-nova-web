// 做行动时地图右边那栏的面板：这个行动现在多强、能做什么、下一步点哪里。
// 真正的选择大多在桌面上点（展示区、手牌、地图），面板只放按钮和说明。
import { strengthOf, validateMove, type GameState, type Move, type Seat } from "@ark/engine";

import { cardName, RULE_ERROR_TEXT } from "../labels";
import { send } from "../localGame";
import {
    animalOptions,
    animalsAllowed,
    breakMoneyMove,
    canReputation,
    cardsInfo,
    cardsMove,
    clearAct,
    setActX,
    setDeck,
    setPick,
    setReputation,
    setSnapMode,
    snapSlots,
    sponsorBudget,
    sponsorChoices,
    useAct,
    type ActMode,
} from "./actMode";
import { XStepper } from "./PlacePanel";

/** 右边那栏要不要换成行动面板（xtoken 只在地图下面提示，不占这一栏） */
export function useActingFor(seat: Seat, actor: Seat | null): boolean {
    const mode = useAct((s) => s.mode);
    return mode !== null && mode.kind !== "xtoken" && mode.seat === seat && actor === seat;
}

export function ActPanel({ state }: { state: GameState }) {
    const m = useAct((s) => s.mode);
    if (m === null || m.kind === "xtoken") return null;
    return (
        <div className="zt-bar">
            <Body state={state} m={m} />
        </div>
    );
}

function Title({ children, sub }: { children: React.ReactNode; sub?: React.ReactNode }) {
    return (
        <p className="zt-title">
            {children}
            {sub && <small>{sub}</small>}
        </p>
    );
}

/** 一个按钮：先问一下规则行不行，不行就灰掉、鼠标停上去看原因 */
function MoveButton({
    state,
    seat,
    move,
    children,
    main,
    after,
}: {
    state: GameState;
    seat: Seat;
    move: Move;
    children: React.ReactNode;
    main?: boolean;
    after?: () => void;
}) {
    const err = validateMove(state, seat, move);
    return (
        <button className={`lp-btn${main ? " lp-btn-main" : ""}`} disabled={err !== null} title={err ? RULE_ERROR_TEXT[err] : undefined} onClick={() => send(seat, move) && after?.()}>
            {children}
        </button>
    );
}

function Cancel({ label = "不做这个了" }: { label?: string }) {
    return (
        <button className="lp-btn lp-btn-ghost" onClick={clearAct}>
            {label}
        </button>
    );
}

function Body({ state, m }: { state: GameState; m: Exclude<ActMode, { kind: "xtoken" }> }) {
    const p = state.players[m.seat];

    switch (m.kind) {
        case "animals":
        case "playAnimal": {
            const opts = animalOptions(state, m);
            const kinds = new Set(opts.map((o) => `${o.card}@${o.from}`)).size;
            const fromHand = new Set(opts.filter((o) => o.from === "hand").map((o) => o.card)).size;
            const head =
                m.kind === "animals" ? (
                    <Title sub={`这次最多打 ${animalsAllowed(state, m)} 只；手上 ${p.money} 元`}>动物，强度 {strengthOf(state, m.seat, "animals", m.x)}</Title>
                ) : (
                    <Title sub={`还能打 ${m.remaining} 只；手上 ${p.money} 元`}>再打一只动物</Title>
                );
            return (
                <>
                    {head}
                    {m.kind === "animals" && <XStepper x={m.x} max={p.xTokens} onChange={(x) => (setActX(x), setPick(null))} />}
                    {m.kind === "animals" && canReputation(state, m) && (
                        <label className="zt-check">
                            <input type="checkbox" checked={m.reputation} onChange={(e) => setReputation(e.target.checked)} />
                            先 +1 声望（展示区能多够一格）
                        </label>
                    )}
                    <p className="zt-where">
                        {kinds === 0
                            ? "现在没有能打的动物（钱、饲养区或者条件不够）"
                            : m.pick
                              ? `选了「${cardName(m.pick.card)}」：点地图上亮起来的饲养区放进去`
                              : `能打的 ${kinds} 张描了绿边（${whereCards(fromHand, kinds - fromHand)}），角上是价钱；先点一张`}
                    </p>
                    <div className="zt-row">
                        {m.pick && (
                            <button className="lp-btn" onClick={() => setPick(null)}>
                                换一张
                            </button>
                        )}
                        {m.kind === "playAnimal" ? (
                            <MoveButton state={state} seat={m.seat} move={{ t: "decide", id: m.decision, choice: { kind: "playAnimal", play: null } }}>
                                不打了
                            </MoveButton>
                        ) : (
                            <Cancel />
                        )}
                    </div>
                </>
            );
        }

        case "cards": {
            const info = cardsInfo(state, m);
            const snaps = info.snap ? snapSlots(state, m) : [];
            const sub = `${info.upgraded ? "II" : "I"} 面：抽 ${info.draw} 张、弃 ${info.discard} 张${info.snap ? "，或者精选 1 张" : ""}；先推休息标记 2 格`;
            return (
                <>
                    <Title sub={sub}>卡牌，强度 {info.strength}</Title>
                    <XStepper x={m.x} max={p.xTokens} onChange={setActX} />
                    {info.snap && (
                        <div className="zt-seg" role="radiogroup" aria-label="抽牌还是精选">
                            <button role="radio" aria-checked={!m.snap} className={!m.snap ? "on" : ""} onClick={() => setSnapMode(false)}>
                                抽牌
                            </button>
                            <button role="radio" aria-checked={m.snap} className={m.snap ? "on" : ""} onClick={() => setSnapMode(true)} disabled={snaps.length === 0}>
                                精选
                            </button>
                        </div>
                    )}
                    {m.snap ? (
                        <p className="zt-where">点展示区任意一张拿走（精选不看声望）</p>
                    ) : info.upgraded ? (
                        <DrawBatch state={state} m={m} total={info.draw} />
                    ) : (
                        <div className="zt-row">
                            <MoveButton state={state} seat={m.seat} move={cardsMove(m)} main after={clearAct}>
                                从牌库抽 {info.draw} 张
                            </MoveButton>
                        </div>
                    )}
                    <div className="zt-row">
                        <Cancel />
                    </div>
                </>
            );
        }

        case "drawCards":
            return (
                <>
                    <Title sub="牌库抽几张、展示区拿哪几格，可以分几批">接着抽，还剩 {m.remaining} 张</Title>
                    <DrawBatch state={state} m={m} total={m.remaining} />
                </>
            );

        case "sponsors":
        case "playSponsor": {
            const budget = sponsorBudget(state, m);
            const choices = sponsorChoices(state, m);
            const n = choices.length;
            const sHand = choices.filter((c) => c.from === "hand").length;
            const strength = m.kind === "sponsors" ? strengthOf(state, m.seat, "sponsors", m.x) : 0;
            return (
                <>
                    {m.kind === "sponsors" ? (
                        <Title sub={`能打等级 ≤ ${budget} 的赞助商；手上 ${p.money} 元`}>赞助商，强度 {strength}</Title>
                    ) : (
                        <Title sub={`等级加起来还能用 ${budget}`}>再打一张赞助商</Title>
                    )}
                    {m.kind === "sponsors" && <XStepper x={m.x} max={p.xTokens} onChange={setActX} />}
                    <p className="zt-where">{n === 0 ? "现在没有能打的赞助商牌" : `能打的 ${n} 张描了绿边（${whereCards(sHand, n - sHand)}），点一张就打出去（带建筑的接着在地图上放）`}</p>
                    <div className="zt-row">
                        {m.kind === "sponsors" ? (
                            <>
                                <MoveButton state={state} seat={m.seat} move={breakMoneyMove(m)} after={clearAct}>
                                    推休息标记 {strength} 格，拿 {state.players[m.seat].actionSlots.find((c) => c.type === "sponsors")!.upgraded ? strength * 2 : strength} 元
                                </MoveButton>
                                <Cancel />
                            </>
                        ) : (
                            <MoveButton state={state} seat={m.seat} move={{ t: "decide", id: m.decision, choice: { kind: "playSponsor", play: null } }}>
                                不打了
                            </MoveButton>
                        )}
                    </div>
                </>
            );
        }

        case "discard": {
            const move: Move = { t: "decide", id: m.decision, choice: { kind: "discardCards", cards: m.cards } };
            return (
                <>
                    <Title sub="点手牌选，选中的角上写着“弃”">弃 {m.count} 张手牌</Title>
                    <p className="zt-where">
                        已选 {m.cards.length} / {m.count}
                        {m.cards.length > 0 && `：${m.cards.map(cardName).join("、")}`}
                    </p>
                    <div className="zt-row">
                        <MoveButton state={state} seat={m.seat} move={move} main>
                            弃掉这 {m.count} 张
                        </MoveButton>
                    </div>
                </>
            );
        }
    }
}

/** 卡牌 II 的一批：牌库抽几张（− +），展示区在桌面上点；可以只抽一部分，剩下的下一批再挑 */
function DrawBatch({ state, m, total }: { state: GameState; m: Extract<ActMode, { kind: "cards" | "drawCards" }>; total: number }) {
    const picked = m.deck + m.slots.length;
    const move = m.kind === "cards" ? cardsMove(m, { batch: picked > 0 }) : cardsMove(m);
    const label = picked === 0 ? "先不抽，开始行动" : `抽这 ${picked} 张${picked < total ? `（还剩 ${total - picked} 张下一批）` : ""}`;
    return (
        <>
            <div className="zt-row">
                <span className="zt-x">
                    牌库抽
                    <button className="lp-btn" onClick={() => setDeck(m.deck - 1)} disabled={m.deck === 0} aria-label="少抽一张">
                        −
                    </button>
                    <b className="lp-num">{m.deck}</b>
                    <button className="lp-btn" onClick={() => setDeck(m.deck + 1)} disabled={picked >= total} aria-label="多抽一张">
                        +
                    </button>
                    <small>张</small>
                </span>
            </div>
            <p className="zt-where">
                展示区声望范围内的点一下选进这一批{m.slots.length > 0 && `，已选第 ${m.slots.map((s) => s + 1).join("、")} 格`}
            </p>
            <div className="zt-row">
                {(m.kind === "cards" || picked > 0) && (
                    <MoveButton state={state} seat={m.seat} move={move} main after={m.kind === "cards" ? clearAct : undefined}>
                        {m.kind === "drawCards" && picked === 0 ? "抽" : label}
                    </MoveButton>
                )}
                {picked > total && <small className="zt-err">最多 {total} 张</small>}
            </div>
            {state.board.deck.length === 0 && <p className="lp-hint">牌库空了，抽的时候会把弃牌堆洗成新牌库</p>}
        </>
    );
}

/** "手牌 2 张、展示区 1 张" */
function whereCards(hand: number, display: number): string {
    return [hand > 0 && `手牌 ${hand} 张`, display > 0 && `展示区 ${display} 张`].filter(Boolean).join("、");
}

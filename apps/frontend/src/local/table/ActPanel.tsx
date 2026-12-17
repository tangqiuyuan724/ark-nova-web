// 做行动时地图右边那栏的面板：这个行动现在多强、能做什么、下一步点哪里。
// 真正的选择大多在桌面上点（展示区、手牌、地图），面板只放按钮和说明。
import { useState } from "react";
import { donationCost, projectById, strengthOf, TASK_STRENGTH, validateMove, zooMap, type GameState, type Move, type ProjectCard, type Seat } from "@ark/engine";

import { cardName, CONTINENT_LABEL, DECISION_LABEL, MAP_BONUS_LABEL, RULE_ERROR_TEXT, tagLabel, UNIVERSITY_LABEL } from "../labels";
import { scoreOf } from "../score";
import { CardThumb } from "../TablePanels";
import { modeForDecision, setAct, setSub, TABLE_DECISIONS } from "./actMode";
import {
    finalScoreMove,
    manual,
    manualDone,
    sponsorForMoneyChoices,
    sponsorForMoneySkip,
    TOOL_NUMBERS,
    valueOf,
    workerMove,
    type DecideAct,
    type ToolAct,
} from "./decideMode";
import { startManualPlace } from "./placeMode";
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
import {
    assocMove,
    assocStrength,
    assocUpgraded,
    freeTokens,
    pickProject,
    releaseChoices,
    setDonate,
    setDraft,
    slotChecks,
    tasksOf,
    taskLabel,
    toggleTask,
    usedStrength,
    type AssocAct,
} from "./assocMode";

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
            <OtherDecisions state={state} m={m} />
        </div>
    );
}

/** 同时还有别的决定要做（"先做哪个都行"）：列出来，点了切过去 */
function OtherDecisions({ state, m }: { state: GameState; m: ActMode }) {
    const cur = "decision" in m ? m.decision : null;
    const others = state.pending.filter((d) => d.seat === m.seat && d.id !== cur && (TABLE_DECISIONS as readonly string[]).includes(d.kind));
    if (others.length === 0) return null;
    return (
        <p className="zt-others">
            还要做：
            {others.map((d) => (
                <button key={d.id} className="lp-btn lp-btn-ghost" onClick={() => setAct(modeForDecision(state, m.seat, d.id))}>
                    {DECISION_LABEL[d.kind]}
                    {d.kind === "manual" ? `「${cardName(d.card)}」` : ""}
                </button>
            ))}
            <small>先做哪个都行</small>
        </p>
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

        case "association":
            return <AssocBody state={state} m={m} />;

        case "decide":
            return <DecideBody state={state} m={m} />;

        case "toolkit":
            return <ToolBody state={state} m={m} />;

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

// ---------- 协会 ----------

const LABELS = { zoo: (c: keyof typeof CONTINENT_LABEL) => CONTINENT_LABEL[c], uni: (u: keyof typeof UNIVERSITY_LABEL) => UNIVERSITY_LABEL[u], card: cardName };

/** 项目牌第 slot 档的条件 */
function slotCondition(card: ProjectCard, slot: number): string {
    const tag = tagLabel(card.tag);
    switch (card.type) {
        case "Release":
            return `放走一只${["≥ 4 格", "3 格", "≤ 2 格"][slot]}的${tag}动物`;
        case "Breed":
            return `有 1 只${tag}动物，和它同大洲的伙伴动物园`;
        default:
            return `${tag} ≥ ${card.slots[slot].indicator ?? 0}`;
    }
}

const slotBonus = (card: ProjectCard, slot: number) =>
    card.slots[slot].bonuses.map((b) => `+${b.bonusValue} ${b.bonusType === "Conservation Point" ? "保护点" : "声望"}`).join("、");

function AssocBody({ state, m }: { state: GameState; m: AssocAct }) {
    const p = state.players[m.seat];
    const upgraded = assocUpgraded(state, m.seat);
    const strength = assocStrength(state, m);
    const used = usedStrength(m);
    const tasks = tasksOf(m);
    const move = assocMove(m);
    const d = m.draft;
    const card = d ? projectById(d.card) : undefined;
    const onBoard = d && d.from === "board" ? [...state.board.projects, ...state.board.baseProjects].find((x) => x.card === d.card) : undefined;
    // 2 人局挡住的档，原因写清楚（引擎给的是"这一档已经有人支持了"）
    const checks = d ? slotChecks(state, m.seat, d.card, d.from) : [];
    const why = (i: number) => (onBoard?.tokens[i] === "blocked" ? "2 人局挡住了" : checks[i] ? RULE_ERROR_TEXT[checks[i]!] : null);
    const tokens = freeTokens(state, m.seat);
    const left = zooMap(p.map).leftSide;
    const releases = d && card?.type === "Release" && d.slot !== null ? releaseChoices(state, m.seat, d.card, d.from, d.slot, d.token ?? tokens[0]) : [];
    const fromText = d ? (d.from === "board" ? "协会板上的" : d.from === "hand" ? "从手牌打出" : `从展示区第 ${d.from + 1} 格打出，${d.from + 1} 元`) : "";

    return (
        <>
            <Title sub={`${upgraded ? "II 面：做几项不同的任务，强度加起来 ≤ 行动强度；还能捐 1 次" : "I 面：做 1 项任务"}；能用的工人 ${p.workers.active} 个`}>
                协会，强度 {strength}
            </Title>
            <XStepper x={m.x} max={p.xTokens} onChange={setActX} />
            <p className="zt-where">在协会板上点：声望（强度 2）、伙伴动物园（3）、大学（4）；保护项目（5）点描绿边的项目牌</p>

            {tasks.length > 0 && (
                <div className="zt-row">
                    <span className="zt-planned-list">
                        这次做：
                        {m.tasks.map((t, i) => (
                            <span key={i} className="lp-chip">
                                {taskLabel(t, LABELS)}
                                <button onClick={() => toggleTask(state, t)} aria-label="不做这项了">
                                    ×
                                </button>
                            </span>
                        ))}
                        {tasks.length > m.tasks.length && <span className="lp-chip">{taskLabel(tasks[tasks.length - 1], LABELS)}</span>}
                    </span>
                    <small className={used > strength ? "zt-err" : "zt-x"}>
                        任务强度 {used} / {strength}
                    </small>
                </div>
            )}

            {d && card && (
                <div className="zt-sub">
                    <p className="zt-title">
                        支持「{cardName(d.card)}」<small>{fromText}；任务强度 {TASK_STRENGTH.project}</small>
                    </p>
                    <div className="zt-options" role="radiogroup" aria-label="支持哪一档">
                        {card.slots.map((_, i) => (
                            <button
                                key={i}
                                role="radio"
                                aria-checked={d.slot === i}
                                className={`zt-pick${d.slot === i ? " on" : ""}`}
                                disabled={checks[i] !== null}
                                title={why(i) ?? undefined}
                                onClick={() => setDraft(state, { slot: i })}
                            >
                                <b>
                                    第 {i + 1} 档：{slotBonus(card, i)}
                                </b>
                                <small>{why(i) ?? slotCondition(card, i)}</small>
                            </button>
                        ))}
                    </div>
                    {d.slot !== null && (
                        <>
                            <p className="zt-where">拿地图左边哪个标记（地图上也能点），旁边印着的奖励马上拿：</p>
                            <div className="zt-options" role="radiogroup" aria-label="拿哪个标记">
                                {tokens.map((i) => (
                                    <button key={i} role="radio" aria-checked={d.token === i} className={`zt-pick${d.token === i ? " on" : ""}`} onClick={() => setDraft(state, { token: i })}>
                                        <b>第 {i + 1} 格</b>
                                        <small>
                                            {MAP_BONUS_LABEL[left[i].bonus]}
                                            {left[i].recurring ? "，每次休息再拿" : ""}
                                        </small>
                                    </button>
                                ))}
                            </div>
                        </>
                    )}
                    {card.type === "Release" && d.slot !== null && (
                        <>
                            <p className="zt-where">放走哪只（动物进弃牌堆，吸引力退回它的吸引力）：</p>
                            <div className="zt-options" role="radiogroup" aria-label="放走哪只">
                                {releases.map((a) => (
                                    <button key={a} role="radio" aria-checked={d.release === a} className={`zt-pick${d.release === a ? " on" : ""}`} onClick={() => setDraft(state, { release: a })}>
                                        <b>{cardName(a)}</b>
                                    </button>
                                ))}
                            </div>
                        </>
                    )}
                    <div className="zt-row">
                        <button className="lp-btn lp-btn-ghost" onClick={() => pickProject(state, d.card, d.from)}>
                            不支持这张了
                        </button>
                    </div>
                </div>
            )}

            {upgraded && (
                <label className="zt-check">
                    <input type="checkbox" checked={m.donate} onChange={(e) => setDonate(e.target.checked)} />
                    捐 1 次（{donationCost(state)} 元，+1 保护点；协会板左边那列也能点）
                </label>
            )}

            <div className="zt-row">
                <MoveButton state={state} seat={m.seat} move={move} main after={clearAct}>
                    {tasks.length === 0 ? "先选任务" : `做协会行动（${tasks.length} 项${m.donate ? "，捐 1 次" : ""}）`}
                </MoveButton>
                {tasks.length > 0 && validateMove(state, m.seat, move) !== null && <small className="zt-err">{RULE_ERROR_TEXT[validateMove(state, m.seat, move)!]}</small>}
                <Cancel />
            </div>
        </>
    );
}

// ---------- 其余的决定（M2-5） ----------

function DecideBody({ state, m }: { state: GameState; m: DecideAct }) {
    const d = state.pending.find((x) => x.id === m.decision);
    const p = state.players[m.seat];
    switch (m.dkind) {
        case "keepCards": {
            if (d?.kind !== "keepCards") return null;
            return (
                <>
                    <Title sub={`没留下的 ${d.options.length - d.keep} 张背面朝上弃掉`}>开局：从发的 {d.options.length} 张里留 {d.keep} 张</Title>
                    <p className="zt-where">
                        在底部悬浮框里点牌选上，再点取消；选了 {m.picked.length} / {d.keep}，选够了点"留下这 {d.keep} 张"。
                    </p>
                </>
            );
        }
        case "upgradeAction":
            return (
                <>
                    <Title sub="翻到 II 面以后这张卡就一直是 II 面">升级一张行动卡</Title>
                    <p className="zt-where">点地图下面一张还没升级的行动卡（描了绿边的）。</p>
                </>
            );
        case "conservation2":
            return (
                <>
                    <Title sub="保护点轨第 2 格的奖励，二选一">升级一张行动卡，或者唤醒一个工人</Title>
                    <p className="zt-where">升级：点地图下面一张还没升级的行动卡（描了绿边的）。</p>
                    <div className="zt-row">
                        <MoveButton state={state} seat={m.seat} move={workerMove(m)}>
                            唤醒一个工人（还躺着 {p.workers.lying} 个）
                        </MoveButton>
                    </div>
                </>
            );
        case "placeMultiplier":
            return (
                <>
                    <Title sub="倍数标记的效果先手动结算，休息时拿掉">把倍数标记放在一张行动卡上</Title>
                    <p className="zt-where">点地图下面一张行动卡。</p>
                </>
            );
        case "sponsorForMoney": {
            const n = sponsorForMoneyChoices(state, m).length;
            return (
                <>
                    <Title sub={`付和等级一样多的钱，条件照查；手上 ${p.money} 元`}>奖励：从手牌打一张赞助商牌</Title>
                    <p className="zt-where">{n === 0 ? "手牌里没有能打的赞助商牌" : `能打的 ${n} 张在底部悬浮框里描了绿边，角上是要付的钱；带建筑的接着在地图上放`}</p>
                    <div className="zt-row">
                        <MoveButton state={state} seat={m.seat} move={sponsorForMoneySkip(m)}>
                            不打了
                        </MoveButton>
                    </div>
                </>
            );
        }
        case "discardFinalScoring":
            return (
                <>
                    <Title sub="第一次有人到保护点 10，所有人各弃一张">弃一张终局计分卡</Title>
                    <p className="zt-where">在底部悬浮框右边点一张终局计分卡（角上写着"弃这张"）。</p>
                </>
            );
        case "finalScore":
            return <FinalScoreBody state={state} m={m} />;
    }
}

function Stepper({ label, value, set, max, hint }: { label: string; value: number; set: (n: number) => void; max: number; hint?: string }) {
    return (
        <div className="zt-step">
            <span>
                {label}
                {hint && <small>{hint}</small>}
            </span>
            <span className="zt-x">
                <button className="lp-btn" onClick={() => set(Math.max(0, value - 1))} disabled={value === 0} aria-label={`${label}少 1`}>
                    −
                </button>
                <b className="lp-num">{value}</b>
                <button className="lp-btn" onClick={() => set(Math.min(max, value + 1))} disabled={value >= max} aria-label={`${label}多 1`}>
                    +
                </button>
            </span>
        </div>
    );
}

function FinalScoreBody({ state, m }: { state: GameState; m: DecideAct }) {
    const p = state.players[m.seat];
    const [cards, setCards] = useState(0);
    const [cp, setCp] = useState(0);
    const [appeal, setAppeal] = useState(0);
    return (
        <>
            <Title sub="看着底部悬浮框里自己的终局计分卡、打出的牌，数一数">终局计分：填得了几分</Title>
            <Stepper label="终局计分卡给的保护点" hint={`每张最多 4，你有 ${p.finalScoring.length} 张`} value={cards} set={setCards} max={4 * p.finalScoring.length} />
            <Stepper label="带终局图标的牌给的保护点" value={cp} set={setCp} max={40} />
            <Stepper label="带终局图标的牌给的吸引力" value={appeal} set={setAppeal} max={40} />
            <p className="zt-where">
                填完：保护点 {p.conservation} → {p.conservation + cards + cp}，吸引力 {p.appeal} → {p.appeal + appeal}，分数 {scoreOf(p)} →{" "}
                {scoreOf({ ...p, conservation: p.conservation + cards + cp, appeal: p.appeal + appeal })}
            </p>
            <div className="zt-row">
                <MoveButton state={state} seat={m.seat} move={finalScoreMove(m, cards, cp, appeal)} main>
                    填好了
                </MoveButton>
            </div>
        </>
    );
}

// ---------- 手动结算工具箱（M2-5） ----------

function ToolBody({ state, m }: { state: GameState; m: ToolAct }) {
    const d = m.decision ? state.pending.find((x) => x.id === m.decision) : undefined;
    const card = d?.kind === "manual" ? d.card : null;
    const p = state.players[m.seat];
    const b = state.board;
    const tryOp = (move: Move) => validateMove(state, m.seat, move);
    const subBtn = (sub: "take" | "discard" | "upgrade", label: string, help: string) => (
        <button className={`lp-btn${m.sub === sub ? " lp-btn-on" : ""}`} aria-pressed={m.sub === sub} onClick={() => setSub(sub)} title={help}>
            {label}
        </button>
    );
    return (
        <>
            <Title sub="照着牌上写的，用下面的工具一步步改；每一步都进日志，点错了用撤销">{card ? `手动结算「${cardName(card)}」` : "工具箱"}</Title>
            {card && (
                <div className="zt-tool-card">
                    <CardThumb id={card} />
                    <small>鼠标停在牌上放大看效果</small>
                </div>
            )}
            <div className="zt-tools">
                {TOOL_NUMBERS.map((t) => (
                    <div key={t.op} className="zt-step">
                        <span>
                            {t.label} <b className="lp-num">{valueOf(state, m.seat, t.op)}</b>
                        </span>
                        <span className="zt-x">
                            {t.steps.map((delta) => {
                                const move = manual({ op: t.op, delta });
                                const err = tryOp(move);
                                return (
                                    <button key={delta} className="lp-btn" disabled={err !== null} title={err ? RULE_ERROR_TEXT[err] : undefined} onClick={() => send(m.seat, move)}>
                                        {delta > 0 ? `+${delta}` : `−${-delta}`}
                                    </button>
                                );
                            })}
                        </span>
                    </div>
                ))}
            </div>
            <div className="zt-row">
                <button className="lp-btn" disabled={tryOp(manual({ op: "draw", count: 1 })) !== null} onClick={() => send(m.seat, manual({ op: "draw", count: 1 }))}>
                    从牌库抽 1 张
                </button>
                {subBtn("take", "从展示区拿…", "再点展示区的一张")}
                {subBtn("discard", "弃手牌…", "再点底部悬浮框里的一张手牌")}
            </div>
            <div className="zt-row">
                <button className="lp-btn" disabled={tryOp(manual({ op: "break", delta: 1 })) !== null} onClick={() => send(m.seat, manual({ op: "break", delta: 1 }))}>
                    推休息标记 1 格
                </button>
                <button className="lp-btn" disabled={tryOp(manual({ op: "break", delta: -1 })) !== null} onClick={() => send(m.seat, manual({ op: "break", delta: -1 }))}>
                    退 1 格
                </button>
                <small className="zt-x">还差 {b.breakRemaining} 格</small>
            </div>
            <div className="zt-row">
                <button className="lp-btn" onClick={() => startManualPlace(m.seat)}>
                    放建筑…
                </button>
                {subBtn("upgrade", "升级行动卡…", "再点地图下面的一张行动卡")}
                <button className="lp-btn" disabled={tryOp(manual({ op: "activateWorker" })) !== null} onClick={() => send(m.seat, manual({ op: "activateWorker" }))}>
                    唤醒工人（躺着 {p.workers.lying} 个）
                </button>
            </div>
            {m.sub && <p className="zt-where zt-sub-hint">{m.sub === "take" ? "点展示区的一张拿走（回合结束才补）。" : m.sub === "discard" ? "点底部悬浮框里的一张手牌弃掉。" : "点地图下面一张还没升级的行动卡。"}</p>}
            <div className="zt-row">
                {m.decision && card ? (
                    <MoveButton state={state} seat={m.seat} move={manualDone(m.decision)} main>
                        结算完了
                    </MoveButton>
                ) : (
                    <button className="lp-btn lp-btn-ghost" onClick={clearAct}>
                        关掉工具箱
                    </button>
                )}
            </div>
        </>
    );
}

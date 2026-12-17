// 做行动时地图右边那栏的面板：这个行动现在多强、能做什么、下一步点哪里。
// 真正的选择大多在桌面上点（展示区、手牌、地图），面板只放按钮和说明。
import { useState } from "react";
import { donationCost, projectById, strengthOf, validateMove, zooMap, type GameState, type Move, type ProjectCard, type Seat } from "@ark/engine";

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
import { ACTION_ICON, Ico } from "./Icon";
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

/** 行动的图标 + 这次的强度（顶上那条地方小，不写"强度"两个字） */
function Head({ t, n }: { t: keyof typeof ACTION_ICON; n: number }) {
    return (
        <span className="lp-act-ico" title={`强度 ${n}`}>
            <Ico name={ACTION_ICON[t]} size={24} />
            <b className="lp-num">{n}</b>
        </span>
    );
}

function Cancel({ label = "取消" }: { label?: string }) {
    return (
        <button className="lp-btn lp-btn-ghost zt-cancel" onClick={clearAct} title="不做这个行动了">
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
            const head =
                m.kind === "animals" ? (
                    <Title sub={<Have p={p} extra={`≤ ${animalsAllowed(state, m)} 只`} />}>
                        <Head t="animals" n={strengthOf(state, m.seat, "animals", m.x)} />
                    </Title>
                ) : (
                    <Title sub={<Have p={p} extra={`还能 ${m.remaining} 只`} />}>
                        <Ico name="action-animals" size={24} />
                        再打一只
                    </Title>
                );
            return (
                <>
                    {head}
                    {m.kind === "animals" && canReputation(state, m) && (
                        <label className="zt-check">
                            <input type="checkbox" checked={m.reputation} onChange={(e) => setReputation(e.target.checked)} />
                            先 <Ico name="reputation" size={20} n="+1" />
                        </label>
                    )}
                    {kinds === 0 && <p className="zt-where">没有能打的</p>}
                    {m.pick && <p className="zt-pickline">「{cardName(m.pick.card)}」→ 饲养区</p>}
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
            const sub = `抽 ${info.draw} 弃 ${info.discard}`;
            return (
                <>
                    <Title sub={sub}>
                        <Head t="cards" n={info.strength} />
                    </Title>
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
                    {m.snap ? null : info.upgraded ? (
                        <DrawBatch state={state} m={m} total={info.draw} />
                    ) : (
                        <div className="zt-row">
                            <MoveButton state={state} seat={m.seat} move={cardsMove(m)} main after={clearAct}>
                                抽 {info.draw} 张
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
                    <Title>接着抽，还剩 {m.remaining} 张</Title>
                    <DrawBatch state={state} m={m} total={m.remaining} />
                </>
            );

        case "sponsors":
        case "playSponsor": {
            const budget = sponsorBudget(state, m);
            const choices = sponsorChoices(state, m);
            const n = choices.length;
            const strength = m.kind === "sponsors" ? strengthOf(state, m.seat, "sponsors", m.x) : 0;
            return (
                <>
                    {m.kind === "sponsors" ? (
                        <Title sub={<Have p={p} extra={`≤ ${budget} 级`} />}>
                            <Head t="sponsors" n={strength} />
                        </Title>
                    ) : (
                        <Title sub={`≤ ${budget} 级`}>
                            <Ico name="action-sponsors" size={24} />
                            再打一张
                        </Title>
                    )}
                    {n === 0 && <p className="zt-where">没有能打的</p>}
                    <div className="zt-row">
                        {m.kind === "sponsors" ? (
                            <>
                                <MoveButton state={state} seat={m.seat} move={breakMoneyMove(m)} after={clearAct}>
                                    <Ico name="money" size={18} n={`+${state.players[m.seat].actionSlots.find((c) => c.type === "sponsors")!.upgraded ? strength * 2 : strength}`} />
                                    推休息 {strength} 格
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
                    <Title sub={`${m.cards.length} / ${m.count}`}>弃 {m.count} 张手牌</Title>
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
    const label = picked === 0 ? "开始，下一批再挑" : `抽这 ${picked} 张${picked < total ? `（还剩 ${total - picked}）` : ""}`;
    return (
        <>
            <div className="zt-row">
                <span className="zt-x">
                    牌库
                    <button className="lp-btn" onClick={() => setDeck(m.deck - 1)} disabled={m.deck === 0} aria-label="少抽一张">
                        −
                    </button>
                    <b className="lp-num">{m.deck}</b>
                    <button className="lp-btn" onClick={() => setDeck(m.deck + 1)} disabled={picked >= total} aria-label="多抽一张">
                        +
                    </button>
                </span>
            </div>
            <div className="zt-row">
                {(m.kind === "cards" || picked > 0) && (
                    <MoveButton state={state} seat={m.seat} move={move} main after={m.kind === "cards" ? clearAct : undefined}>
                        {m.kind === "drawCards" && picked === 0 ? "抽" : label}
                    </MoveButton>
                )}
                {picked > total && <small className="zt-err">最多 {total} 张</small>}
            </div>
        </>
    );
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
            <Title sub={`工人 ${p.workers.active}`}>
                <Head t="association" n={strength} />
            </Title>

            {tasks.length > 0 && (
                <div className="zt-row">
                    <span className="zt-planned-list">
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
                        {used} / {strength}
                    </small>
                </div>
            )}

            {d && card && (
                <div className="zt-sub">
                    <p className="zt-title">
                        支持「{cardName(d.card)}」<small>{fromText}</small>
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
                            换一张
                        </button>
                    </div>
                </div>
            )}

            {upgraded && (
                <label className="zt-check">
                    <input type="checkbox" checked={m.donate} onChange={(e) => setDonate(e.target.checked)} />
                    捐 1 次 <Ico name="money" size={20} n={donationCost(state)} /> → <Ico name="conservation" size={20} n="+1" />
                </label>
            )}

            <div className="zt-row">
                <MoveButton state={state} seat={m.seat} move={move} main after={clearAct}>
                    {tasks.length === 0 ? "先选任务" : `做 ${tasks.length} 项${m.donate ? " + 捐" : ""}`}
                </MoveButton>
                {tasks.length > 0 && validateMove(state, m.seat, move) !== null && <small className="zt-err">{RULE_ERROR_TEXT[validateMove(state, m.seat, move)!]}</small>}
                <Cancel />
            </div>
        </>
    );
}

/** 手上的钱（图标上压数字），再加一句这次的限制 */
function Have({ p, extra }: { p: { money: number }; extra?: string }) {
    return (
        <span className="zt-have">
            <Ico name="money" size={20} n={p.money} title="手上的钱" />
            {extra && <span>{extra}</span>}
        </span>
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
                    <Title sub={`${m.picked.length} / ${d.keep}`}>开局留 {d.keep} 张</Title>
                </>
            );
        }
        case "upgradeAction":
            return (
                <>
                    <Title>升级一张行动卡</Title>
                </>
            );
        case "conservation2":
            return (
                <>
                    <Title>升级一张行动卡，或者唤醒一个工人</Title>
                    <div className="zt-row">
                        <MoveButton state={state} seat={m.seat} move={workerMove(m)}>
                            唤醒工人（躺着 {p.workers.lying}）
                        </MoveButton>
                    </div>
                </>
            );
        case "placeMultiplier":
            return (
                <>
                    <Title>倍数标记放在哪张行动卡上</Title>
                </>
            );
        case "sponsorForMoney": {
            const n = sponsorForMoneyChoices(state, m).length;
            return (
                <>
                    <Title sub={<Have p={p} />}>付钱打一张赞助商</Title>
                    {n === 0 && <p className="zt-where">没有能打的赞助商</p>}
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
                    <Title>弃一张终局计分卡</Title>
                </>
            );
        case "finalScore":
            return <FinalScoreBody state={state} m={m} />;
    }
}

function Stepper({ label, value, set, max, icon }: { label: string; value: number; set: (n: number) => void; max: number; icon: "conservation" | "appeal" }) {
    return (
        <div className="zt-step">
            <span className="zt-step-l">
                <Ico name={icon} size={22} />
                {label}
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
            <Title>终局填分</Title>
            <Stepper label="终局计分卡" icon="conservation" value={cards} set={setCards} max={4 * p.finalScoring.length} />
            <Stepper label="其他牌" icon="conservation" value={cp} set={setCp} max={40} />
            <Stepper label="其他牌" icon="appeal" value={appeal} set={setAppeal} max={40} />
            <p className="zt-pickline">
                分数 {scoreOf(p)} → {scoreOf({ ...p, conservation: p.conservation + cards + cp, appeal: p.appeal + appeal })}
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
            <Title>{card ? `手动结算「${cardName(card)}」` : "工具箱"}</Title>
            {card && (
                <div className="zt-tool-card">
                    <CardThumb id={card} />
                </div>
            )}
            <div className="zt-tools">
                {TOOL_NUMBERS.map((t) => (
                    <div key={t.op} className="zt-step">
                        <span>
                            <Ico name={t.icon} size={24} n={valueOf(state, m.seat, t.op)} title={t.label} />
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
                <small className="zt-x">{b.breakRemaining}</small>
            </div>
            <div className="zt-row">
                <button className="lp-btn" onClick={() => startManualPlace(m.seat)}>
                    放建筑…
                </button>
                {subBtn("upgrade", "升级行动卡…", "再点地图下面的一张行动卡")}
                <button className="lp-btn" disabled={tryOp(manual({ op: "activateWorker" })) !== null} onClick={() => send(m.seat, manual({ op: "activateWorker" }))}>
                    唤醒工人（{p.workers.lying}）
                </button>
            </div>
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

// 做行动时地图右边那栏的面板：这个行动现在多强、能做什么、下一步点哪里。
// 真正的选择大多在桌面上点（展示区、手牌、地图），面板只放按钮和说明。
import { useState } from "react";
import {
    abilityLabel,
    animalById,
    animalEffectItems,
    inOrder,
    donationCost,
    getLegalMoves,
    PILFER_MONEY,
    pilferOptions,
    POUCH_APPEAL,
    projectById,
    SELL_PRICE,
    strengthOf,
    validateMove,
    withBorrowed,
    zooMap,
    type AbilityDecision,
    type ActionType,
    type GameState,
    type Move,
    type ProjectCard,
    type Seat,
} from "@ark/engine";

import { ACTION_LABEL, buildingLabel, cardName, CONTINENT_LABEL, MAP_BONUS_LABEL, RULE_ERROR_TEXT, tagLabel, UNIVERSITY_LABEL } from "../labels";
import { scoreOf } from "../score";
import { CardThumb } from "../TablePanels";
import { inHypnosis, setSub, startAction } from "./actMode";
import {
    finalScoreMove,
    manual,
    manualDone,
    moveInMove,
    sponsorForMoneyChoices,
    sponsorForMoneySkip,
    TOOL_NUMBERS,
    valueOf,
    workerMove,
    type DecideAct,
    type ToolAct,
} from "./decideMode";
import { startBuild, startManualPlace } from "./placeMode";
import { send, useLocalGame } from "../localGame";
import { playerColor } from "../colors";
import type { Names } from "../describe";
import { sendChecked } from "./confirm";
import {
    animalOptions,
    animalsAllowed,
    breakMoneyMove,
    canReputation,
    cardsInfo,
    cardsMove,
    clearAct,
    setPick,
    setReputation,
    chooseEffect,
    effectItemsOf,
    unstageAnimal,
    setSnapMode,
    snapSlots,
    sponsorBudget,
    sponsorChoices,
    useAct,
    type ActMode,
} from "./actMode";
import { ACTION_ICON, CardTokens, Ico } from "./Icon";
import { EffectOrder } from "./effectStage";
import { abilityDecision, abilityMove, pickedMove, skipMove, type AbilityAct } from "./abilityMode";
import { FloatWindow } from "./FloatWindow";
import {
    answerDonate,
    askingDonate,
    assocStrength,
    finishAssoc,
    freeTokens,
    pickProject,
    releaseChoices,
    setDraft,
    setTokenFirst,
    wildcardChoices,
    slotChecks,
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
        // 要从牌库盲抽的先弹框问（confirm.tsx）
        <button className={`lp-btn${main ? " lp-btn-main" : ""}`} disabled={err !== null} title={err ? RULE_ERROR_TEXT[err] : undefined} onClick={() => sendChecked(state, seat, move, after)}>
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
                    <Title sub={`≤ ${animalsAllowed(state, m)} 只`}>
                        <Head t="animals" n={inHypnosis(state, m, "animals", () => strengthOf(state, m.seat, "animals", m.x))} />
                    </Title>
                ) : (
                    <Title sub={`还能 ${m.remaining} 只`}>
                        <Ico name="action-animals" size={24} />
                        再打一只
                    </Title>
                );
            return (
                <>
                    {head}
                    {m.staged && <EffectOrder items={effectItemsOf(state, m.seat, m.staged.card)} order={m.order} card={m.staged.card} onClick={chooseEffect} />}
                    <div className="zt-row">
                        {m.staged && (
                            <button className="lp-btn" onClick={unstageAnimal}>
                                换个地方
                            </button>
                        )}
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
                    <Title>
                        <Ico name="action-cards" size={24} />
                        抽 {m.remaining} 张
                    </Title>
                    <DrawBatch state={state} m={m} total={m.remaining} />
                </>
            );

        case "sponsors":
        case "playSponsor": {
            const budget = sponsorBudget(state, m);
            const choices = sponsorChoices(state, m);
            const n = choices.length;
            const strength = m.kind === "sponsors" ? inHypnosis(state, m, "sponsors", () => strengthOf(state, m.seat, "sponsors", m.x)) : 0;
            return (
                <>
                    {m.kind === "sponsors" ? (
                        <Title sub={`≤ ${budget} 级`}>
                            <Head t="sponsors" n={strength} />
                        </Title>
                    ) : (
                        <Title sub={`≤ ${budget} 级`}>
                            <Ico name="action-sponsors" size={24} />
                            再打一张
                        </Title>
                    )}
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

        case "ability":
            return <AbilityBody state={state} m={m} />;

        case "extra":
            return <ExtraBody state={state} m={m} />;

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

/**
 * 卡牌 II、接着抽、地图奖励"抽 1 张"：直接给"抽 1 张"，能抽好几张时再给"抽 N 张"（N = 还能抽几张）。
 * 展示区声望范围内的牌在桌面上点，点了就拿那一张（12-17 21:31）。从牌库抽的先弹框问（MoveButton → confirm.tsx）
 */
function DrawBatch({ state, m, total }: { state: GameState; m: Extract<ActMode, { kind: "cards" | "drawCards" }>; total: number }) {
    const batch = (deck: number, slots: number[]) => cardsMove({ ...m, deck, slots }, { batch: true });
    const after = m.kind === "cards" ? clearAct : undefined;
    return (
        <div className="zt-row">
            <MoveButton state={state} seat={m.seat} move={batch(1, [])} main after={after}>
                抽 1 张
            </MoveButton>
            {total > 1 && (
                <MoveButton state={state} seat={m.seat} move={batch(total, [])} after={after}>
                    抽 {total} 张
                </MoveButton>
            )}
        </div>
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
    const strength = assocStrength(state, m);
    const d = m.draft;
    const card = d ? projectById(d.card) : undefined;
    const onBoard = d && d.from === "board" ? [...state.board.projects, ...state.board.baseProjects].find((x) => x.card === d.card) : undefined;
    // 2 人局挡住的档，原因写清楚（引擎给的是"这一档已经有人支持了"）
    const checks = d ? slotChecks(state, m.seat, d.card, d.from, d.wildcard) : [];
    const wildcards = d ? wildcardChoices(state, m.seat, d.card) : [];
    const why = (i: number) => (onBoard?.tokens[i] === "blocked" ? "2 人局挡住了" : checks[i] ? RULE_ERROR_TEXT[checks[i]!] : null);
    const tokens = freeTokens(state, m.seat);
    const left = zooMap(p.map).leftSide;
    const releases = d && card?.type === "Release" && d.slot !== null ? releaseChoices(state, m.seat, d.card, d.from, d.slot, d.token ?? tokens[0]) : [];
    const asking = askingDonate(state, m);

    return (
        <>
            {m.decision === null ? (
                <Title sub={`工人 ${p.workers.active}`}>
                    <Head t="association" n={strength} />
                </Title>
            ) : (
                <Title>
                    <Ico name="action-association" size={24} />
                    还剩 <b className="lp-num">{m.remaining}</b> 级
                </Title>
            )}

            {d && card && (
                <div className="zt-sub">
                    <p className="zt-title">
                        「{cardName(d.card)}」{typeof d.from === "number" && <small>{d.from + 1} 元</small>}
                    </p>
                    <div className="zt-options" role="radiogroup" aria-label="支持哪一档">
                        {card.slots.map((_, i) => (
                            <button
                                key={i}
                                role="radio"
                                aria-checked={d.slot === i}
                                className={`zt-pick${d.slot === i ? " on" : ""}`}
                                disabled={checks[i] !== null}
                                title={why(i) ?? slotCondition(card, i)}
                                onClick={() => setDraft(state, { slot: i })}
                            >
                                <b>{slotBonus(card, i)}</b>
                            </button>
                        ))}
                    </div>
                    <label className="zt-check">
                        <input type="checkbox" checked={m.tokenFirst === true} onChange={(e) => setTokenFirst(e.target.checked)} />
                        先拿地图左边标记的奖励
                    </label>
                    {wildcards.map((w) => (
                        <label key={w.card} className="zt-check">
                            <input type="checkbox" checked={d.wildcard === w.card} onChange={(e) => setDraft(state, { wildcard: e.target.checked ? w.card : undefined })} />
                            用「{cardName(w.card)}」的 1 个标记当图标（剩 {w.left} 个）
                        </label>
                    ))}
                    {d.slot !== null && tokens.length > 1 && (
                        <div className="zt-options" role="radiogroup" aria-label="拿哪个标记">
                            {tokens.map((i) => (
                                <button key={i} role="radio" aria-checked={d.token === i} className={`zt-pick${d.token === i ? " on" : ""}`} onClick={() => setDraft(state, { token: i })} title={left[i].recurring ? "每次休息再拿" : undefined}>
                                    <b>{MAP_BONUS_LABEL[left[i].bonus]}</b>
                                </button>
                            ))}
                        </div>
                    )}
                    {card.type === "Release" && d.slot !== null && releases.length > 1 && (
                        <div className="zt-options" role="radiogroup" aria-label="放走哪只">
                            {releases.map((a) => (
                                <button key={a} role="radio" aria-checked={d.release === a} className={`zt-pick${d.release === a ? " on" : ""}`} onClick={() => setDraft(state, { release: a })}>
                                    <b>{cardName(a)}</b>
                                </button>
                            ))}
                        </div>
                    )}
                    <div className="zt-row">
                        <button className="lp-btn lp-btn-ghost" onClick={() => pickProject(state, d.card, d.from)}>
                            换一张
                        </button>
                    </div>
                </div>
            )}

            <div className="zt-row">
                {m.decision === null ? (
                    <Cancel />
                ) : asking ? (
                    <>
                        <button className="lp-btn lp-btn-main" onClick={() => answerDonate(true)}>
                            捐 <Ico name="money" size={18} n={donationCost(state)} /> → <Ico name="conservation" size={18} n="+1" />
                        </button>
                        <button className="lp-btn" onClick={() => answerDonate(false)}>
                            不捐
                        </button>
                    </>
                ) : (
                    <button className="lp-btn" onClick={() => finishAssoc(state)}>
                        结束
                    </button>
                )}
            </div>
        </>
    );
}

// ---------- 动物能力的决定（M4-2） ----------

/** 面板上写"哪只动物的什么能力"和放弃的按钮，不写小字说明（12-17 20:29）；选牌在底部悬浮框、展示区里点（abilityMode.ts、picks.ts、keepDock.tsx） */
/** 再做一个行动（M4-4）：点亮着的行动卡照常做；或者不做了 */
function ExtraBody({ state, m }: { state: GameState; m: Extract<ActMode, { kind: "extra" }> }) {
    const d = state.pending.find((x) => x.id === m.decision);
    if (d?.kind !== "extraAction") return null;
    const head = d.from ? `「${cardName(d.from.card)}」：${abilityLabel(d.from.keyword, d.from.value)}` : `再做一次${ACTION_LABEL[d.cards[0]]}`;
    return (
        <>
            <Title sub={d.remaining !== undefined && d.remaining > 1 ? `还能 ${d.remaining} 次` : undefined}>{head}</Title>
            <div className="zt-row">
                <MoveButton state={state} seat={m.seat} move={{ t: "decide", id: d.id, choice: { kind: "extraAction" } }}>
                    不做了
                </MoveButton>
            </div>
        </>
    );
}

/**
 * 催眠（M4-5）：对象 1 ~ X 号位上的行动卡，点一张就用它做行动（照常在桌面上做，发出去的指令带 hypnosis）；或者不做了
 */
function HypnosisBody({ state, m, d, head, names }: { state: GameState; m: AbilityAct; d: Extract<AbilityDecision, { kind: "hypnosis" }>; head: string; names: Names }) {
    const slots = state.players[d.target].actionSlots.slice(0, d.slots);
    // 这张卡能不能用：问引擎的候选指令里有没有带 hypnosis、用这种行动的
    const legal = getLegalMoves(state, m.seat);
    const usable = (t: ActionType) => legal.some((mv) => "hypnosis" in mv && mv.hypnosis === true && mv.t === t);
    const go = (t: ActionType) => {
        if (t === "build") startBuild(m.seat, true);
        else startAction(m.seat, t, true);
    };
    return (
        <>
            <Title>
                {head}：<span style={{ color: playerColor(d.target) }}>{names[d.target]}</span>
            </Title>
            <div className="zt-row">
                {slots.map((c, i) => (
                    <button
                        key={c.type}
                        type="button"
                        className="zt-btn main"
                        disabled={!usable(c.type)}
                        title={usable(c.type) ? undefined : withBorrowed({ actor: m.seat, target: d.target, card: c.type, decision: d.id }, () => strengthOf(state, m.seat, c.type, 0)) < 1 ? RULE_ERROR_TEXT["too-weak"] : undefined}
                        onClick={() => go(c.type)}
                    >
                        <Ico name={ACTION_ICON[c.type]} size={18} /> {i + 1} 号位 {ACTION_LABEL[c.type]}
                        {c.upgraded ? " II" : ""}
                        <CardTokens c={c} size={14} />
                    </button>
                ))}
                <MoveButton state={state} seat={m.seat} move={skipMove(state, m, d) ?? abilityMove(m, { kind: "hypnosis" })}>
                    不做了
                </MoveButton>
            </div>
        </>
    );
}

function AbilityBody({ state, m }: { state: GameState; m: AbilityAct }) {
    const names = useLocalGame((s) => s.start?.names ?? []);
    const d = abilityDecision(state, m);
    if (d === undefined) return null;
    const head = `「${cardName(d.card)}」：${abilityLabel(d.keyword, d.value)}`;
    const skip = skipMove(state, m, d);
    const skipButton = (label: string) =>
        skip && (
            <MoveButton state={state} seat={m.seat} move={skip}>
                {label}
            </MoveButton>
        );
    const n = m.picked.length;
    switch (d.kind) {
        case "chooseCards": {
            return <Title sub={`${n} / ${d.keep}`}>{head}</Title>;
        }
        case "sellCards":
        case "tuckCards": {
            const sell = d.kind === "sellCards";
            const move = pickedMove(m, d)!;
            return (
                <>
                    <Title sub={`${n} / ${d.max}`}>{head}</Title>
                    <div className="zt-row">
                        {n > 0 && (
                            <MoveButton state={state} seat={m.seat} move={move} main>
                                {sell ? "卖" : "压"} {n} 张 <Ico name={sell ? "money" : "appeal"} size={18} n={`+${(sell ? SELL_PRICE : POUCH_APPEAL) * n}`} />
                            </MoveButton>
                        )}
                        {skipButton(sell ? "不卖" : "不压")}
                    </div>
                </>
            );
        }
        case "digging":
            return (
                <>
                    <Title sub={`还能 ${d.remaining} 次`}>{head}</Title>
                    <div className="zt-row">{skipButton("不挖了")}</div>
                </>
            );
        case "snapCard":
            return (
                <>
                    <Title sub={d.remaining > 1 ? `还要拿 ${d.remaining} 张` : undefined}>{head}</Title>
                    <div className="zt-row">
                        {d.canRefill && (
                            <MoveButton state={state} seat={m.seat} move={abilityMove(m, { kind: "snapCard", refill: true })}>
                                先补展示区
                            </MoveButton>
                        )}
                        {skipButton("不拿")}
                    </div>
                </>
            );
        case "takeBaseProject":
            return null; // 在单独的小窗里挑（BaseProjectWindow）
        case "placeBuilding":
            return null; // 在放建筑的小窗里放（PlaceWindow）
        case "pickPlayer":
            // 偷窃、催眠：并列的几个人里挑一个（M4-5）；挑自己就是没效果
            return (
                <>
                    <Title>{head}</Title>
                    <div className="zt-row">
                        {d.options.map((s) => (
                            <MoveButton key={s} state={state} seat={m.seat} move={abilityMove(m, { kind: "pickPlayer", seat: s })}>
                                <span style={{ color: playerColor(s) }}>{s === m.seat ? "自己（没效果）" : names[s]}</span>
                            </MoveButton>
                        ))}
                    </div>
                </>
            );
        case "hypnosis":
            return <HypnosisBody state={state} m={m} d={d} head={head} names={names} />;
        case "moveActionCard":
            // 机灵：点一张行动卡挪到 1 号位；推动：牌上那张挪到 1 号位还是 5 号位（M4-4）
            return (
                <>
                    <Title>{head}</Title>
                    <div className="zt-row">
                        {d.cards.length === 1 &&
                            d.to.map((to) => (
                                <MoveButton key={to} state={state} seat={m.seat} move={abilityMove(m, { kind: "moveActionCard", card: d.cards[0], to })} main={to === 1}>
                                    {ACTION_LABEL[d.cards[0]]}卡 → {to} 号位
                                </MoveButton>
                            ))}
                        {skipButton("不挪")}
                    </div>
                </>
            );
    }
}

// ---------- 其余的决定（M2-5） ----------

function DecideBody({ state, m }: { state: GameState; m: DecideAct }) {
    const names = useLocalGame((s) => s.start?.names ?? []);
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
                    <Title>升级行动卡</Title>
                </>
            );
        case "conservation2":
            return (
                <>
                    <Title>升级或唤醒工人</Title>
                    <div className="zt-row">
                        <MoveButton state={state} seat={m.seat} move={workerMove(m)}>
                            唤醒工人
                        </MoveButton>
                    </div>
                </>
            );
        case "placeMultiplier":
            return (
                <>
                    <Title>放倍数标记</Title>
                </>
            );
        case "sponsorForMoney": {
            const n = sponsorForMoneyChoices(state, m).length;
            return (
                <>
                    <Title>付钱打赞助商</Title>
                    <div className="zt-row">
                        <MoveButton state={state} seat={m.seat} move={sponsorForMoneySkip(m)}>
                            不打了
                        </MoveButton>
                    </div>
                </>
            );
        }
        case "pilfer": {
            // 被偷（M4-5）：给 5 元，还是让他随机抽 1 张手牌（钱不到 5 元、又有手牌，就只能给牌；没手牌就把钱都给他）
            if (d?.kind !== "pilfer") return null;
            const opts = pilferOptions(state, m.seat);
            const money = Math.min(PILFER_MONEY, p.money);
            return (
                <>
                    <Title>
                        「{cardName(d.from.card)}」：<span style={{ color: playerColor(d.thief) }}>{names[d.thief]}</span>来偷
                    </Title>
                    <div className="zt-row">
                        {opts.includes("money") && (
                            <MoveButton state={state} seat={m.seat} move={{ t: "decide", id: d.id, choice: { kind: "pilfer", give: "money" } }} main>
                                给 <Ico name="money" size={18} n={money} />
                            </MoveButton>
                        )}
                        {opts.includes("card") && (
                            <MoveButton state={state} seat={m.seat} move={{ t: "decide", id: d.id, choice: { kind: "pilfer", give: "card" } }} main>
                                给 1 张手牌（随机）
                            </MoveButton>
                        )}
                    </div>
                </>
            );
        }
        case "archaeologist": {
            // 考古学家（M5-3）：再拿一个地图上没盖住的放置奖励，每种一个按钮
            if (d?.kind !== "archaeologist") return null;
            return (
                <>
                    <Title>「{cardName("221")}」</Title>
                    <div className="zt-row">
                        {d.options.map((bonus) => (
                            <MoveButton key={bonus} state={state} seat={m.seat} move={{ t: "decide", id: d.id, choice: { kind: "archaeologist", bonus } }} main>
                                {MAP_BONUS_LABEL[bonus]}
                            </MoveButton>
                        ))}
                        <MoveButton state={state} seat={m.seat} move={{ t: "decide", id: d.id, choice: { kind: "archaeologist", bonus: null } }}>
                            不拿
                        </MoveButton>
                    </div>
                </>
            );
        }
        case "animalEffects": {
            // 刚打出的动物还没结算的几样：点哪样马上结算哪样，只剩一样自动结算（12-18 00:53）
            if (d?.kind !== "animalEffects") return null;
            return (
                <>
                    <Title>
                        <Ico name="action-animals" size={24} />「{cardName(d.card)}」
                    </Title>
                    <EffectOrder items={d.items} order={undefined} card={d.card} onClick={(item) => sendChecked(state, m.seat, { t: "decide", id: d.id, choice: { kind: "animalEffect", item } })} />
                </>
            );
        }
        case "wazaSize": {
            // WAZA 特别任务（M5-3）：标小型还是大型；标了从牌库翻到第一张那种动物
            if (d?.kind !== "wazaSize") return null;
            return (
                <>
                    <Title>「{cardName("227")}」</Title>
                    <div className="zt-row">
                        <MoveButton state={state} seat={m.seat} move={{ t: "decide", id: d.id, choice: { kind: "wazaSize", size: "small" } }} main>
                            小型动物（≤ 2 格）
                        </MoveButton>
                        <MoveButton state={state} seat={m.seat} move={{ t: "decide", id: d.id, choice: { kind: "wazaSize", size: "large" } }} main>
                            大型动物（≥ 4 格）
                        </MoveButton>
                    </div>
                </>
            );
        }
        case "discardFinalScoring":
            return (
                <>
                    <Title>弃 1 张终局计分卡</Title>
                </>
            );
        case "finalScore":
            return <FinalScoreBody state={state} m={m} />;
        case "moveIn": {
            // 搬动物进刚造好的爬行馆、鸟禽馆（M4-3-1）：在右边动物那一列里点选
            if (d?.kind !== "moveIn") return null;
            const n = m.picked.length;
            return (
                <>
                    <Title sub={n > 0 ? `${n} 只` : undefined}>搬进{buildingLabel(d.building)}</Title>
                    <div className="zt-row">
                        {n > 0 && (
                            <MoveButton state={state} seat={m.seat} move={moveInMove(m, m.picked)} main>
                                搬进去
                            </MoveButton>
                        )}
                        <MoveButton state={state} seat={m.seat} move={moveInMove(m, [])}>
                            不搬
                        </MoveButton>
                    </div>
                </>
            );
        }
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

/**
 * 工具箱（手动结算）放在单独的小窗里（12-17 13:46）：按住标题栏能拖着走，位置记在浏览器里。
 * 不占悬浮框的行动栏，开着也能照常点桌面（拿展示区的牌、弃手牌、升级行动卡、放建筑都要点桌面）
 */
export function ToolWindow({ state, actor }: { state: GameState; actor: Seat | null }) {
    const m = useAct((s) => s.mode);
    if (m === null || m.kind !== "toolkit" || m.seat !== actor) return null;
    const d = m.decision ? state.pending.find((x) => x.id === m.decision) : undefined;
    const card = d?.kind === "manual" ? d.card : null;
    const title = card ? `手动结算「${cardName(card)}」` : "工具箱";
    return (
        <FloatWindow storeKey="ark-tool-pos" fallback={() => ({ x: Math.max(16, window.innerWidth - 420), y: 120 })} title={title} label={title} onClose={clearAct} closeLabel="关掉工具箱">
            <ToolBody state={state} m={m} />
        </FloatWindow>
    );
}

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
            {card && (
                <div className="zt-tool-card">
                    <CardThumb id={card} />
                </div>
            )}
            {/* M4：动物牌上自动的能力已经做了，这里只写还要手动做的那几个 */}
            {d?.kind === "manual" && d.abilities && d.abilities.length > 0 && (
                <p className="zt-tool-todo">
                    还要手动：<b>{d.abilities.map((k) => abilityLabel(k, animalById(d.card)?.abilities?.find((a) => a.keyword === k)?.value)).join("、")}</b>
                </p>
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
                <button className="lp-btn" disabled={tryOp(manual({ op: "draw", count: 1 })) !== null} onClick={() => sendChecked(state, m.seat, manual({ op: "draw", count: 1 }))}>
                    抽 1 张
                </button>
                {subBtn("take", "拿展示区…", "再点展示区的一张")}
                {subBtn("discard", "弃手牌…", "再点底部悬浮框里的一张手牌")}
            </div>
            <div className="zt-row">
                <button className="lp-btn" disabled={tryOp(manual({ op: "break", delta: 1 })) !== null} onClick={() => send(m.seat, manual({ op: "break", delta: 1 }))}>
                    休息 +1
                </button>
                <button className="lp-btn" disabled={tryOp(manual({ op: "break", delta: -1 })) !== null} onClick={() => send(m.seat, manual({ op: "break", delta: -1 }))}>
                    休息 −1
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
                ) : null}
            </div>
        </>
    );
}

// 展示区、手牌里哪些牌现在能点、点了做什么（跟着正在做的行动或决定走）。
//  - 打动物：能打的动物描绿边，角上写多少钱；点了选中，地图上亮出能住的饲养区；群集动物还亮右边能和它住一起的动物（M4-3-1）
//  - 搬动物进刚造好的爬行馆、鸟禽馆：右边动物那一列里能搬的点着选（M4-3-1）
//  - 打赞助商：能打的描绿边，写等级；点了就打（带独特建筑的接着在地图上放）
//  - 卡牌：精选时展示区能拿的都亮；II 面抽牌时声望范围内的亮，点了就拿那一张（12-17 21:31）
//  - 从展示区拿 1 张的决定：范围内的亮，点了就拿
//  - 动物能力（M4-2）：日光浴、育儿袋点手牌选；刨挖点展示区（弃掉补一张）或手牌（换一张，先问一句）；捕捉点展示区任意一张
import {
    animalById,
    animalCost,
    projectById,
    reputationRange,
    sponsorById,
    sponsorExtraOptions,
    sponsorLevel,
    sponsorPlayItems,
    UNIQUE_BUILDING_OF,
    validateMove,
    type GameState,
    type Move,
    type Seat,
} from "@ark/engine";
import { useMemo } from "react";

import { send } from "../localGame";
import { animalOptions, animalPickCost, placeAnimal, cardsInfo, cardsMove, clearAct, setAct, setActSlots, setPick, setSub, setSponsorExtraPick, sponsorExtraOnlyMove, snapSlots, sponsorChoices, sponsorExtrasBefore, sponsorMove, toggleDiscard, useAct, useHarbor, type Pick } from "./actMode";
import { extraCardPicks } from "./sponsorExtraPick";
import { freeTokens, pickProject, projectCardCheck, releaseChoices, setDraft } from "./assocMode";
import { finalDiscardMove, manual, moveInPick, sponsorForMoneyChoices, toggleMoveIn } from "./decideMode";
import { startSponsorPlace, usePlace } from "./placeMode";
import { clearStage, stageOrSend } from "./effectStage";
import { abilityDecision, abilityMove, togglePick } from "./abilityMode";
import { confirmThen, sendChecked } from "./confirm";
import { cardName, finalScoringName } from "../labels";
import { useFocused } from "./decisionFocus";

export interface CardPick {
    /** 能点（描绿边） */
    ready: boolean;
    /** 选中了（描深一点、有底色） */
    on?: boolean;
    /** 点了做什么、多少钱、几级（不贴在牌上，鼠标停上去在提示里看，M2-6） */
    badge?: string;
    onClick?: () => void;
}

export interface Picks {
    display: (slot: number) => CardPick | null;
    hand: (card: string) => CardPick | null;
    /** 终局计分卡（弃一张的时候） */
    final?: (card: string) => CardPick | null;
    /** 右边动物那一列打出的动物（群集动物选和谁住一起、搬动物进特殊饲养区，M4-3-1） */
    zoo?: (card: string) => CardPick | null;
}

const NONE: Picks = { display: () => null, hand: () => null };

/** seat 是桌面上正在看的人；只有他就是操作的人时才有能点的牌 */
export function usePicks(state: GameState, seat: Seat, actor: Seat | null): Picks {
    const act = useAct((s) => s.mode);
    const place = usePlace((s) => s.mode);
    // 好几个待决定时只亮正在做的那个（12-17 21:49）
    const focus = useFocused(state, actor)?.id ?? null;
    const harbor = useHarbor((s) => s.seat);
    return useMemo<Picks>(() => {
        // 商业港口（M5-6）：手牌点一张弃掉换 3 元，压在别的点法上面
        if (actor !== null && seat === actor && harbor === actor) {
            return {
                display: () => null,
                hand: (card) =>
                    validateMove(state, actor, { t: "harbor", card }) === null
                        ? { ready: true, badge: "弃掉换 3 元", onClick: () => void (send(actor, { t: "harbor", card }) && useHarbor.setState({ seat: null })) }
                        : null,
            };
        }
        if (actor === null || seat !== actor || place !== null) return NONE;
        const p = state.players[actor];
        const m = act && act.seat === actor ? act : null;

        if (m && (m.kind === "animals" || m.kind === "playAnimal")) {
            const opts = animalOptions(state, m);
            const pickOf = (from: Pick["from"], card: string): CardPick | null => {
                if (!opts.some((o) => o.card === card && o.from === from)) return null;
                const on = m.pick?.card === card && m.pick.from === from;
                return { ready: true, on, badge: `${animalPickCost(state, m, card, from)} 元`, onClick: () => setPick(on ? null : { card, from }) };
            };
            // 挑好的是群集动物：右边动物那一列里能和它住一起的食草动物也亮（地图上亮的是能住的空饲养区）
            const pick = m.pick;
            const shares = pick ? opts.filter((o) => o.card === pick.card && o.from === pick.from && o.share !== undefined) : [];
            return {
                display: (i) => (state.board.display[i] ? pickOf(i, state.board.display[i]!) : null),
                hand: (card) => pickOf("hand", card),
                zoo: (card) => {
                    const o = shares.find((x) => x.share === card);
                    if (!o) return null;
                    return { ready: true, on: m.staged?.share === o.share && m.staged?.card === o.card, badge: "和它住一起", onClick: () => void placeAnimal(m, o) };
                },
            };
        }

        // 搬动物进刚造好的爬行馆、鸟禽馆：右边动物那一列里能搬的点着选
        if (m && m.kind === "decide" && m.dkind === "moveIn") {
            return {
                display: () => null,
                hand: () => null,
                zoo: (card) => {
                    const pick = moveInPick(state, m, card);
                    return pick === null ? null : { ready: true, on: pick === "on", badge: pick === "on" ? "搬" : "搬进去", onClick: () => toggleMoveIn(state, card) };
                },
            };
        }

        // 变体赞助商要挑牌的那一样（12-18 23:27）：打牌之前在手牌、展示区里挑
        if (m && m.kind === "sponsors" && m.extraPick && m.extraPick.length > 0) {
            const options = sponsorExtrasBefore(state, m).filter((o) => !o.startsWith("fund:"));
            // 挑完马上做（12-19 00:16）：赞换赞换到的牌进手牌，接着能打
            return extraCardPicks(options, m.extraPick, (extra) => void sendChecked(state, actor, sponsorExtraOnlyMove(m, extra), clearAct), setSponsorExtraPick);
        }

        if (m && (m.kind === "sponsors" || m.kind === "playSponsor")) {
            const choices = sponsorChoices(state, m);
            const pickOf = (from: Pick["from"], card: string): CardPick | null => {
                const c = choices.find((x) => x.card === card && x.from === from);
                if (!c) return null;
                return {
                    ready: true,
                    onClick: () => {
                        if (c.building) {
                            const decision = m.kind === "playSponsor" ? { id: m.decision, kind: "playSponsor" as const } : undefined;
                            startSponsorPlace(actor, card, from, UNIQUE_BUILDING_OF[card], m.kind === "sponsors" ? m.x : 0, decision, state, m.kind === "sponsors" && m.hypnosis === true, m.kind === "sponsors" ? m.extra : undefined);
                        } else {
                            // 几样效果的先后（M5-2）：只有一样直接打出去，好几样先摆着等点
                            stageOrSend(actor, card, sponsorPlayItems(state, actor, sponsorById(card)!), (first) =>
                                sendChecked(state, actor, sponsorMove(m, { card, from, ...(first ? { first } : {}) }), () => {
                                    clearStage();
                                    if (m.kind === "sponsors") clearAct();
                                }),
                            );
                        }
                    },
                };
            };
            return {
                display: (i) => (state.board.display[i] ? pickOf(i, state.board.display[i]!) : null),
                hand: (card) => pickOf("hand", card),
            };
        }

        if (m && m.kind === "cards" && m.snap) {
            const slots = snapSlots(state, m);
            // 精选牌 II 强度 5（M7-5-2）：能精选 2 张，先点的那张记下，再点第二张一起发
            const two = cardsInfo(state, m).snapTwo;
            const first = two ? m.slots[0] : undefined;
            return {
                display: (i) => {
                    if (first !== undefined) {
                        if (i === first) return { ready: true, on: true, badge: "取消", onClick: () => setActSlots([]) };
                        const move = cardsMove(m, { snap: first, snapAlso: i });
                        return validateMove(state, actor, move) === null ? { ready: true, badge: "再精选这张", onClick: () => void (send(actor, move) && clearAct()) } : null;
                    }
                    if (!slots.includes(i)) return null;
                    if (two) return { ready: true, badge: "精选", onClick: () => setActSlots([i]) };
                    return {
                        ready: true,
                        badge: "精选",
                        onClick: () => {
                            if (send(actor, { t: "cards", x: m.x, snap: i })) clearAct();
                        },
                    };
                },
                hand: () => null,
            };
        }

        if (m && ((m.kind === "cards" && cardsInfo(state, m).upgraded) || m.kind === "drawCards")) {
            // 排出来的决定（接着抽、地图奖励"抽 1 张"）按决定里记的范围（拿奖励那一刻的声望），卡牌行动按现在的声望
            const d = m.kind === "drawCards" ? state.pending.find((x) => x.id === m.decision) : undefined;
            const range = d?.kind === "drawCards" ? d.range : reputationRange(state, actor);
            // 点了就拿这一张（12-17 21:31：不再选好以后点"拿这 n 张"）；还能拿的引擎排"接着抽"，接着点
            return {
                display: (i) => {
                    if (i >= range || !state.board.display[i]) return null;
                    const move = cardsMove({ ...m, deck: 0, slots: [i] }, { batch: true });
                    if (validateMove(state, actor, move) !== null) return null;
                    return {
                        ready: true,
                        badge: "拿这张",
                        onClick: () => {
                            if (send(actor, move) && m.kind === "cards") clearAct();
                        },
                    };
                },
                hand: () => null,
            };
        }

        // 协会：手牌里的项目牌、II 面声望范围内展示区的项目牌，能支持的描绿边（新打出来的项目牌）
        if (m && m.kind === "association") {
            const pickOf = (card: string, from: "hand" | number): CardPick | null => {
                const on = m.draft?.card === card && m.draft.from === from;
                if (!on && projectCardCheck(state, m, card, from) !== null) return null;
                return { ready: true, on, badge: typeof from === "number" ? `打出 +${from + 1} 元` : "打出", onClick: () => pickProject(state, card, from) };
            };
            // 放归野外挑好档以后：右边动物那一列里能放走的亮，点了选上（12-18 02:13）
            const d = m.draft;
            const releases =
                d && d.slot !== null && projectById(d.card)?.type === "Release" ? releaseChoices(state, m.seat, d.card, d.from, d.slot, d.token ?? freeTokens(state, m.seat)[0]) : [];
            return {
                display: (i) => (state.board.display[i] ? pickOf(state.board.display[i]!, i) : null),
                hand: (card) => pickOf(card, "hand"),
                zoo: (card) =>
                    releases.includes(card) ? { ready: true, on: d?.release === card, badge: "放归野外", onClick: () => setDraft(state, { release: card }) } : null,
            };
        }

        // 工具箱：从展示区拿、弃手牌
        if (m && m.kind === "toolkit" && (m.sub === "take" || m.sub === "discard")) {
            const tryPick = (move: Move, badge: string): CardPick | null =>
                validateMove(state, actor, move) === null ? { ready: true, badge, onClick: () => void (send(actor, move) && setSub(null)) } : null;
            return m.sub === "take"
                ? { display: (i) => (state.board.display[i] ? tryPick(manual({ op: "takeDisplay", slot: i }), "拿") : null), hand: () => null }
                : { display: () => null, hand: (card) => tryPick(manual({ op: "discard", card }), "弃") };
        }

        // 变体赞助商做完以后那一样，要挑牌的（12-18 22:52、23:27）：手牌里点要弃的那张，赞换赞再点展示区
        if (m && m.kind === "decide" && m.dkind === "sponsorExtra" && m.picked.length > 0) {
            const d = state.pending.find((x) => x.id === m.decision);
            const options = d?.kind === "sponsorExtra" ? sponsorExtraOptions(state, actor, "after", d.breakMoney) : [];
            return extraCardPicks(
                options,
                m.picked,
                (option) => void send(actor, { t: "decide", id: m.decision, choice: { kind: "sponsorExtra", option } }),
                (picked) => setAct({ ...m, picked }),
            );
        }

        // 付钱打赞助商（奖励板块、赞换赞 II）：手牌里能打的
        if (m && m.kind === "decide" && m.dkind === "sponsorForMoney") {
            const choices = sponsorForMoneyChoices(state, m);
            return {
                display: () => null,
                hand: (card) => {
                    const c = choices.find((x) => x.card === card);
                    if (!c) return null;
                    const level = sponsorLevel(state.players[actor], card);
                    return {
                        ready: true,
                        badge: `付 ${level} 元`,
                        onClick: () => {
                            if (c.building) startSponsorPlace(actor, card, "hand", UNIQUE_BUILDING_OF[card], 0, { id: m.decision, kind: "sponsorForMoney" }, state);
                            else
                                stageOrSend(actor, card, sponsorPlayItems(state, actor, sponsorById(card)!), (first) =>
                                    sendChecked(state, actor, { t: "decide", id: m.decision, choice: { kind: "sponsorForMoney", play: { card, from: "hand", ...(first ? { first } : {}) } } }, clearStage),
                                );
                        },
                    };
                },
            };
        }

        // 有人到了保护点 10：弃一张终局计分卡
        if (m && m.kind === "decide" && m.dkind === "discardFinalScoring") {
            return {
                display: () => null,
                hand: () => null,
                final: (card) => {
                    const move = finalDiscardMove(m, card);
                    // 弃了不能撤销（12-17 22:13）：先问一句
                    return validateMove(state, actor, move) === null
                        ? { ready: true, badge: "弃这张", onClick: () => confirmThen(`弃掉「${finalScoringName(card)}」，弃了不能撤销`, "弃", () => void send(actor, move)) }
                        : null;
                },
            };
        }

        // 动物能力的决定（M4-2）：卖、压点手牌；刨挖点展示区或手牌；捕捉点展示区（留牌、执着在底部悬浮框，keepDock.tsx）
        if (m && m.kind === "ability") {
            const d = abilityDecision(state, m);
            if (d?.kind === "sellCards" || d?.kind === "tuckCards") {
                const badge = d.kind === "sellCards" ? "卖" : "压";
                return {
                    display: () => null,
                    hand: (card) => {
                        const on = m.picked.includes(card);
                        return on || m.picked.length < d.max ? { ready: true, on, badge, onClick: () => togglePick(card, d.max) } : { ready: false };
                    },
                };
            }
            if (d?.kind === "digging") {
                const tryPick = (move: Move, badge: string): CardPick | null =>
                    validateMove(state, actor, move) === null ? { ready: true, badge, onClick: () => void sendChecked(state, actor, move) } : null;
                // 弃展示区的一张马上从牌库补一张，翻出来的牌撤销不了，也先问（12-18 11:47）；弃手牌抽一张的 sendChecked 会问
                const digDisplay = (i: number): CardPick | null => {
                    const move = abilityMove(m, { kind: "digging", slot: i });
                    if (validateMove(state, actor, move) !== null) return null;
                    return {
                        ready: true,
                        badge: "弃掉，补一张",
                        onClick: () => confirmThen(`弃掉展示区的「${cardName(state.board.display[i]!)}」，从牌库补一张，补了不能撤销`, "弃", () => void send(actor, move)),
                    };
                };
                return {
                    display: (i) => (state.board.display[i] ? digDisplay(i) : null),
                    hand: (card) => tryPick(abilityMove(m, { kind: "digging", discard: card }), "弃掉，换一张"),
                };
            }
            // 海洋世界（M7-2）：标示、鲨鱼袭击点展示区；滑翔点手牌弃掉
            if (d?.kind === "marine") {
                const badge = d.keyword === "MARK" ? "标示" : "弃掉";
                const pick = (option: string): CardPick | null => {
                    // 标示排着时展示区可能已补牌/挪位，不拿旧 options 挡住新出现的动物格
                    if (d.keyword === "MARK" ? !option.startsWith("slot:") : !d.options.includes(option)) return null;
                    // 排着的时候那一格可能已经被拿走了（M7-6）：引擎说不行就不让点
                    const move = abilityMove(m, { kind: "marine", option });
                    if (validateMove(state, actor, move) !== null) return null;
                    return { ready: true, badge, onClick: () => void send(actor, move) };
                };
                return { display: (i) => pick(`slot:${i}`), hand: (card) => pick(`card:${card}`) };
            }
            if (d?.kind === "snapCard") {
                return {
                    display: (i) => {
                        const move = abilityMove(m, { kind: "snapCard", slot: i });
                        return state.board.display[i] && validateMove(state, actor, move) === null ? { ready: true, badge: "拿这张", onClick: () => void send(actor, move) } : null;
                    },
                    hand: () => null,
                };
            }
            return NONE;
        }

        if (m && m.kind === "discard") {
            return {
                display: () => null,
                hand: (card) => {
                    const on = m.cards.includes(card);
                    return on || m.cards.length < m.count ? { ready: true, on, badge: on ? "弃" : undefined, onClick: () => toggleDiscard(card) } : { ready: false };
                },
            };
        }

        // 从展示区拿 1 张的决定（建造盖到的奖励、声望 13 格……）
        const take = state.pending.find((d) => d.seat === actor && d.kind === "takeFromDisplay" && d.id === focus);
        // （回答别的决定、开着工具箱的时候也能点：这几样不占展示区）
        if ((!m || m.kind === "decide" || (m.kind === "toolkit" && m.sub === null)) && take?.kind === "takeFromDisplay") {
            return {
                display: (i) => {
                    const move = { t: "decide" as const, id: take.id, choice: { kind: "takeFromDisplay" as const, slot: i } };
                    return i < take.range && state.board.display[i] && validateMove(state, actor, move) === null
                        ? { ready: true, badge: "拿这张", onClick: () => void send(actor, move) }
                        : null;
                },
                hand: () => null,
            };
        }
        return NONE;
    }, [state, seat, actor, act, place, focus, harbor]);
}

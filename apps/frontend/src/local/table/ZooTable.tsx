// 自己的动物园（能点的版本）：地图 + 在地图上做的事。
//  - 轮到你、还没做主行动：五张行动卡描绿边，点一张开始那个行动（建造走 placeMode，别的走 actMode）；
//    地图下面还有"拿 X 标记"：点了以后再点一张卡挪到 1 号位
//  - 放建筑（建造、免费饲养区、赞助商的独特建筑）：虚影跟着鼠标，R 键或滚轮转向，能放的位置描叶绿边
//  - 打动物：挑好一张动物以后，能住的饲养区亮起来，点一个就打出去
//  - 面板放在地图右边那栏（PlacePanel、ActPanel），不放地图上面：放上面会把地图往下挤
import { validateMainAction, validateMove, zooMap, type ActionType, type GameState, type HexId, type Seat } from "@ark/engine";
import { useEffect, useMemo, useRef } from "react";

import { send } from "../localGame";
import { animalMove, animalOptions, clearAct, modeForDecision, openToolkit, setAct, setSub, startAction, startXToken, TABLE_DECISIONS, useAct } from "./actMode";
import { cardHint, cardMoveFor } from "./decideMode";
import { MAP_BONUS_LABEL } from "../labels";
import { setDraft } from "./assocMode";
import { hexPoints, MAP_H, MAP_W } from "./geometry";
import { checkAt, clearPlace, hexAtPixel, hexesAt, legalSpots, moveFor, plan, rotate, startBuild, startFree, usePlace } from "./placeMode";
import { Building, ZooBoard } from "./ZooBoard";

export function ZooTable({ state, view, seat, actor, color }: { state: GameState; view: GameState; seat: Seat; actor: Seat | null; color: string }) {
    const place = usePlace((s) => s.mode);
    const hover = usePlace((s) => s.hover);
    const act = useAct((s) => s.mode);
    const svg = useRef<SVGSVGElement>(null);
    const mine = actor === seat;
    const active = place !== null && place.seat === seat && mine ? place : null;
    const acting = act !== null && act.seat === seat && mine ? act : null;

    // 有"免费饲养区"的决定：自动进放置
    const free = mine ? state.pending.find((d) => d.seat === seat && d.kind === "freeEnclosure") : undefined;
    useEffect(() => {
        const m = usePlace.getState().mode;
        if (free?.kind === "freeEnclosure" && (m === null || m.kind !== "free" || m.decision !== free.id)) startFree(seat, free.id, free.size);
        if (!free && m?.kind === "free") clearPlace();
    }, [free, seat]);

    // 要在桌面上接着做的决定（再打一只动物、接着抽、弃牌、手动结算、升级行动卡……）：自动进对应的模式。
    // 正在做的那个决定还在就不动（面板上"先做别的"切过去的也不会被拉回来）；做完了换下一个，都做完了退出
    const tableIds = mine
        ? state.pending
              .filter((d) => d.seat === seat && (TABLE_DECISIONS as readonly string[]).includes(d.kind))
              .map((d) => d.id)
              .join(",")
        : "";
    useEffect(() => {
        if (!mine) return; // 看别人的动物园时不动（操作的人的模式留着）
        const m = useAct.getState().mode;
        const cur = m !== null && "decision" in m && m.decision !== null ? m.decision : null;
        if (cur !== null && m!.seat === seat && state.pending.some((d) => d.id === cur && d.seat === seat)) return;
        const next = modeForDecision(state, seat);
        if (next) setAct(next);
        else if (cur !== null) clearAct();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tableIds]);

    // 换人、撤销、做完了以后，对不上的状态清掉
    const canMain = mine && validateMainAction(state, seat, 0) === null;
    useEffect(() => {
        const p = usePlace.getState().mode;
        if (p !== null && (p.seat !== actor || (p.kind === "build" && validateMainAction(state, p.seat, 0) !== null))) clearPlace();
        const a = useAct.getState().mode;
        if (a !== null && a.seat !== actor) clearAct();
        if (a !== null && !("decision" in a) && validateMainAction(state, a.seat, 0) !== null) clearAct();
    }, [actor, state]);

    // ---------- 放建筑 ----------

    const legal = useMemo(() => (active && active.type ? legalSpots(state, active) : []), [state, active]);
    const legalSet = useMemo(() => new Set(legal.flat()), [legal]);

    useEffect(() => {
        if (!active && !acting) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.target instanceof HTMLInputElement) return;
            if (active && (e.key === "r" || e.key === "R")) rotate(e.shiftKey ? -1 : 1);
            if (e.key === "Escape") {
                if (active && active.kind !== "free") clearPlace();
                else if (acting && !("decision" in acting)) clearAct();
            }
        };
        window.addEventListener("keydown", onKey);
        const el = svg.current;
        const onWheel = (e: WheelEvent) => {
            if (!usePlace.getState().mode?.type) return;
            e.preventDefault();
            rotate(e.deltaY > 0 ? 1 : -1);
        };
        if (active) el?.addEventListener("wheel", onWheel, { passive: false });
        return () => {
            window.removeEventListener("keydown", onKey);
            el?.removeEventListener("wheel", onWheel);
        };
    }, [active, acting]);

    const toHex = (e: React.PointerEvent | React.MouseEvent): HexId | null => {
        const ctm = svg.current?.getScreenCTM();
        if (!ctm) return null;
        const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
        if (pt.y > MAP_H) return null;
        return hexAtPixel(state, seat, pt.x, pt.y);
    };

    const ghost = active && active.type && hover ? hexesAt(active.type, active.rot, hover) : null;
    const ghostErr = ghost && active ? checkAt(state, active, ghost) : null;
    const map = zooMap(state.players[seat].map);

    const onPlaceClick = (e: React.MouseEvent) => {
        if (!active || !active.type) return;
        const at = toHex(e);
        if (at === null) return;
        const hexes = hexesAt(active.type, active.rot, at);
        if (checkAt(state, active, hexes) !== null) return;
        if (active.kind === "free" || active.kind === "sponsor" || active.kind === "manual") {
            if (send(seat, moveFor(active, hexes))) {
                clearPlace();
                if (active.kind === "sponsor" && !active.decision) clearAct();
            }
            return;
        }
        plan({ building: active.type, hexes }, state.players[seat].actionSlots.find((c) => c.type === "build")!.upgraded);
    };

    // ---------- 打动物：挑好的那只能住哪些饲养区 ----------

    const animalMode = acting && (acting.kind === "animals" || acting.kind === "playAnimal") && acting.pick ? acting : null;
    const homes = useMemo(() => {
        if (!animalMode || !animalMode.pick) return [];
        const pick = animalMode.pick;
        return animalOptions(state, animalMode).filter((o) => o.card === pick.card && o.from === pick.from);
    }, [state, animalMode]);

    const overlay = (
        <g className="zt-overlay">
            {active?.kind === "build" &&
                active.planned.map((b, i) => (
                    <g key={i} className="zt-planned">
                        <Building id={`zt-plan-${i}`} b={{ type: b.building, hexes: b.hexes, occupied: false }} map={map} />
                    </g>
                ))}
            {[...legalSet].map((h) => (
                <polygon key={h} className="zt-legal" points={hexPoints(map, h, 0.92)} />
            ))}
            {ghost && active?.type && (
                <g className={`zt-ghost ${ghostErr ? "bad" : "ok"}`}>
                    {ghostErr === null && <Building id="zt-ghost" b={{ type: active.type, hexes: ghost, occupied: false }} map={map} />}
                    {ghost.map((h) => (
                        <polygon key={h} className="zt-ghost-edge" points={hexPoints(map, h, 0.97)} />
                    ))}
                </g>
            )}
            {active && (
                <rect
                    x={0}
                    y={0}
                    width={MAP_W}
                    height={MAP_H}
                    fill="transparent"
                    style={{ cursor: active.type ? (ghostErr === null && ghost ? "pointer" : "not-allowed") : "default" }}
                    onPointerMove={(e) => {
                        const h = toHex(e);
                        if (h !== usePlace.getState().hover) usePlace.setState({ hover: h });
                    }}
                    onPointerLeave={() => usePlace.setState({ hover: null })}
                    onClick={onPlaceClick}
                />
            )}
            {animalMode &&
                homes.map((o) => {
                    const b = state.players[seat].buildings.find((x) => x.hexes.includes(o.at))!;
                    return (
                        <g
                            key={o.at}
                            className="zt-home"
                            role="button"
                            tabIndex={0}
                            aria-label="住进这个饲养区"
                            onClick={() => send(seat, animalMove(animalMode, o)) && (animalMode.kind === "animals" ? clearAct() : null)}
                            onKeyDown={(e) => e.key === "Enter" && send(seat, animalMove(animalMode, o)) && (animalMode.kind === "animals" ? clearAct() : null)}
                        >
                            {b.hexes.map((h) => (
                                <polygon key={h} points={hexPoints(map, h, 0.94)} />
                            ))}
                        </g>
                    );
                })}
        </g>
    );

    // ---------- 行动卡 ----------

    const xtoken = acting?.kind === "xtoken";
    // 决定、工具箱要点一张行动卡（升级、放倍数标记）
    const cardDecide = acting && cardMoveFor(acting, "cards") !== null ? acting : null;
    const cardReady = (t: ActionType) => {
        if (cardDecide && !active) {
            const mv = cardMoveFor(cardDecide, t);
            return mv !== null && validateMove(state, seat, mv) === null;
        }
        if (!canMain || active) return false;
        if (xtoken) return validateMove(state, seat, { t: "xToken", card: t }) === null;
        return acting === null;
    };
    const onCard = (t: ActionType) => {
        if (cardDecide) {
            const mv = cardMoveFor(cardDecide, t);
            if (mv && send(seat, mv) && cardDecide.kind === "toolkit") setSub(null);
            return;
        }
        if (xtoken) {
            if (send(seat, { t: "xToken", card: t })) clearAct();
            return;
        }
        if (t === "build") startBuild(seat);
        else startAction(seat, t);
    };
    const cardOn: ActionType | null =
        active?.kind === "build"
            ? "build"
            : acting && (acting.kind === "animals" || acting.kind === "cards" || acting.kind === "sponsors" || acting.kind === "association")
              ? acting.kind
              : null;

    // 支持保护项目：挑好档以后，地图左边没拿走的标记能点（拿哪个，旁边印着奖励）
    const draft = acting?.kind === "association" ? acting.draft : null;
    const left = zooMap(state.players[seat].map).leftSide;
    const tokenHot = draft
        ? (i: number) => ({
              on: draft.token === i,
              title: `拿这个标记：${MAP_BONUS_LABEL[left[i].bonus]}${left[i].recurring ? "（以后每次休息再拿）" : ""}`,
              onClick: () => setDraft(state, { token: i }),
          })
        : undefined;
    const canX = canMain && validateMove(state, seat, { t: "xToken", card: "cards" }) === null;
    // 工具箱：自己回合里随时能打开（补触发类的效果）
    const canTool = mine && state.phase === "actions" && state.turn === seat && acting === null && !active;
    const hint = cardHint(acting);

    return (
        <div className="zt">
            <ZooBoard ref={svg} p={view.players[seat]} color={color} overlay={overlay} cardReady={cardReady} cardOn={cardOn} onCard={onCard} xMode={xtoken} tokenHot={tokenHot} />
            {hint && !active && <p className="zt-hint zt-hint-do">{hint}</p>}
            {canTool && !canMain && (
                <p className="zt-hint">
                    主行动做完了。牌上还有要手动结算的效果？
                    <button className="lp-btn" onClick={() => openToolkit(seat)}>
                        工具箱
                    </button>
                </p>
            )}
            {canMain && !active && (acting === null || xtoken) && (
                <p className="zt-hint">
                    {xtoken ? "点一张行动卡：挪到 1 号位，拿 1 个 X 标记。" : "点一张行动卡开始（强度看它在第几格）。"}
                    {xtoken ? (
                        <button className="lp-btn lp-btn-ghost" onClick={clearAct}>
                            不拿了
                        </button>
                    ) : (
                        <>
                            <button className="lp-btn" onClick={() => startXToken(seat)} disabled={!canX} title={canX ? undefined : "X 标记已经有 5 个了"}>
                                拿 X 标记
                            </button>
                            <button className="lp-btn lp-btn-ghost" onClick={() => openToolkit(seat)}>
                                工具箱
                            </button>
                        </>
                    )}
                </p>
            )}
        </div>
    );
}

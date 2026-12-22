// 自己的动物园（能点的版本）：地图 + 在地图上做的事。
//  - 轮到你、还没做主行动：五张行动卡描绿边，点一张开始那个行动（cardControls.ts，顶上那一排也能点）
//  - 放建筑（建造、免费饲养区、赞助商的独特建筑）：虚影跟着鼠标，R 键或小窗上的"转向"按钮转向，能放的位置描叶绿边
//    （以前滚轮也能转，12-17 13:36 你说去掉：滚轮只用来滚页面）。
//    虚影、放上去的建筑，锚点那格画绿色小十字：转的时候这格不动。放上去的建筑旁边有转向、取消两个小图标（12-17 18:07），最后放的那个旁边还有确认（12-17 18:21）。
//    只放一个的（免费饲养区、独特建筑、动物能力、工具箱）多格建筑也一样：点下去先摆着，旁边确认、转向、取消（12-17 21:31）
//  - 打动物：挑好一张动物以后，能住的饲养区亮起来，点一个就打出去
//  - 放建筑的面板是能拖的小窗（PlacePanel.tsx），别的行动面板在底部悬浮框的行动栏（ActPanel）
import { validateMainAction, validateMove, zooMap, type GameState, type HexId, type Seat, type ZooMapData } from "@ark/engine";
import { useEffect, useMemo, useRef } from "react";

import { send } from "../localGame";
import { animalOptions, clearAct, modeForDecision, placeAnimal, setAct, TABLE_DECISIONS, useAct } from "./actMode";
import { clearStage, useEffectStage } from "./effectStage";
import { useCardControls } from "./cardControls";
import { MAP_BONUS_LABEL } from "../labels";
import { releaseEnclosures, setDraft } from "./assocMode";
import { moveInPending, setMoveFrom } from "./decideMode";
import { hexCenter, hexPoints, MAP_H, MAP_W } from "./geometry";
import { buildingLabel, RULE_ERROR_TEXT } from "../labels";
import {
    buildMove,
    checkAt,
    clearPlace,
    commitOne,
    confirmBuild,
    hexAtPixel,
    hexesAt,
    legalSpots,
    moveFor,
    nextPlannedRot,
    onMap,
    plannedOk,
    nextSpotRot,
    placeOne,
    plan,
    rotate,
    rotatePlanned,
    rotateSpot,
    spotHexes,
    startAbilityPlace,
    startFree,
    unplan,
    unspot,
    usePlace,
} from "./placeMode";
import { Building, ZooBoard } from "./ZooBoard";
import { markSeen, useFocused } from "./decisionFocus";

export function ZooTable({ state, view, seat, actor, color }: { state: GameState; view: GameState; seat: Seat; actor: Seat | null; color: string }) {
    const place = usePlace((s) => s.mode);
    const hover = usePlace((s) => s.hover);
    const act = useAct((s) => s.mode);
    const svg = useRef<SVGSVGElement>(null);
    const mine = actor === seat;
    const active = place !== null && place.seat === seat && mine ? place : null;
    const acting = act !== null && act.seat === seat && mine ? act : null;

    // 待决定（12-17 21:49）：好几个的时候在底部悬浮框里挑先做哪个（decisionFocus.ts），桌面上只做"正在做的那个"：
    //  - 免费饲养区、动物能力免费放建筑：进放建筑（放完一个排出新的接着放）
    //  - 再打一只动物、接着抽、弃牌、手动结算、升级行动卡……：进对应的行动面板
    //  - 别的（协会板、保护点轨、展示区上点的）：退出上面两种，桌面上亮那个决定能点的东西
    // 只有自己的动物园管这个（同时看所有人的动物园时，别人那几张不动）
    const focus = useFocused(state, mine ? seat : null);
    const focusKey = focus ? `${focus.id}:${focus.kind}` : "";
    useEffect(() => {
        if (!mine) return;
        markSeen(state, seat, focus?.id ?? null);
        const pm = usePlace.getState().mode;
        if (focus?.kind === "freeEnclosure") {
            if (pm?.kind !== "free" || pm.decision !== focus.id) startFree(seat, focus.id, focus.size, state);
        } else if (focus?.kind === "placeBuilding") {
            if (pm?.kind !== "ability" || pm.decision !== focus.id) startAbilityPlace(seat, focus.id, focus.buildings, state);
        } else if (pm?.kind === "free" || pm?.kind === "ability" || (pm?.kind === "sponsor" && pm.decision && pm.decision.id !== focus?.id)) clearPlace();

        const m = useAct.getState().mode;
        const cur = m !== null && "decision" in m && m.decision !== null ? m.decision : null;
        if (focus && (TABLE_DECISIONS as readonly string[]).includes(focus.kind)) {
            if (cur !== focus.id || m?.seat !== seat) {
                const next = modeForDecision(state, seat, focus.id);
                if (next) setAct(next);
            }
        } else if (cur !== null) clearAct();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [focusKey, mine, seat, act === null]);

    // 换人、撤销、做完了以后，对不上的状态清掉
    useEffect(() => {
        const p = usePlace.getState().mode;
        if (p !== null && (p.seat !== actor || (p.kind === "build" && validateMainAction(state, p.seat, 0, "build") !== null))) clearPlace();
        const a = useAct.getState().mode;
        if (a !== null && a.seat !== actor) clearAct();
        const st = useEffectStage.getState().stage;
        if (st !== null && st.seat !== actor) clearStage();
        // 主行动的模式（协会刚开始时 decision 是 null，也算）：主行动做过了就退出
        const mainMode = a !== null && (!("decision" in a) || (a.kind === "association" && a.decision === null));
        const card = a && (a.kind === "animals" || a.kind === "cards" || a.kind === "sponsors" || a.kind === "association") ? a.kind : undefined;
        if (mainMode && validateMainAction(state, a!.seat, 0, card) !== null) clearAct();
    }, [actor, state]);

    // ---------- 放建筑 ----------

    const legal = useMemo(() => (active && active.type ? legalSpots(state, active) : []), [state, active]);
    const legalSet = useMemo(() => new Set(legal.flat()), [legal]);

    useEffect(() => {
        if (!active && !acting) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.target instanceof HTMLInputElement) return;
            if (active && (e.key === "r" || e.key === "R")) rotate(e.shiftKey ? -1 : 1, state);
            if (e.key === "Escape") {
                if (active && active.kind !== "free" && active.kind !== "ability") clearPlace();
                else if (acting && !("decision" in acting)) clearAct();
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [active, acting, state]);

    const toHex = (e: React.PointerEvent | React.MouseEvent): HexId | null => {
        const ctm = svg.current?.getScreenCTM();
        if (!ctm) return null;
        const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
        if (pt.y > MAP_H) return null;
        return hexAtPixel(state, seat, pt.x, pt.y);
    };

    // 只放一个的多格建筑摆在地图上、等确认的那个
    const spottedHexes = active && active.kind !== "build" ? spotHexes(active) : null;
    const spotted = active && active.kind !== "build" && spottedHexes ? { mode: active, hexes: spottedHexes } : null;

    const ghost = active && active.type && hover ? hexesAt(active.type, active.rot, hover) : null;
    const ghostErr = ghost && active ? checkAt(state, active, ghost) : null;
    const map = zooMap(state.players[seat].map);

    const onPlaceClick = (e: React.MouseEvent) => {
        if (!active || !active.type) return;
        const at = toHex(e);
        if (at === null) return;
        const hexes = hexesAt(active.type, active.rot, at);
        // 放不下的地方也摆上去（12-17 23:48），不出确认按钮；地图外面不行
        if (!onMap(state, seat, hexes)) return;
        const ok = checkAt(state, active, hexes) === null;
        if (active.kind !== "build") {
            placeOne(active, at, hexes, ok);
            return;
        }
        plan({ building: active.type, hexes }, state.players[seat].actionSlots.find((c) => c.type === "build")!.upgraded, at, active.rot, state);
    };

    // ---------- 打动物：挑好的那只能住哪些饲养区 ----------

    const animalMode = acting && (acting.kind === "animals" || acting.kind === "playAnimal") && acting.pick ? acting : null;
    const homes = useMemo(() => {
        if (!animalMode || !animalMode.pick) return [];
        const pick = animalMode.pick;
        // 地图上只亮能住的饲养区（群集动物和谁住一起在右边动物那一列里点，M4-3-1）
        return animalOptions(state, animalMode).filter((o) => o.card === pick.card && o.from === pick.from && o.at !== undefined);
    }, [state, animalMode]);

    // 放归野外放走的那只选好了、能翻的饲养区不止一个：地图上亮出来点（12-18 02:33）
    const assocDraft = acting?.kind === "association" ? acting.draft : null;
    const flipDraft = assocDraft && assocDraft.release !== null ? assocDraft : null;
    const flipHomes = flipDraft && flipDraft.release !== null ? releaseEnclosures(state, seat, flipDraft.release) : [];
    if (flipHomes.length < 2) flipHomes.length = 0;
    // 搬动物进特殊饲养区：有一只能从好几个饲养区搬，地图上亮出来点（12-18 10:50）
    const movePending = acting?.kind === "decide" && acting.dkind === "moveIn" ? moveInPending(state, acting) : null;

    const spotOk = spotted !== null && spotted !== undefined && validateMove(state, seat, moveFor(spotted.mode, spotted.hexes)) === null;
    const overlay = (
        <g className="zt-overlay">
            {[...legalSet].map((h) => (
                <polygon key={h} className="zt-legal" points={hexPoints(map, h, 0.92)} />
            ))}
            {active?.kind === "build" &&
                active.planned.map((b, i) => (
                    <g key={i} className={`zt-planned${plannedOk(state, active, i) ? "" : " bad"}`}>
                        <Building id={`zt-plan-${i}`} b={{ type: b.building, hexes: b.hexes, occupied: false }} map={map} />
                        {active.anchors[i] && <Pivot map={map} at={active.anchors[i].at} />}
                    </g>
                ))}
            {ghost && active?.type && hover && (
                <g className={`zt-ghost ${ghostErr ? "bad" : "ok"}`}>
                    {ghostErr === null && <Building id="zt-ghost" b={{ type: active.type, hexes: ghost, occupied: false }} map={map} />}
                    {ghost.map((h) => (
                        <polygon key={h} className="zt-ghost-edge" points={hexPoints(map, h, 0.97)} />
                    ))}
                    <Pivot map={map} at={hover} />
                </g>
            )}
            {active && (
                <rect
                    x={0}
                    y={0}
                    width={MAP_W}
                    height={MAP_H}
                    fill="transparent"
                    style={{ cursor: active.type ? (ghost && onMap(state, seat, ghost) ? "pointer" : "not-allowed") : "default" }}
                    onPointerMove={(e) => {
                        const h = toHex(e);
                        if (h !== usePlace.getState().hover) usePlace.setState({ hover: h });
                    }}
                    onPointerLeave={() => usePlace.setState({ hover: null })}
                    onClick={onPlaceClick}
                />
            )}
            {active?.kind === "build" &&
                active.planned.map((b, i) => {
                    const name = buildingLabel(b.building);
                    const r = map.layout.size * 0.5;
                    // 确认（12-17 18:21）：只放在最后放上去的那个建筑旁边，点了就和小窗里的"建造"一样
                    const last = i === active.planned.length - 1;
                    const why = last ? validateMove(state, seat, buildMove(active)) : null;
                    // 转到放不下的方向时不出确认（12-17 23:25）
                    const tools = [
                        last && why === null && (
                            <MapTool key="ok" r={r} label="确认建造" onClick={() => confirmBuild(active)} ok>
                                <OkIcon r={r} />
                            </MapTool>
                        ),
                        // 顺时针、逆时针两个（12-18 13:02），箭头和转的方向一致
                        nextPlannedRot(state, active, i) !== null && (
                            <MapTool key="turn" r={r} label={`把${name}顺时针转一下`} onClick={() => rotatePlanned(state, i, 1)}>
                                <TurnIcon r={r} dir={1} />
                            </MapTool>
                        ),
                        nextPlannedRot(state, active, i) !== null && (
                            <MapTool key="turn-ccw" r={r} label={`把${name}逆时针转一下`} onClick={() => rotatePlanned(state, i, -1)}>
                                <TurnIcon r={r} dir={-1} />
                            </MapTool>
                        ),
                        <MapTool key="no" r={r} label={`不造${name}了`} onClick={() => unplan(i)} danger>
                            <NoIcon r={r} />
                        </MapTool>,
                    ];
                    return <ToolColumn key={`t${i}`} map={map} hexes={b.hexes} tools={tools} />;
                })}
            {spotted && (
                // 只放一个的多格建筑：摆着等确认（12-17 21:31）
                <>
                    <g className={`zt-planned${spotOk ? "" : " bad"}`}>
                        <Building id="zt-spot" b={{ type: spotted.mode.type!, hexes: spotted.hexes, occupied: false }} map={map} />
                        <Pivot map={map} at={spotted.mode.spot!.at} />
                    </g>
                    <ToolColumn
                        map={map}
                        hexes={spotted.hexes}
                        tools={(() => {
                            const r = map.layout.size * 0.5;
                            const name = buildingLabel(spotted.mode.type!);
                            return [
                                spotOk && (
                                    <MapTool key="ok" r={r} label={`放${name}`} onClick={() => commitOne(spotted.mode)} ok>
                                        <OkIcon r={r} />
                                    </MapTool>
                                ),
                                nextSpotRot(state, spotted.mode) !== null && (
                                    <MapTool key="turn" r={r} label={`把${name}顺时针转一下`} onClick={() => rotateSpot(state, 1)}>
                                        <TurnIcon r={r} dir={1} />
                                    </MapTool>
                                ),
                                nextSpotRot(state, spotted.mode) !== null && (
                                    <MapTool key="turn-ccw" r={r} label={`把${name}逆时针转一下`} onClick={() => rotateSpot(state, -1)}>
                                        <TurnIcon r={r} dir={-1} />
                                    </MapTool>
                                ),
                                <MapTool key="no" r={r} label={`换个地方放${name}`} onClick={unspot} danger>
                                    <NoIcon r={r} />
                                </MapTool>,
                            ];
                        })()}
                    />
                </>
            )}
            {animalMode &&
                homes.map((o) => {
                    const b = state.players[seat].buildings.find((x) => x.hexes.includes(o.at!))!;
                    return (
                        <g
                            key={o.at}
                            className={`zt-home${animalMode.staged?.at === o.at && animalMode.staged?.card === o.card ? " on" : ""}`}
                            role="button"
                            tabIndex={0}
                            aria-label="住进这个饲养区"
                            onClick={() => placeAnimal(animalMode, o)}
                            onKeyDown={(e) => e.key === "Enter" && placeAnimal(animalMode, o)}
                        >
                            {b.hexes.map((h) => (
                                <polygon key={h} points={hexPoints(map, h, 0.94)} />
                            ))}
                        </g>
                    );
                })}
            {movePending &&
                movePending.hexes.map((at) => {
                    const b = state.players[seat].buildings.find((x) => x.hexes.includes(at))!;
                    return (
                        <g
                            key={at}
                            className="zt-home"
                            role="button"
                            tabIndex={0}
                            aria-label="从这个饲养区搬"
                            onClick={() => setMoveFrom(movePending.card, at)}
                            onKeyDown={(e) => e.key === "Enter" && setMoveFrom(movePending.card, at)}
                        >
                            {b.hexes.map((h) => (
                                <polygon key={h} points={hexPoints(map, h, 0.94)} />
                            ))}
                        </g>
                    );
                })}
            {/* 放归野外：翻哪个饲养区回空，能翻的不止一个时亮出来点（12-18 02:33） */}
            {flipDraft &&
                flipHomes.map((at) => {
                    const b = state.players[seat].buildings.find((x) => x.hexes.includes(at))!;
                    const on = flipDraft.enclosure !== undefined && b.hexes.includes(flipDraft.enclosure);
                    return (
                        <g
                            key={at}
                            className={`zt-home${on ? " on" : ""}`}
                            role="button"
                            tabIndex={0}
                            aria-label="放走以后翻回空的这个饲养区"
                            onClick={() => setDraft(state, { enclosure: at })}
                            onKeyDown={(e) => e.key === "Enter" && setDraft(state, { enclosure: at })}
                        >
                            {b.hexes.map((h) => (
                                <polygon key={h} points={hexPoints(map, h, 0.94)} />
                            ))}
                        </g>
                    );
                })}
        </g>
    );

    // ---------- 行动卡（和顶上那一排共用） ----------

    const cards = useCardControls(state, seat, actor);

    // 支持保护项目：挑好档以后，地图左边没拿走的标记能点（拿哪个，旁边印着奖励）
    // 面板上只选档（12-18 02:13）：档选好了就亮。放归野外的放走哪只在动物那一列点，和拿哪个标记先点哪个都行（12-18 02:28）
    const draft0 = acting?.kind === "association" ? acting.draft : null;
    const draft = draft0 && draft0.slot !== null ? draft0 : null;
    const left = zooMap(state.players[seat].map).leftSide;
    const tokenHot = draft
        ? (i: number) => ({
              on: draft.token === i,
              title: `拿这个标记：${MAP_BONUS_LABEL[left[i].bonus]}${left[i].recurring ? "（以后每次休息再拿）" : ""}`,
              onClick: () => setDraft(state, { token: i }),
          })
        : undefined;
    return (
        <div className="zt">
            <ZooBoard
                ref={svg}
                p={view.players[seat]}
                state={view}
                color={color}
                overlay={overlay}
                cardReady={cards?.ready}
                cardStrength={cards?.strength}
                cardBoosted={cards?.boosted}
                cardOn={cards?.on ?? null}
                onCard={cards?.click}
                xMode={cards?.xMode}
                tokenHot={tokenHot}
            />
        </div>
    );
}

/** 转的时候不动的那格（最左上那格）：绿色小十字 */
function Pivot({ map, at }: { map: ZooMapData; at: HexId }) {
    const c = hexCenter(map, at);
    const a = map.layout.size * 0.3;
    const d = `M ${c.x - a} ${c.y} H ${c.x + a} M ${c.x} ${c.y - a} V ${c.y + a}`;
    return (
        <g className="zt-pivot" aria-hidden>
            <path className="zt-pivot-under" d={d} />
            <path className="zt-pivot-line" d={d} />
        </g>
    );
}

/** 放上去的建筑旁边，转向、取消图标放哪：最右边那格的右边（挨着地图右边就放左边） */
function toolSpot(map: ZooMapData, hexes: readonly HexId[]): { x: number; y: number } {
    const cs = hexes.map((h) => hexCenter(map, h));
    const right = Math.max(...cs.map((c) => c.x));
    const left = Math.min(...cs.map((c) => c.x));
    const y = cs.reduce((s, c) => s + c.y, 0) / cs.length;
    const gap = map.layout.size * 1.35;
    const x = right + gap < MAP_W - map.layout.size ? right + gap : left - gap;
    return { x, y };
}

/** 放上去的建筑旁边的一列小图标：竖着排，整列的中间对着建筑的中间 */
function ToolColumn({ map, hexes, tools }: { map: ZooMapData; hexes: readonly HexId[]; tools: React.ReactNode[] }) {
    const at = toolSpot(map, hexes);
    const shown = tools.filter(Boolean);
    const step = map.layout.size * 0.5 * 2.3;
    return (
        <g>
            {shown.map((t, k) => (
                <g key={k} transform={`translate(${at.x} ${at.y + (k - (shown.length - 1) / 2) * step})`}>
                    {t}
                </g>
            ))}
        </g>
    );
}

const OkIcon = ({ r }: { r: number }) => <path className="zt-tool-ico" d={`M ${-r * 0.4} ${r * 0.02} L ${-r * 0.12} ${r * 0.32} L ${r * 0.42} ${-r * 0.3}`} />;
/**
 * 转向图标：一段 3/4 圆弧，箭头在弧的末端，顺着转的方向（12-18 13:02）。
 * dir = 1 顺时针（屏幕上 y 朝下，角度变大就是顺时针），-1 逆时针（左右镜像）
 */
const TurnIcon = ({ r, dir }: { r: number; dir: 1 | -1 }) => {
    const R = r * 0.4;
    const deg = Math.PI / 180;
    const a0 = 150 * deg;
    const a1 = a0 + 270 * deg;
    // 逆时针：x 取反（左右镜像），圆弧的绕向也跟着反过来（sweep 0）。不用 transform，CSS 会盖掉它
    const p = (a: number) => [dir * R * Math.cos(a), R * Math.sin(a)] as const;
    const [sx, sy] = p(a0);
    const [ex, ey] = p(a1);
    // 箭头：顺着切线往前一点是尖，两边沿半径方向张开
    const [tx, ty] = [dir * -Math.sin(a1), Math.cos(a1)];
    const [nx, ny] = [dir * Math.cos(a1), Math.sin(a1)];
    const tip = [ex + tx * r * 0.26, ey + ty * r * 0.26];
    const b1 = [ex - tx * r * 0.04 + nx * r * 0.2, ey - ty * r * 0.04 + ny * r * 0.2];
    const b2 = [ex - tx * r * 0.04 - nx * r * 0.2, ey - ty * r * 0.04 - ny * r * 0.2];
    return (
        <>
            <path className="zt-tool-ico" d={`M ${sx} ${sy} A ${R} ${R} 0 1 ${dir === 1 ? 1 : 0} ${ex} ${ey}`} />
            <path className="zt-tool-tip" d={`M ${tip[0]} ${tip[1]} L ${b1[0]} ${b1[1]} L ${b2[0]} ${b2[1]} Z`} />
        </>
    );
};
const NoIcon = ({ r }: { r: number }) => <path className="zt-tool-ico" d={`M ${-r * 0.36} ${-r * 0.36} L ${r * 0.36} ${r * 0.36} M ${r * 0.36} ${-r * 0.36} L ${-r * 0.36} ${r * 0.36}`} />;

function MapTool({
    r,
    label,
    onClick,
    danger,
    ok,
    off,
    children,
}: {
    r: number;
    label: string;
    onClick: () => void;
    danger?: boolean;
    /** 确认：绿底白勾 */
    ok?: boolean;
    /** 点不了（比如钱不够）：灰的，鼠标停上去看原因 */
    off?: boolean;
    children: React.ReactNode;
}) {
    const go = () => {
        if (!off) onClick();
    };
    return (
        <g
            className={`zt-tool${danger ? " danger" : ""}${ok ? " ok" : ""}${off ? " off" : ""}`}
            role="button"
            tabIndex={0}
            aria-label={label}
            aria-disabled={off || undefined}
            onClick={(e) => {
                e.stopPropagation();
                go();
            }}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), go())}
        >
            <title>{label}</title>
            <circle r={r} />
            {children}
        </g>
    );
}

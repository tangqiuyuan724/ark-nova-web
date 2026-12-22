// 房间页（#/room/ABCDE）：开局前是等人的房间（座位、房间码和链接、房主的开局设置），开局以后是桌面（M2 的 GameScreen，联机模式）。
// 打开这一页就进房间：要登录；能坐就坐，坐不了（开了局、满了）就旁观，服务器决定。#/room/ABCDE/watch 是只看不坐。
import { seatsToAct } from "@ark/engine";
import { useEffect, useState } from "react";

import { openAccountDialog, useAccount } from "../../app/account";
import { Shell } from "../../app/Shell";
import { href, navigate } from "../../app/router";
import { playerColor } from "../../local/colors";
import { GameScreen } from "../../local/GameScreen";
import { useLocalGame } from "../../local/localGame";
import { MapChooser } from "../../local/MapChooser";
import { DEFAULT_MAP_SETUP, mapOptions } from "../../local/mapSetup";
import "../../local/local.css";
import { addBot, clearError, enterRoom, leaveRoom, removeBot, setSpectate, startGame, useOnline } from "../../online/net";
import type { BotSpeed, RoomMetaJson } from "../../online/types";
import { RoomChat } from "./RoomChat";
import "./room.css";

export function RoomPage({ code, watch }: { code: string; watch: boolean }) {
    const account = useAccount((s) => s.account);
    const checking = useAccount((s) => s.checking);
    const room = useOnline((s) => s.room);
    const joining = useOnline((s) => s.joining);
    const error = useOnline((s) => s.error);
    const meta = useOnline((s) => s.meta);
    const table = useLocalGame((s) => s.online !== null && s.state !== null);
    const here = room !== null && room.roomId === code;

    // 刚打开这一页：上次留下的"进不了"的提示不算数（不在房间里时才清，免得清掉房主刚看到的拒绝原因）
    useEffect(() => {
        if (useOnline.getState().room === null) clearError();
    }, [code]);

    // 登录着、不在这个房间、也没出错：进去
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        if (checking) return;
        if (account === null) {
            openAccountDialog("login", "进房间要先登录");
            return;
        }
        const s = useOnline.getState();
        if (s.joining || (s.room !== null && s.room.roomId === code)) return;
        if (s.error !== null && s.code === code) return;
        void enterRoom(code, watch);
    }, [account?.id, checking, code, watch, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

    useTurnTitle(code);

    if (here && table) {
        return (
            <div className="lp">
                <Reconnecting />
                <GameScreen />
                <RoomChat mode="dock" />
            </div>
        );
    }

    return (
        <Shell>
            {account === null && !checking ? (
                <Panel title={`房间 ${code}`}>
                    <p>进房间要先登录。还没有账户就注册一个（要邀请码，向管理员要）。</p>
                    <div className="room-actions">
                        <button type="button" className="lp-btn lp-btn-main" onClick={() => openAccountDialog("login", "进房间要先登录")}>
                            登录
                        </button>
                        <a className="lp-btn lp-btn-ghost" href={href({ name: "home" })}>
                            回首页
                        </a>
                    </div>
                </Panel>
            ) : error !== null && !here ? (
                <Panel title={`房间 ${code}`}>
                    <p>{error}</p>
                    <div className="room-actions">
                        <button
                            type="button"
                            className="lp-btn lp-btn-main"
                            onClick={() => {
                                clearError();
                                setAttempt((n) => n + 1);
                            }}
                        >
                            再试一次
                        </button>
                        <a className="lp-btn lp-btn-ghost" href={href({ name: "home" })} onClick={clearError}>
                            回首页
                        </a>
                    </div>
                </Panel>
            ) : !here || meta === null ? (
                <Panel title={`房间 ${code}`}>
                    <p className="room-wait">{joining ? "正在进房间……" : "正在连接……"}</p>
                </Panel>
            ) : meta.phase === "waiting" ? (
                <WaitingRoom code={code} meta={meta} me={room!.sessionId} />
            ) : (
                <Panel title={`房间 ${code}`}>
                    <p className="room-wait">正在拿局面……</p>
                </Panel>
            )}
        </Shell>
    );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <section className="lp-panel room-panel">
            <h1 className="room-title">{title}</h1>
            {children}
        </section>
    );
}

/** 断线重连时桌面上方的一条 */
function Reconnecting() {
    const reconnecting = useOnline((s) => s.reconnecting);
    if (!reconnecting) return null;
    return (
        <div className="lp-notice lp-notice-error room-reconnect" role="status">
            <span>连接断了，正在重连……连上以前点了不算</span>
        </div>
    );
}

/** 轮到我了：标签页标题换成"该你了"；在别的标签页时一闪一闪 */
function useTurnTitle(code: string) {
    const myTurn = useLocalGame((s) => s.online !== null && s.online.you !== null && s.state !== null && s.state.phase !== "ended" && seatsToAct(s.state).includes(s.online.you));
    useEffect(() => {
        const base = `房间 ${code} · 方舟动物园`;
        if (!myTurn) {
            document.title = base;
            return;
        }
        let on = true;
        document.title = "该你了 · 方舟动物园";
        const timer = setInterval(() => {
            if (document.visibilityState === "visible") {
                document.title = "该你了 · 方舟动物园";
                return;
            }
            on = !on;
            document.title = on ? "【该你了】" : base;
        }, 1000);
        return () => {
            clearInterval(timer);
            document.title = "方舟动物园";
        };
    }, [myTurn, code]);
}

const SPEEDS: { value: BotSpeed; label: string }[] = [
    { value: "slow", label: "慢" },
    { value: "normal", label: "中" },
    { value: "fast", label: "快" },
];

const MAX_SEATS = 4;

/** 开局前：房间码和链接、座位、房主的开局设置 */
function WaitingRoom({ code, meta, me }: { code: string; meta: RoomMetaJson; me: string }) {
    const host = meta.hostSessionId === me;
    const players = Object.entries(meta.players)
        .map(([id, p]) => ({ id, ...p }))
        .sort((a, b) => a.seat - b.seat);
    const seated = players.some((p) => p.id === me);
    const bots = players.filter((p) => p.bot).length;
    const spectators = Object.values(meta.spectators ?? {});
    const [promo, setPromo] = useState(false);
    const [marine, setMarine] = useState(false);
    const [variantCards, setVariantCards] = useState(false);
    const [mapSetup, setMapSetup] = useState(DEFAULT_MAP_SETUP);
    const [botSpeed, setBotSpeed] = useState<BotSpeed>("normal");
    const [copied, setCopied] = useState(false);
    const link = `${location.origin}${location.pathname}${href({ name: "room", code })}`;

    const copy = () => {
        navigator.clipboard?.writeText(link).then(
            () => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1600);
            },
            () => window.prompt("复制这个链接发给朋友", link),
        );
    };
    const leave = () => {
        leaveRoom();
        navigate({ name: "home" });
    };

    return (
        <div className="room">
            <section className="room-ticket" aria-label="房间码">
                <div className="room-ticket-main">
                    <span className="room-ticket-label">房间码</span>
                    <b className="room-code ark-code">{code}</b>
                </div>
                <div className="room-ticket-stub">
                    <button type="button" className="lp-btn lp-btn-main" onClick={copy}>
                        {copied ? "复制好了" : "复制链接"}
                    </button>
                    <small>发给朋友，点开就能进来</small>
                </div>
            </section>

            <section className="lp-panel room-seats" aria-labelledby="seats-h">
                <h2 id="seats-h" className="lp-h">
                    座位 <small>{players.length}/{MAX_SEATS}</small>
                </h2>
                <ol className="seats">
                    {Array.from({ length: MAX_SEATS }, (_, i) => {
                        const p = players.find((x) => x.seat === i);
                        const color = playerColor(i);
                        if (!p) {
                            const firstEmpty = !players.some((x) => x.seat === i) && Array.from({ length: i }, (_, j) => j).every((j) => players.some((x) => x.seat === j));
                            return (
                                <li key={i} className="seat empty" style={{ "--who": color } as React.CSSProperties}>
                                    <span className="seat-name">空座位</span>
                                    {host && firstEmpty && (
                                        <button type="button" className="lp-btn" onClick={() => void addBot()}>
                                            加一个电脑
                                        </button>
                                    )}
                                </li>
                            );
                        }
                        return (
                            <li key={i} className={`seat${p.id === me ? " me" : ""}`} style={{ "--who": color } as React.CSSProperties}>
                                <span className={`seat-dot${p.connected || p.bot ? " on" : ""}`} title={p.bot ? "电脑" : p.connected ? "在线" : "断线了"} aria-hidden />
                                <span className="seat-name">
                                    {p.nickname}
                                    {p.id === me && <small>你</small>}
                                    {p.id === meta.hostSessionId && <small>房主</small>}
                                    {p.bot && <small>电脑（随机走）</small>}
                                    {!p.bot && !p.connected && <small>断线了</small>}
                                </span>
                                {host && p.bot && (
                                    <button type="button" className="lp-btn lp-btn-ghost" onClick={() => void removeBot(p.seat)}>
                                        移走
                                    </button>
                                )}
                            </li>
                        );
                    })}
                </ol>
                {spectators.length > 0 && (
                    <p className="room-spectators">
                        在旁观：{spectators.map((s) => s.nickname).join("、")}
                    </p>
                )}
                {!seated && <p className="room-spectators">你在旁观，开局以后能看公开的信息。</p>}
            </section>

            <section className="lp-panel room-setup" aria-labelledby="setup-h">
                <h2 id="setup-h" className="lp-h">开局设置</h2>
                {host ? (
                    <>
                        <label className="room-opt">
                            <input type="checkbox" checked={promo} onChange={(e) => setPromo(e.target.checked)} />
                            <span>
                                加推广牌
                                <small>水豚等 3 张，默认不加</small>
                            </span>
                        </label>
                        <label className="room-opt">
                            <input type="checkbox" checked={marine} onChange={(e) => setMarine(e.target.checked)} />
                            <span>海洋世界</span>
                        </label>
                        <label className="room-opt">
                            <input type="checkbox" checked={variantCards} onChange={(e) => setVariantCards(e.target.checked)} />
                            <span>变体行动卡</span>
                        </label>
                        <div className="room-opt">
                            <span>地图</span>
                            <MapChooser setup={mapSetup} onChange={setMapSetup} />
                        </div>
                        <label className="room-opt">
                            <input type="checkbox" checked={meta.allowSpectate} onChange={(e) => void setSpectate(e.target.checked)} />
                            <span>
                                允许旁观
                                <small>登录了的人能进来看公开的信息。开局以后也能改</small>
                            </span>
                        </label>
                        {bots > 0 && (
                            <div className="room-opt">
                                <span>
                                    电脑走得多快
                                    <small>每一步之间停多久</small>
                                </span>
                                <div className="lp-segment" role="radiogroup" aria-label="电脑走得多快">
                                    {SPEEDS.map((s) => (
                                        <button key={s.value} type="button" role="radio" aria-checked={botSpeed === s.value} className={botSpeed === s.value ? "on" : ""} onClick={() => setBotSpeed(s.value)}>
                                            {s.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                        <RoomError />
                        <div className="room-actions">
                            <button
                                type="button"
                                className="lp-btn lp-btn-main room-start"
                                disabled={players.length < 2}
                                onClick={() => void startGame({ promo, marine, variantCards, botSpeed, allowSpectate: meta.allowSpectate, ...mapOptions(mapSetup) })}
                                title={players.length < 2 ? "至少要 2 个人。可以加一个电脑" : undefined}
                            >
                                {players.length < 2 ? "还差一个人" : `开局（${players.length} 人）`}
                            </button>
                            <button type="button" className="lp-btn lp-btn-ghost" onClick={leave}>
                                离开房间
                            </button>
                        </div>
                    </>
                ) : (
                    <>
                        <p className="room-wait">等房主开局。{meta.allowSpectate ? "这一局允许旁观。" : "这一局不让旁观。"}</p>
                        <RoomError />
                        <div className="room-actions">
                            <button type="button" className="lp-btn lp-btn-ghost" onClick={leave}>
                                离开房间
                            </button>
                        </div>
                    </>
                )}
            </section>
            <RoomChat mode="panel" />
        </div>
    );
}

function RoomError() {
    const error = useOnline((s) => s.error);
    if (error === null) return null;
    return (
        <p className="lp-notice lp-notice-error room-error" role="alert">
            <span>{error}</span>
            <button type="button" className="lp-btn lp-btn-ghost" onClick={clearError}>
                知道了
            </button>
        </p>
    );
}

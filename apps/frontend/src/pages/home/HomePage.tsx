// 首页（大厅）：上面是开房间、房间码进入的"门票"；下面左边我的对局，右边正在进行的对局。
// 没登录也能看这一页（图鉴、本地试玩不用登录）；开房间、进房间、旁观要先登录。
import { useState } from "react";

import { requireLogin, useAccount } from "../../app/account";
import { Shell } from "../../app/Shell";
import { href, navigate } from "../../app/router";
import { playerColor } from "../../local/colors";
import { clearError, createRoom, useOnline } from "../../online/net";
import { abandonGame, hideGame, useLobby, useMyGames } from "../../online/lists";
import type { LobbyGame, MyGame } from "../../online/types";
import "./home.css";

export function HomePage() {
    const account = useAccount((s) => s.account);
    const joining = useOnline((s) => s.joining);
    const error = useOnline((s) => s.error);
    const mine = useMyGames(account?.id ?? null);
    const lobby = useLobby();

    const open = (bot: boolean) =>
        requireLogin(async () => {
            const code = await createRoom(bot);
            if (code !== null) navigate({ name: "room", code });
        }, "开房间要先登录");

    return (
        <Shell>
            <section className="home-hero">
                <div className="home-copy">
                    <h1>方舟动物园</h1>
                    <p>和朋友在线建一座动物园。2～4 人，开个房间把链接发给他们就行。</p>
                </div>

                <div className="ticket" aria-label="进房间">
                    <div className="ticket-main">
                        <h2>开一个房间</h2>
                        <p className="ticket-note">开好以后把链接发给朋友，点开就能进来</p>
                        <div className="ticket-row">
                            <button type="button" className="lp-btn lp-btn-main" disabled={joining} onClick={() => open(false)}>
                                开房间
                            </button>
                            <button type="button" className="lp-btn" disabled={joining} onClick={() => open(true)} title="房间里先坐一个随机走的电脑，进去以后还能加、能移走">
                                和电脑打
                            </button>
                        </div>
                    </div>
                    <div className="ticket-stub">
                        <JoinByCode disabled={joining} />
                    </div>
                </div>
                {(error || joining) && (
                    <p className={`lp-notice ${error ? "lp-notice-error" : "lp-notice-info"} home-notice`} role={error ? "alert" : "status"}>
                        <span>{error ?? "正在开房间……"}</span>
                        {error && (
                            <button type="button" className="lp-btn lp-btn-ghost" onClick={clearError}>
                                知道了
                            </button>
                        )}
                    </p>
                )}
            </section>

            <div className="home-lists">
                <section className="lp-panel home-list" aria-labelledby="mine-h">
                    <h2 id="mine-h" className="lp-h">我的对局</h2>
                    {account === null ? (
                        <p className="home-empty">
                            {"登录以后，你坐过的对局都在这里，换了电脑也看得到。"}
                            <button type="button" className="ark-link" onClick={() => requireLogin(() => undefined)}>
                                登录
                            </button>
                        </p>
                    ) : mine === null ? (
                        <p className="home-empty">正在拿……</p>
                    ) : mine.length === 0 ? (
                        <p className="home-empty">还没打过。开一个房间吧。</p>
                    ) : (
                        <ul className="games">
                            {mine.map((g) => (
                                <MyRow key={g.code} game={g} />
                            ))}
                        </ul>
                    )}
                </section>

                <section className="lp-panel home-list" aria-labelledby="live-h">
                    <h2 id="live-h" className="lp-h">正在进行的对局</h2>
                    {account === null ? (
                        <p className="home-empty">登录以后能看到大家正在打的局，点进去旁观。</p>
                    ) : lobby.filter((g) => !g.mine).length === 0 ? (
                        <p className="home-empty">现在没有别人在打。</p>
                    ) : (
                        <ul className="games">
                            {lobby
                                .filter((g) => !g.mine)
                                .map((g) => (
                                    <LiveRow key={g.code} game={g} />
                                ))}
                        </ul>
                    )}
                </section>
            </div>

            <p className="home-also">
                不联网也能玩：<a href={href({ name: "local" })}>本地试玩</a>，一台电脑大家轮流点。{"想先认认牌："}
                <a href={href({ name: "codex" })}>图鉴</a>。
            </p>
        </Shell>
    );
}

/** 房间码：5 位，字母和数字（没有 I、O、0、1） */
function JoinByCode({ disabled }: { disabled: boolean }) {
    const [code, setCode] = useState("");
    const clean = code.toUpperCase().replace(/[^A-Z2-9]/g, "").slice(0, 5);
    const go = () => requireLogin(() => navigate({ name: "room", code: clean }), "进房间要先登录");
    return (
        <form
            className="ticket-join"
            onSubmit={(e) => {
                e.preventDefault();
                if (clean.length === 5) go();
            }}
        >
            <label htmlFor="room-code">有房间码</label>
            <input
                id="room-code"
                className="ticket-code ark-code"
                value={clean}
                onChange={(e) => setCode(e.target.value)}
                placeholder="ABCDE"
                autoComplete="off"
                spellCheck={false}
                inputMode="text"
                aria-describedby="room-code-hint"
            />
            <small id="room-code-hint">朋友发来的链接直接点开也行</small>
            <button type="submit" className="lp-btn lp-btn-main" disabled={disabled || clean.length !== 5}>
                进入
            </button>
        </form>
    );
}

/** 几位玩家的小色块 + 名字 */
function Players({ players, you }: { players: { seat: number; nickname: string; bot?: boolean }[]; you?: number }) {
    return (
        <span className="games-players">
            {players.map((p) => (
                <span key={p.seat} className={`games-player${p.seat === you ? " me" : ""}`} style={{ "--who": playerColor(p.seat) } as React.CSSProperties}>
                    {p.nickname}
                    {p.bot ? <small>电脑</small> : null}
                </span>
            ))}
        </span>
    );
}

function when(iso: string | null): string {
    if (iso === null) return "";
    const d = new Date(iso);
    const today = new Date();
    const time = d.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
    if (d.toDateString() === today.toDateString()) return `今天 ${time}`;
    return `${d.getMonth() + 1}-${d.getDate()} ${time}`;
}

function MyRow({ game }: { game: MyGame }) {
    const finished = game.outcome.status === "ended";
    const abandoned = game.abandonedAt !== null;
    const myTurn = !finished && !abandoned && game.outcome.acting.includes(game.mySeat);
    const rank = game.outcome.ranks[game.mySeat];
    return (
        <li className={`games-row${myTurn ? " turn" : ""}${finished || abandoned ? " done" : ""}`}>
            <b className="games-code ark-code">{game.code}</b>
            <div className="games-body">
                <Players players={game.seats} you={game.mySeat} />
                <span className="games-meta">
                    {abandoned
                        ? "弃局了"
                        : finished
                          ? `打完了，你第 ${rank} 名，${game.outcome.scores[game.mySeat]} 分`
                          : myTurn
                            ? "该你了"
                            : game.steps === 0
                              ? "还没开局"
                              : `走了 ${game.steps} 步`}
                    {game.lastMoveAt && <small>{when(game.lastMoveAt)}</small>}
                </span>
            </div>
            <span className="games-actions">
                {!finished && !abandoned && (
                    <a className={`lp-btn${myTurn ? " lp-btn-main" : ""}`} href={href({ name: "room", code: game.code })}>
                        回到房间
                    </a>
                )}
                {game.canAbandon && (
                    <button
                        type="button"
                        className="lp-btn lp-btn-ghost"
                        onClick={() => {
                            if (window.confirm(`弃掉 ${game.code} 这一局？弃了以后谁都不能再进来接着打`)) void abandonGame(game.code);
                        }}
                    >
                        弃局
                    </button>
                )}
                {(finished || abandoned) && (
                    <button type="button" className="lp-btn lp-btn-ghost" onClick={() => void hideGame(game.code)} title="从这个列表里拿掉">
                        隐藏
                    </button>
                )}
            </span>
        </li>
    );
}

function LiveRow({ game }: { game: LobbyGame }) {
    return (
        <li className="games-row">
            <b className="games-code ark-code">{game.code}</b>
            <div className="games-body">
                <Players players={game.players} />
                <span className="games-meta">
                    走了 {game.steps} 步{game.spectators > 0 && <small>{game.spectators} 人在看</small>}
                </span>
            </div>
            <span className="games-actions">
                <a className="lp-btn" href={href({ name: "room", code: game.code, watch: true })}>
                    旁观
                </a>
            </span>
        </li>
    );
}


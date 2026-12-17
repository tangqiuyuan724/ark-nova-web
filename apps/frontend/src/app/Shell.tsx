// 首页、房间（开局前）、关于页的外壳：上面一条导航，下面是页面，最底下页脚（出处、备案号）。
// 桌面要占满整个屏幕，不套外壳；图鉴、本地试玩有自己的样子，也不套。
import { useEffect, useRef, useState, type ReactNode } from "react";

import { useOnline } from "../online/net";
import { logout, openAccountDialog, useAccount, type AccountView } from "./account";
import { href, useRoute, type Route } from "./router";
import "../local/local.css";
import "./app.css";

const LINKS: { label: string; route: Route }[] = [
    { label: "图鉴", route: { name: "codex" } },
    { label: "本地试玩", route: { name: "local" } },
    { label: "关于", route: { name: "about" } },
];

/** 备案号：页脚上挂着，点了去工信部的备案查询 */
export const ICP = "鄂ICP备2026075600号-1";

export function Shell({ children }: { children: ReactNode }) {
    const route = useRoute();
    const account = useAccount((s) => s.account);
    const checking = useAccount((s) => s.checking);
    const code = useOnline((s) => (s.room !== null ? s.code : null));

    return (
        <div className="ark">
            <header className="ark-nav">
                <a className="ark-brand" href={href({ name: "home" })}>
                    <span className="ark-brand-mark" aria-hidden />
                    方舟动物园
                </a>
                <nav className="ark-links" aria-label="页面">
                    {LINKS.map((l) => {
                        const on = l.route.name === route.name;
                        return (
                            <a key={l.label} href={href(l.route)} className={on ? "on" : undefined} aria-current={on ? "page" : undefined}>
                                {l.label}
                            </a>
                        );
                    })}
                </nav>
                <div className="ark-nav-right">
                    {/* 人在房间里、却在看别的页面：一键回去 */}
                    {code !== null && !(route.name === "room" && route.code === code) && (
                        <a className="ark-room-chip" href={href({ name: "room", code })}>
                            回到房间 <b className="ark-code">{code}</b>
                        </a>
                    )}
                    {account !== null ? (
                        <AccountMenu account={account} />
                    ) : (
                        !checking && (
                            <button type="button" className="lp-btn lp-btn-main" onClick={() => openAccountDialog("login")}>
                                登录
                            </button>
                        )
                    )}
                </div>
            </header>
            <main className="ark-main">{children}</main>
            <footer className="ark-foot">
                <p>
                    玩家自己做的非官方、非商业网站。游戏和美术属于 Feuerland Spiele / Capstone Games，卡面和数据来自 E神的查卡站，详见
                    <a href={href({ name: "about" })}>关于</a>。
                </p>
                <a href="https://beian.miit.gov.cn/" target="_blank" rel="noreferrer">
                    {ICP}
                </a>
            </footer>
        </div>
    );
}

/** 登录以后右上角：点昵称打开一个小菜单 */
function AccountMenu({ account }: { account: AccountView }) {
    const [open, setOpen] = useState(false);
    const box = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (!open) return;
        const close = (e: MouseEvent) => {
            if (!box.current?.contains(e.target as Node)) setOpen(false);
        };
        document.addEventListener("mousedown", close);
        return () => document.removeEventListener("mousedown", close);
    }, [open]);
    return (
        <div className="ark-account" ref={box}>
            <button type="button" className="ark-me" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="menu">
                <i aria-hidden>{[...account.nickname][0]}</i>
                {account.nickname}
                {account.admin && <small>管理员</small>}
            </button>
            {open && (
                <div className="ark-menu" role="menu">
                    <div className="ark-menu-email">{account.email}</div>
                    <button type="button" role="menuitem" onClick={() => { setOpen(false); openAccountDialog("nickname"); }}>
                        改昵称
                    </button>
                    <button type="button" role="menuitem" onClick={() => { setOpen(false); openAccountDialog("password"); }}>
                        改密码
                    </button>
                    <button type="button" role="menuitem" onClick={() => { setOpen(false); void logout(); }}>
                        退出登录
                    </button>
                </div>
            )}
        </div>
    );
}

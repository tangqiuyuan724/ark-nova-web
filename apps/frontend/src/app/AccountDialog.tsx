// 登录 / 注册 / 改密码 / 改昵称的框（照大创）。App 里放一个，哪一页都能打开（openAccountDialog、requireLogin）。
import { useEffect, useRef, useState } from "react";

import {
    ApiError, NICKNAME_MAX, PASSWORD_MIN, changeNickname, changePassword, checkName, closeAccountDialog, devLogin, login, register, registerInfo, useAccount,
    type AccountDialogMode, type NameCheck,
} from "./account";
import "../local/local.css";
import "./app.css";

const TITLE: Record<AccountDialogMode, string> = { login: "登录", register: "注册", password: "改密码", nickname: "改昵称" };

export function AccountDialog() {
    const mode = useAccount((s) => s.dialog);
    const note = useAccount((s) => s.dialogNote);
    const forced = useAccount((s) => s.account?.mustChangePassword === true && s.dialog === "password");
    const dialog = useRef<HTMLDialogElement>(null);

    useEffect(() => {
        const d = dialog.current;
        if (!d) return;
        if (mode !== null && !d.open) d.showModal();
        if (mode === null && d.open) d.close();
    }, [mode]);

    const switchTo = (m: AccountDialogMode) => useAccount.setState({ dialog: m });
    const entry = mode === "login" || mode === "register";

    return (
        <dialog
            ref={dialog}
            className="ark-dialog"
            aria-label={mode ? TITLE[mode] : undefined}
            onCancel={(e) => {
                e.preventDefault();
                if (!forced) closeAccountDialog();
            }}
        >
            {mode !== null && (
                <>
                    {entry ? (
                        <div className="lp-segment ark-tabs" role="tablist">
                            <button type="button" role="tab" aria-selected={mode === "login"} className={mode === "login" ? "on" : ""} onClick={() => switchTo("login")}>
                                登录
                            </button>
                            <button type="button" role="tab" aria-selected={mode === "register"} className={mode === "register" ? "on" : ""} onClick={() => switchTo("register")}>
                                注册
                            </button>
                        </div>
                    ) : (
                        <h2 className="ark-dialog-title">{TITLE[mode]}</h2>
                    )}
                    {note && <p className="ark-note">{note}</p>}
                    {mode === "login" && <LoginForm key="login" />}
                    {mode === "register" && <RegisterForm key="register" />}
                    {mode === "password" && <PasswordForm key="password" forced={forced} />}
                    {mode === "nickname" && <NicknameForm key="nickname" />}
                    {import.meta.env.DEV && entry && <DevAccounts />}
                </>
            )}
        </dialog>
    );
}

/** 提交一个表单：转圈、出错时显示服务器那句话 */
function useSubmit() {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const run = async (work: () => Promise<void>) => {
        setBusy(true);
        setError(null);
        try {
            await work();
        } catch (e) {
            setError(e instanceof ApiError ? e.message : String(e));
        } finally {
            setBusy(false);
        }
    };
    return { busy, error, run };
}

function Field({ label, hint, bad, children }: { label: string; hint?: string; bad?: boolean; children: React.ReactNode }) {
    return (
        <label className="ark-field">
            <span>{label}</span>
            {children}
            {hint && <small className={bad ? "bad" : undefined}>{hint}</small>}
        </label>
    );
}

function Actions({ busy, disabled, label, busyLabel, cancel = true }: { busy: boolean; disabled: boolean; label: string; busyLabel: string; cancel?: boolean }) {
    return (
        <div className="ark-dialog-actions">
            {cancel && (
                <button type="button" className="lp-btn lp-btn-ghost" onClick={closeAccountDialog}>
                    取消
                </button>
            )}
            <button type="submit" className="lp-btn lp-btn-main" disabled={busy || disabled}>
                {busy ? busyLabel : label}
            </button>
        </div>
    );
}

function TabOnly({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
    return (
        <label className="ark-check">
            <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
            <span>
                只在这个标签页登录
                <small>关掉这个标签页就退出。在别人的电脑上登录时勾上</small>
            </span>
        </label>
    );
}

function LoginForm() {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [tabOnly, setTabOnly] = useState(false);
    const { busy, error, run } = useSubmit();
    return (
        <form className="ark-form" onSubmit={(e) => { e.preventDefault(); void run(() => login(email, password, tabOnly)); }}>
            <Field label="邮箱">
                <input type="email" autoComplete="username" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <Field label="密码" hint="忘了密码：找管理员重置">
                <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            <TabOnly value={tabOnly} onChange={setTabOnly} />
            {error && <p className="ark-error" role="alert">{error}</p>}
            <Actions busy={busy} disabled={email.trim() === "" || password === ""} label="登录" busyLabel="登录中……" />
        </form>
    );
}

function RegisterForm() {
    const [email, setEmail] = useState("");
    const [nickname, setNickname] = useState("");
    const [password, setPassword] = useState("");
    const [invite, setInvite] = useState("");
    // 要不要填邀请码：打开注册框时问一次服务器。没问到就先显示着（填了服务器不需要也不碍事）
    const [inviteRequired, setInviteRequired] = useState(true);
    const [tabOnly, setTabOnly] = useState(false);
    const check = useNameCheck(nickname.trim());
    const { busy, error, run } = useSubmit();

    useEffect(() => {
        let live = true;
        registerInfo().then((info) => { if (live) setInviteRequired(info.inviteRequired); }, () => { /* 问不到就照常显示 */ });
        return () => { live = false; };
    }, []);

    const name = nickname.trim();
    const short = password !== "" && [...password].length < PASSWORD_MIN;
    return (
        <form className="ark-form" onSubmit={(e) => { e.preventDefault(); void run(() => register(email, name, password, inviteRequired ? invite.trim() : "", tabOnly)); }}>
            {inviteRequired && (
                <Field label="邀请码" hint="向管理员要">
                    <input autoComplete="off" autoFocus value={invite} onChange={(e) => setInvite(e.target.value)} />
                </Field>
            )}
            <Field label="邮箱" hint="只用来登录，别人看不到，也不会给你发邮件">
                <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <Field label="昵称" hint={check !== null && !check.ok ? check.reason : "桌上大家看到的名字，以后能改"} bad={check !== null && !check.ok}>
                <input autoComplete="nickname" maxLength={NICKNAME_MAX} value={nickname} onChange={(e) => setNickname(e.target.value)} />
            </Field>
            <Field label="密码" hint={`至少 ${PASSWORD_MIN} 位`} bad={short}>
                <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            <TabOnly value={tabOnly} onChange={setTabOnly} />
            {error && <p className="ark-error" role="alert">{error}</p>}
            <Actions
                busy={busy}
                disabled={(inviteRequired && invite.trim() === "") || email.trim() === "" || name === "" || [...password].length < PASSWORD_MIN || check?.ok === false}
                label="注册"
                busyLabel="注册中……"
            />
        </form>
    );
}

/** 边打字边问服务器：这个名字能不能用（停下来 0.4 秒再问）。没问到、还没打字是 null */
function useNameCheck(name: string, mine = ""): NameCheck | null {
    const [check, setCheck] = useState<{ name: string; result: NameCheck } | null>(null);
    useEffect(() => {
        if (name === "" || name === mine) return;
        let live = true;
        const timer = setTimeout(() => {
            checkName(name).then((result) => { if (live) setCheck({ name, result }); }, () => { /* 查不到就不显示 */ });
        }, 400);
        return () => { live = false; clearTimeout(timer); };
    }, [name, mine]);
    return check?.name === name && name !== mine ? check.result : null;
}

function PasswordForm({ forced }: { forced: boolean }) {
    const [current, setCurrent] = useState("");
    const [next, setNext] = useState("");
    const [done, setDone] = useState(false);
    const { busy, error, run } = useSubmit();
    const short = next !== "" && [...next].length < PASSWORD_MIN;
    if (done) {
        return (
            <div className="ark-form">
                <p>改好了。别的设备上登着的都退出了，这里还登着。</p>
                <div className="ark-dialog-actions">
                    <button type="button" className="lp-btn lp-btn-main" onClick={closeAccountDialog}>
                        好
                    </button>
                </div>
            </div>
        );
    }
    return (
        <form className="ark-form" onSubmit={(e) => { e.preventDefault(); void run(async () => { await changePassword(current, next); if (!forced) setDone(true); }); }}>
            <Field label={forced ? "管理员给的临时密码" : "现在的密码"}>
                <input type="password" autoComplete="current-password" autoFocus value={current} onChange={(e) => setCurrent(e.target.value)} />
            </Field>
            <Field label="新密码" hint={`至少 ${PASSWORD_MIN} 位`} bad={short}>
                <input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
            </Field>
            {error && <p className="ark-error" role="alert">{error}</p>}
            <Actions busy={busy} disabled={current === "" || [...next].length < PASSWORD_MIN} label="改密码" busyLabel="改着……" cancel={!forced} />
        </form>
    );
}

function NicknameForm() {
    const mine = useAccount((s) => s.account?.nickname ?? "");
    const [nickname, setNickname] = useState(mine);
    const name = nickname.trim();
    const check = useNameCheck(name, mine);
    const { busy, error, run } = useSubmit();
    return (
        <form className="ark-form" onSubmit={(e) => { e.preventDefault(); void run(async () => { await changeNickname(name); closeAccountDialog(); }); }}>
            <Field label="昵称" hint={check !== null && !check.ok ? check.reason : "已经开局的桌上，名字下次进房间时换"} bad={check !== null && !check.ok}>
                <input autoFocus maxLength={NICKNAME_MAX} value={nickname} onChange={(e) => setNickname(e.target.value)} />
            </Field>
            {error && <p className="ark-error" role="alert">{error}</p>}
            <Actions busy={busy} disabled={name === "" || name === mine || check?.ok === false} label="保存" busyLabel="保存中……" />
        </form>
    );
}

/** 开发时才有：一点就登录测试账户（只在这个标签页），自己开几个标签页各坐一个座位 */
function DevAccounts() {
    const { busy, error, run } = useSubmit();
    return (
        <div className="ark-dev">
            <span>开发用：</span>
            {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" className="lp-btn lp-btn-ghost" disabled={busy} onClick={() => void run(() => devLogin(n))}>
                    测试账户 {n}
                </button>
            ))}
            {error && <p className="ark-error">{error}</p>}
        </div>
    );
}

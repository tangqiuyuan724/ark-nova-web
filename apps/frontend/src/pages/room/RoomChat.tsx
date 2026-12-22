// 房间聊天：开局前嵌在等待页里（mode="panel"），开局后收成右下角气泡按钮（mode="dock"，有新消息显示未读数）。
import { useEffect, useRef, useState } from "react";

import { playerColor } from "../../local/colors";
import { sendChat, useOnline } from "../../online/net";

const MAX_LEN = 200;

function formatTime(ts: number): string {
    const d = new Date(ts);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function RoomChat({ mode }: { mode: "panel" | "dock" }) {
    const messages = useOnline((s) => s.chat);
    const reconnecting = useOnline((s) => s.reconnecting);
    const [open, setOpen] = useState(mode === "panel");
    const [text, setText] = useState("");
    const [sending, setSending] = useState(false);
    const [err, setErr] = useState<string | null>(null);
    const [seenCount, setSeenCount] = useState(messages.length);
    const listRef = useRef<HTMLDivElement>(null);

    // 打开时标记已读，并滚到最新一条
    useEffect(() => {
        if (!open) return;
        setSeenCount(messages.length);
        const el = listRef.current;
        if (el) el.scrollTop = el.scrollHeight;
    }, [open, messages.length]);

    const unread = open ? 0 : Math.max(0, messages.length - seenCount);

    const submit = async () => {
        const trimmed = text.trim();
        if (!trimmed || sending) return;
        setSending(true);
        setErr(null);
        const error = await sendChat(trimmed);
        setSending(false);
        if (error) setErr(error);
        else setText("");
    };

    const body = (
        <div className="rc-body">
            <div className="rc-list" ref={listRef} role="log" aria-live="polite" aria-label="聊天记录">
                {messages.length === 0 ? (
                    <p className="rc-empty">还没有消息，打个招呼吧。</p>
                ) : (
                    messages.map((m) => (
                        <div key={m.id} className="rc-msg">
                            <span className="rc-meta">
                                <b style={m.seat !== null ? { color: playerColor(m.seat) } : undefined}>{m.name}</b>
                                {m.seat === null && <small className="rc-spec">旁观</small>}
                                <time>{formatTime(m.at)}</time>
                            </span>
                            <p className="rc-text">{m.text}</p>
                        </div>
                    ))
                )}
            </div>
            {err && (
                <p className="rc-err" role="alert">
                    {err}
                </p>
            )}
            <form
                className="rc-form"
                onSubmit={(e) => {
                    e.preventDefault();
                    void submit();
                }}
            >
                <input
                    className="rc-input"
                    type="text"
                    value={text}
                    maxLength={MAX_LEN}
                    placeholder={reconnecting ? "正在重连……" : "说点什么……"}
                    disabled={reconnecting}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                            e.preventDefault();
                            void submit();
                        }
                    }}
                    aria-label="聊天输入框"
                />
                <button type="submit" className="lp-btn lp-btn-main rc-send" disabled={sending || reconnecting || !text.trim()}>
                    发送
                </button>
            </form>
        </div>
    );

    if (mode === "panel") {
        return (
            <section className="lp-panel room-chat" aria-labelledby="chat-h">
                <h2 id="chat-h" className="lp-h">
                    房间聊天
                </h2>
                {body}
            </section>
        );
    }

    return (
        <div className={`rc-dock${open ? " open" : ""}`}>
            {open && (
                <section className="lp-panel rc-pop" aria-label="房间聊天">
                    <header className="rc-head">
                        <b>房间聊天</b>
                        <button type="button" className="lp-btn lp-btn-ghost rc-close" onClick={() => setOpen(false)} aria-label="收起聊天">
                            收起
                        </button>
                    </header>
                    {body}
                </section>
            )}
            <button
                type="button"
                className={`lp-btn rc-toggle${open ? " lp-btn-on" : ""}`}
                aria-expanded={open}
                onClick={() => setOpen((v) => !v)}
            >
                聊天
                {unread > 0 && <span className="rc-badge">{unread > 99 ? "99+" : unread}</span>}
            </button>
        </div>
    );
}

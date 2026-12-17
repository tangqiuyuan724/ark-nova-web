// 图鉴：把所有牌、地图、行动卡列出来。M0 用它核对数据转得对不对、卡面搬得对不对。
import { ACTION_CARDS, ANIMALS, END_GAMES, MAPS, PROJECTS, SPONSORS, type CardSource } from "@ark/engine";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { ArkCard } from "../../cards/ArkCard";
import "./codex.css";

type Tab = "animals" | "sponsors" | "projects" | "endgames" | "maps" | "actions";

const TABS: { key: Tab; label: string }[] = [
    { key: "animals", label: "动物" },
    { key: "sponsors", label: "赞助商" },
    { key: "projects", label: "保护项目" },
    { key: "endgames", label: "终局计分" },
    { key: "maps", label: "地图" },
    { key: "actions", label: "行动卡" },
];

const SOURCE_LABEL: Record<CardSource, string> = {
    Base: "基础",
    "Marine World": "海洋世界",
    Promo: "推广",
    "Fan Made": "民间",
    Alternative: "替换版",
    Beginner: "入门",
};

/** 每一项：编号、来源、搜索用的文字 */
interface Item {
    id: string;
    source: CardSource;
    text: string;
}

export function CodexPage() {
    const { t } = useTranslation();
    const [tab, setTab] = useState<Tab>(() => (readHash() ?? "animals"));
    const [sources, setSources] = useState<Set<CardSource>>(new Set());
    const [query, setQuery] = useState("");

    const items: Item[] = useMemo(() => {
        switch (tab) {
            case "animals":
                return ANIMALS.map((a) => ({ id: a.id, source: a.source, text: `${a.id} ${a.name} ${t(a.nameKey)} ${a.latinName ?? ""}` }));
            case "sponsors":
                return SPONSORS.map((s) => ({ id: s.id, source: s.source, text: `${s.id} ${s.name} ${t(s.nameKey)}` }));
            case "projects":
                return PROJECTS.map((p) => ({ id: p.id, source: p.source, text: `${p.id} ${p.name} ${t(p.nameKey)}` }));
            case "endgames":
                return END_GAMES.map((e) => ({ id: e.id, source: e.source, text: `${e.id} ${e.name} ${t(e.name)}` }));
            case "maps":
                return MAPS.map((m) => ({ id: m.id, source: m.cardSource, text: `${m.id} ${t(m.name)}` }));
            case "actions":
                return ACTION_CARDS.map((c) => ({ id: c.id, source: c.isBase ? "Base" : "Marine World", text: `${c.id} ${c.name}` }));
        }
    }, [tab, t]);

    const sourcesHere = useMemo(() => [...new Set(items.map((i) => i.source))], [items]);
    const shown = items.filter(
        (i) => (sources.size === 0 || sources.has(i.source)) && (query.trim() === "" || i.text.toLowerCase().includes(query.trim().toLowerCase())),
    );

    const pick = (k: Tab) => {
        setTab(k);
        setSources(new Set());
        window.location.hash = `#/codex/${k}`;
    };
    const toggleSource = (s: CardSource) => {
        const next = new Set(sources);
        if (next.has(s)) next.delete(s);
        else next.add(s);
        setSources(next);
    };

    return (
        <div className="codex">
            <header className="codex-head">
                <h1>
                    方舟动物园 · 图鉴
                    <a className="codex-play" href="#/">
                        首页
                    </a>
                    <a className="codex-play" href="#/local">
                        本地试玩
                    </a>
                </h1>
                <nav className="codex-tabs">
                    {TABS.map((x) => (
                        <button key={x.key} className={x.key === tab ? "on" : ""} onClick={() => pick(x.key)}>
                            {x.label}
                        </button>
                    ))}
                </nav>
                <div className="codex-filters">
                    {sourcesHere.map((s) => (
                        <button key={s} className={sources.has(s) ? "on" : ""} onClick={() => toggleSource(s)}>
                            {SOURCE_LABEL[s]}
                        </button>
                    ))}
                    <input placeholder="搜名字或编号" value={query} onChange={(e) => setQuery(e.target.value)} />
                    <span className="codex-count">
                        {shown.length} / {items.length}
                    </span>
                </div>
            </header>

            <main className={`codex-grid codex-grid-${tab}`}>
                {shown.map((i) => (
                    <figure key={i.id} className="codex-item" data-card={i.id}>
                        <Entry tab={tab} id={i.id} />
                        <figcaption>
                            {i.id} · {SOURCE_LABEL[i.source]}
                        </figcaption>
                    </figure>
                ))}
            </main>
        </div>
    );
}

function Entry({ tab, id }: { tab: Tab; id: string }) {
    const { t } = useTranslation();
    if (tab === "endgames") return <ArkCard id={id} kind="endgame" />;
    if (tab === "maps") {
        const m = MAPS.find((x) => x.id === id)!;
        return (
            <div className="codex-map">
                <img src={`/img/maps/${m.image}.jpg`} alt={t(m.name)} loading="lazy" />
                <div className="codex-map-name">{t(m.name)}</div>
                <ul>
                    {m.description.map((d) => (
                        <li key={d}>{t(d)}</li>
                    ))}
                </ul>
            </div>
        );
    }
    if (tab === "actions") {
        const c = ACTION_CARDS.find((x) => x.id === id)!;
        return (
            <div className="codex-action">
                <img src={c.image} alt={c.name} loading="lazy" />
                <div>{c.name}</div>
            </div>
        );
    }
    return <ArkCard id={id} />;
}

function readHash(): Tab | null {
    const m = /^#\/codex\/(\w+)/.exec(window.location.hash);
    const k = m?.[1];
    return TABS.some((x) => x.key === k) ? (k as Tab) : null;
}

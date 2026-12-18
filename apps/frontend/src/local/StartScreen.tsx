// 开始页：几个人、名字、随机种子；有上次的存档就能接着打。
import type { PlayerCount } from "@ark/engine";
import { useState } from "react";

import { DEFAULT_NAMES, playerColor } from "./colors";
import { newGame, resume, savedGame } from "./localGame";
import { MapChooser } from "./MapChooser";
import { DEFAULT_MAP_SETUP, mapOptions } from "./mapSetup";

const randomSeed = () => `zoo-${Math.random().toString(36).slice(2, 8)}`;

export function StartScreen() {
    const [count, setCount] = useState<PlayerCount>(2);
    const [names, setNames] = useState<string[]>([...DEFAULT_NAMES]);
    const [seed, setSeed] = useState(randomSeed);
    const [mapSetup, setMapSetup] = useState(DEFAULT_MAP_SETUP);
    const [marine, setMarine] = useState(false);
    const [variantCards, setVariantCards] = useState(false);
    const saved = savedGame();

    const start = () => {
        const list = names.slice(0, count).map((n, i) => n.trim() || DEFAULT_NAMES[i]);
        newGame({ playerCount: count, names: list, seed: seed.trim() || randomSeed(), maps: mapOptions(mapSetup), ...(marine ? { marine: true } : {}), ...(variantCards ? { variantCards: true } : {}) });
    };

    return (
        <main className="lp-start">
            <header className="lp-start-head">
                <h1>方舟动物园</h1>
                <p>
                    本地试玩：一台电脑，大家轮流点。想和朋友在线打，回<a href="#/">首页</a>开房间。
                </p>
            </header>

            {saved && (
                <section className="lp-panel lp-resume">
                    <div>
                        <h2>接着上次的试玩</h2>
                        <p>
                            {saved.start.names.join("、")}，已经走了 {saved.moves} 步
                            {saved.stale && "。规则改过，旧存档可能只能重放到一半"}
                        </p>
                    </div>
                    <button className="lp-btn lp-btn-main" onClick={() => resume()}>
                        继续
                    </button>
                </section>
            )}

            <section className="lp-panel lp-form">
                <h2>开一局新的</h2>

                <div className="lp-field">
                    <span className="lp-field-label">人数</span>
                    <div className="lp-segment" role="radiogroup" aria-label="人数">
                        {([2, 3, 4] as const).map((n) => (
                            <button key={n} role="radio" aria-checked={count === n} className={count === n ? "on" : ""} onClick={() => setCount(n)}>
                                {n} 人
                            </button>
                        ))}
                    </div>
                </div>

                <div className="lp-field">
                    <span className="lp-field-label">名字</span>
                    <div className="lp-names">
                        {names.slice(0, count).map((n, i) => (
                            <label key={i} className="lp-name">
                                <span className="lp-dot" style={{ background: playerColor(i) }} />
                                <input
                                    value={n}
                                    maxLength={8}
                                    aria-label={`第 ${i + 1} 位的名字`}
                                    onChange={(e) => setNames(names.map((x, j) => (j === i ? e.target.value : x)))}
                                />
                                {i === 0 && <small>先手随机定</small>}
                            </label>
                        ))}
                    </div>
                </div>

                <div className="lp-field">
                    <span className="lp-field-label">地图</span>
                    <MapChooser setup={mapSetup} onChange={setMapSetup} />
                </div>

                <div className="lp-field">
                    <span className="lp-field-label">扩展</span>
                    <label className="lp-check">
                        <input type="checkbox" checked={marine} onChange={(e) => setMarine(e.target.checked)} />
                        海洋世界
                    </label>
                    <label className="lp-check">
                        <input type="checkbox" checked={variantCards} onChange={(e) => setVariantCards(e.target.checked)} />
                        变体行动卡
                    </label>
                </div>

                <div className="lp-field">
                    <span className="lp-field-label">随机种子</span>
                    <div className="lp-seed">
                        <input value={seed} onChange={(e) => setSeed(e.target.value)} aria-label="随机种子" />
                        <button className="lp-btn" onClick={() => setSeed(randomSeed())}>
                            换一个
                        </button>
                    </div>
                    <small className="lp-hint">同一个种子、同样的操作，每次结果都一样。遇到问题时把种子发给 Claude 就能复现。</small>
                </div>

                <button className="lp-btn lp-btn-main lp-go" onClick={start}>
                    {saved ? "开新的一局（上次的存档会被替换）" : "开局"}
                </button>
            </section>

            <nav className="lp-start-foot">
                <a href="#/">看图鉴</a>
            </nav>
        </main>
    );
}

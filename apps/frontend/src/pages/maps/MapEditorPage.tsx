// 地图标注页（#/dev/maps）：把引擎里的地图数据叠在地图图片上，用来核对，也能点着改、导出 JSON。
//  - 点一格：空地 → 岩石 → 水 → 不在地图上 → 空地……
//  - 按住 Shift 点：切换"要建造 II"
//  - 右边下拉框选好奖励再按住 Alt 点：放 / 拿掉放置奖励
//  - 改好点"导出"，把 JSON 存成 packages/engine/src/ark/content/maps/<id>.json
// 以后标新地图：先复制一份地图 A 的 JSON、改 id 和 image，再在这里点。
import { hexId, MAP_BONUSES, ZOO_MAPS, type MapBonus, type MapHex, type Terrain, type ZooMapData } from "@ark/engine";
import { useMemo, useState } from "react";

import "./maps.css";

/** 地图奖励一套用到底（引擎的 MAP_BONUSES），格子上能填任何一种 */
const BONUSES: readonly MapBonus[] = MAP_BONUSES;
const BONUS_LABEL: Record<MapBonus, string> = {
    money5: "5元",
    money10: "10元",
    money12: "12元",
    xToken: "X",
    xToken3: "3X",
    reputation2: "声望+2",
    conservation1: "保护+1",
    conservation2: "保护+2",
    worker: "工人",
    upgrade: "升级",
    cardInRange: "拿牌",
    displayCard: "任拿",
    enclosure2: "2格",
    money2: "2元",
    reputation1: "声望+1",
    clever: "1←",
    partnerZoo: "伙伴",
    university: "大学",
    multiplier: "×2",
    sponsorByLevel: "X@",
    extraAction: "↻",
    specialEnclosure: "爬/鸟",
    clever2: "2×1←",
    pouch2: "袋2",
};
const TERRAIN_NEXT: Record<Terrain, Terrain | null> = { land: "rock", rock: "water", water: null };
/** 原图尺寸（地图图片都是 4038×2130） */
const IMG_W = 4038;
const IMG_H = 2130;

export function MapEditorPage() {
    const ids = Object.keys(ZOO_MAPS);
    const [id, setId] = useState(ids[0]);
    const [data, setData] = useState<ZooMapData>(() => structuredClone(ZOO_MAPS[ids[0]]));
    const [bonus, setBonus] = useState<MapBonus>("money5");
    const { x0, y0, size } = data.layout;

    const center = (q: number, r: number) => ({ x: x0 + 1.5 * size * q, y: y0 + Math.sqrt(3) * size * (r + q / 2) });
    const corners = (q: number, r: number) => {
        const c = center(q, r);
        return Array.from({ length: 6 }, (_, k) => {
            const a = (Math.PI / 3) * k;
            return `${c.x + size * Math.cos(a)},${c.y + size * Math.sin(a)}`;
        }).join(" ");
    };

    // 地图上的格子，加上它们一圈邻居（点邻居就把它加进地图）
    const cells = useMemo(() => {
        const onMap = new Map(data.hexes.map((h) => [hexId(h.q, h.r), h]));
        const all = new Map<string, MapHex | null>(onMap);
        for (const h of data.hexes) {
            for (const [dq, dr] of [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]]) {
                const k = hexId(h.q + dq, h.r + dr);
                if (!all.has(k)) all.set(k, null);
            }
        }
        return [...all.entries()];
    }, [data]);
    const startHexes = new Set(data.start.flatMap((b) => b.hexes));

    const click = (key: string, e: React.MouseEvent) => {
        const [q, r] = key.split(",").map(Number);
        const hexes = [...data.hexes];
        const i = hexes.findIndex((h) => h.q === q && h.r === r);
        if (i === -1) {
            hexes.push({ q, r, terrain: "land" });
        } else if (e.shiftKey) {
            const h = { ...hexes[i] };
            if (h.buildII) delete h.buildII;
            else h.buildII = true;
            hexes[i] = h;
        } else if (e.altKey) {
            const h = { ...hexes[i] };
            if (h.bonus === bonus) delete h.bonus;
            else h.bonus = bonus;
            hexes[i] = h;
        } else {
            const next = TERRAIN_NEXT[hexes[i].terrain];
            if (next === null) hexes.splice(i, 1);
            else hexes[i] = { ...hexes[i], terrain: next };
        }
        setData({ ...data, hexes });
    };

    const exportJson = () => {
        const blob = new Blob([JSON.stringify(data, null, 1) + "\n"], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `${data.id}.json`;
        a.click();
    };

    const counts = {
        land: data.hexes.filter((h) => h.terrain === "land").length,
        rock: data.hexes.filter((h) => h.terrain === "rock").length,
        water: data.hexes.filter((h) => h.terrain === "water").length,
        bonus: data.hexes.filter((h) => h.bonus).length,
        buildII: data.hexes.filter((h) => h.buildII).length,
    };

    return (
        <div className="map-editor">
            <header>
                <h1>地图标注</h1>
                <select
                    value={id}
                    onChange={(e) => {
                        setId(e.target.value);
                        setData(structuredClone(ZOO_MAPS[e.target.value]));
                    }}
                >
                    {ids.map((x) => (
                        <option key={x}>{x}</option>
                    ))}
                </select>
                <span>
                    共 {data.hexes.length} 格：能盖 {counts.land}、岩石 {counts.rock}、水 {counts.water}；奖励 {counts.bonus}；建造 II {counts.buildII}
                </span>
                <label>
                    Alt+点放的奖励：
                    <select value={bonus} onChange={(e) => setBonus(e.target.value as MapBonus)}>
                        {BONUSES.map((b) => (
                            <option key={b} value={b}>
                                {BONUS_LABEL[b]}
                            </option>
                        ))}
                    </select>
                </label>
                <button onClick={() => setData(structuredClone(ZOO_MAPS[id]))}>还原</button>
                <button onClick={exportJson}>导出 JSON</button>
            </header>
            <p className="map-editor-help">点一格：空地 → 岩石 → 水 → 移出地图。Shift+点：要建造 II。Alt+点：放 / 拿掉奖励。虚线格不在地图上，点一下加进来。黄色是开局就有的建筑。</p>
            <svg viewBox={`0 0 ${IMG_W} ${IMG_H}`} className="map-editor-svg">
                <image href={`/img/maps/${data.image}.jpg`} width={IMG_W} height={IMG_H} />
                {cells.map(([key, h]) => {
                    const [q, r] = key.split(",").map(Number);
                    const c = center(q, r);
                    const cls = h === null ? "off" : `${h.terrain}${h.buildII ? " b2" : ""}${startHexes.has(key) ? " start" : ""}`;
                    return (
                        <g key={key} className={`cell ${cls}`} onClick={(e) => click(key, e)}>
                            <polygon points={corners(q, r)} />
                            {h !== null && (
                                <text x={c.x} y={c.y - 10} textAnchor="middle">
                                    {key}
                                </text>
                            )}
                            {h?.bonus && (
                                <text x={c.x} y={c.y + 40} textAnchor="middle" className="bonus">
                                    {BONUS_LABEL[h.bonus]}
                                </text>
                            )}
                        </g>
                    );
                })}
            </svg>
        </div>
    );
}

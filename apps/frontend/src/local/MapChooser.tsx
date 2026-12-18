// 开局设置里的「地图」一项（M5-6）：本地试玩、联机房间的房主共用
import { MAP_CHOICES, mapName, type MapMode, type MapSetup } from "./mapSetup";

const MODES: { value: MapMode; label: string }[] = [
    { value: "same", label: "都用同一张" },
    { value: "each", label: "每人自己选" },
    { value: "random", label: "随机发" },
];

function MapSelect({ value, onChange, label }: { value: string; onChange: (id: string) => void; label: string }) {
    return (
        <select className="lp-select" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
            {MAP_CHOICES.map((id) => (
                <option key={id} value={id}>
                    {mapName(id)}
                </option>
            ))}
        </select>
    );
}

/** seats：每个座位的名字和颜色（每人自己选时一人一个下拉框） */
export function MapChooser({ setup, onChange, seats }: { setup: MapSetup; onChange: (s: MapSetup) => void; seats: { name: string; color: string }[] }) {
    return (
        <div className="map-chooser">
            <div className="lp-segment" role="radiogroup" aria-label="怎么分地图">
                {MODES.map((m) => (
                    <button key={m.value} type="button" role="radio" aria-checked={setup.mode === m.value} className={setup.mode === m.value ? "on" : ""} onClick={() => onChange({ ...setup, mode: m.value })}>
                        {m.label}
                    </button>
                ))}
            </div>
            {setup.mode === "same" && <MapSelect value={setup.map} onChange={(map) => onChange({ ...setup, map })} label="地图" />}
            {setup.mode === "each" && (
                <div className="map-each">
                    {seats.map((s, i) => (
                        <label key={i} className="map-each-row">
                            <span className="lp-dot" style={{ background: s.color }} />
                            <span className="map-each-name">{s.name}</span>
                            <MapSelect value={setup.maps[i] ?? "mA"} onChange={(id) => onChange({ ...setup, maps: setup.maps.map((x, j) => (j === i ? id : x)) })} label={`${s.name}的地图`} />
                        </label>
                    ))}
                </div>
            )}
        </div>
    );
}

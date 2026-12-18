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

/** 每人自己选的不在这里选：开局后在底部悬浮框里各自点（12-18 11:39） */
export function MapChooser({ setup, onChange }: { setup: MapSetup; onChange: (s: MapSetup) => void }) {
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
        </div>
    );
}

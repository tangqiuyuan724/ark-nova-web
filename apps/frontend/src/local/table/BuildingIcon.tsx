// 放建筑小窗里的建筑：画板块的实物图（12-17 22:36：不写建筑名，画实际的样子）。
// 从图集里裁出这种建筑那几格，按没转过的样子画；图集里没有的（独特建筑）退回写名字
import type { BuildingType } from "@ark/engine";
import { useId } from "react";

import { buildingLabel } from "../labels";
import { ATLAS, atlasCells, atlasCenter } from "./buildingArt";

/** 平顶六角格的六个角 */
function corners(cx: number, cy: number, r: number): [number, number][] {
    return [0, 1, 2, 3, 4, 5].map((i) => [cx + r * Math.cos((Math.PI / 3) * i), cy + r * Math.sin((Math.PI / 3) * i)]);
}

/** height：画多高（像素）；宽按形状算 */
export function BuildingIcon({ type, height = 44 }: { type: BuildingType; height?: number }) {
    const id = useId().replace(/:/g, "");
    const cells = atlasCells(type);
    if (cells === null) return <b>{buildingLabel(type)}</b>;
    const r = ATLAS.size;
    const hexes = cells.map((c) => {
        const { x, y } = atlasCenter(c);
        return corners(x, y, r);
    });
    const xs = hexes.flat().map((p) => p[0]);
    const ys = hexes.flat().map((p) => p[1]);
    const x0 = Math.min(...xs);
    const y0 = Math.min(...ys);
    const w = Math.max(...xs) - x0;
    const h = Math.max(...ys) - y0;
    return (
        <svg className="zt-bicon" viewBox={`${x0} ${y0} ${w} ${h}`} height={height} width={(height * w) / h} role="img" aria-label={buildingLabel(type)}>
            <clipPath id={`bi-${id}`}>
                {hexes.map((pts, i) => (
                    <polygon key={i} points={pts.map((p) => p.join(",")).join(" ")} />
                ))}
            </clipPath>
            <image href={ATLAS.src} width={ATLAS.w} height={ATLAS.h} clipPath={`url(#bi-${id})`} />
        </svg>
    );
}

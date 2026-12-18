// 放建筑小窗里的建筑：画板块的实物图（12-17 22:36：不写建筑名，画实际的样子）。
// 从图集里裁出这种建筑那几格，按没转过的样子画；图集里没有的（独特建筑）退回写名字
import { BUILDINGS, type BuildingType } from "@ark/engine";
import { useId } from "react";

import { buildingLabel } from "../labels";
import { ATLAS, atlasCells, atlasCenter, atlasOf, tiledArt } from "./buildingArt";

/** 平顶六角格的六个角 */
function corners(cx: number, cy: number, r: number): [number, number][] {
    return [0, 1, 2, 3, 4, 5].map((i) => [cx + r * Math.cos((Math.PI / 3) * i), cy + r * Math.sin((Math.PI / 3) * i)]);
}

/** height：画多高（像素）；宽按形状算 */
export function BuildingIcon({ type, height = 44 }: { type: BuildingType; height?: number }) {
    const id = useId().replace(/:/g, "");
    const cells = atlasCells(type);
    if (cells === null) return <TiledIcon type={type} height={height} id={id} />;
    const atlas = atlasOf(type);
    const r = atlas.size;
    const hexes = cells.map((c) => {
        const { x, y } = atlasCenter(c, atlas);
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
            <image href={atlas.src} width={atlas.w} height={atlas.h} clipPath={`url(#bi-${id})`} />
        </svg>
    );
}

/** 图集里没有整块板块的（水族馆，M7-1）：按形状一格格铺地形，第一格贴图标 */
function TiledIcon({ type, height, id }: { type: BuildingType; height: number; id: string }) {
    const art = tiledArt(type);
    if (art === null) return <b>{buildingLabel(type)}</b>;
    const r = ATLAS.size;
    const centers = BUILDINGS[type].shape.map(({ q, r: rr }) => ({ x: 1.5 * r * q, y: Math.sqrt(3) * r * (rr + q / 2) }));
    const hexes = centers.map((c) => corners(c.x, c.y, r));
    const xs = hexes.flat().map((p) => p[0]);
    const ys = hexes.flat().map((p) => p[1]);
    const x0 = Math.min(...xs);
    const y0 = Math.min(...ys);
    const w = Math.max(...xs) - x0;
    const h = Math.max(...ys) - y0;
    return (
        <svg className="zt-bicon" viewBox={`${x0} ${y0} ${w} ${h}`} height={height} width={(height * w) / h} role="img" aria-label={buildingLabel(type)}>
            {centers.map((c, i) => {
                const from = atlasCenter(i === 0 ? art.icon : art.terrain);
                return (
                    <g key={i}>
                        <clipPath id={`ti-${id}-${i}`}>
                            <polygon points={hexes[i].map((p) => p.join(",")).join(" ")} />
                        </clipPath>
                        <image href={ATLAS.src} x={c.x - from.x} y={c.y - from.y} width={ATLAS.w} height={ATLAS.h} clipPath={`url(#ti-${id}-${i})`} />
                    </g>
                );
            })}
        </svg>
    );
}

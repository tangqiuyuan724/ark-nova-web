// 木头小件的图（工人、方块、圆柱），一张图里横排 10 种颜色。按座位挑颜色：
// 座位 0 红（狐獴）、1 蓝（考拉）、2 黄（水獭）、3 紫（企鹅），和 colors.ts 的玩家颜色对上。
import type { Seat } from "@ark/engine";

export interface SpriteSheet {
    href: string;
    /** 一格多宽、多高（原图像素） */
    w: number;
    h: number;
}

export const WORKER_SPRITE: SpriteSheet = { href: "/img/workers.png", w: 295, h: 289 };
export const CUBE_SPRITE: SpriteSheet = { href: "/img/cubes.png", w: 48, h: 48 };
export const CYLINDER_SPRITE: SpriteSheet = { href: "/img/cylinders.png", w: 72, h: 72 };

/** 图里的颜色顺序：绿、蓝、棕、黑、灰、白、黄、红、紫、橙 */
const SEAT_TO_SPRITE: readonly number[] = [7, 1, 6, 8];
const SHEET_COUNT = 10;

/** SVG 里画一个小件（x、y 是左上角，size 是画出来的宽） */
export function Sprite({ sheet, index, x, y, size, title }: { sheet: SpriteSheet; index: Seat; x: number; y: number; size: number; title?: string }) {
    const k = SEAT_TO_SPRITE[index] ?? 0;
    return (
        <svg x={x} y={y} width={size} height={(size * sheet.h) / sheet.w} viewBox={`${k * sheet.w} 0 ${sheet.w} ${sheet.h}`} className="sprite">
            {title && <title>{title}</title>}
            <image href={sheet.href} width={sheet.w * SHEET_COUNT} height={sheet.h} />
        </svg>
    );
}

/** HTML 里画一个小件（声望轨上的方块） */
export function SpriteImg({ sheet, index, size, title }: { sheet: SpriteSheet; index: Seat; size: number; title?: string }) {
    const k = SEAT_TO_SPRITE[index] ?? 0;
    const scale = size / sheet.w;
    return (
        <span
            className="sprite-img"
            title={title}
            style={{
                width: size,
                height: sheet.h * scale,
                backgroundImage: `url(${sheet.href})`,
                backgroundSize: `${sheet.w * SHEET_COUNT * scale}px ${sheet.h * scale}px`,
                backgroundPosition: `${-k * sheet.w * scale}px 0`,
            }}
        />
    );
}

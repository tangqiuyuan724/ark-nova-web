// 方舟的图标（E神卡面用的那张图）：钱、吸引力、保护点、声望、X 标记、手牌、收入、行动卡；动物园里的图标（大洲、动物类别、科研、岩石、水）。
// 数字直接压在图标上（M2-6 你说的：用图案做底、上面写数字，不要小字）。
import type { CSSProperties, ReactNode } from "react";
import type { ActionType } from "@ark/engine";

import { variantBadgeImg, variantName } from "../actionArt";

/** 图标原本的宽高比（宽 / 高）；没写的是 1 */
const ASPECT: Record<string, number> = { appeal: 0.77, income: 1.5 };

export type IconName =
    | "money"
    | "appeal"
    | "conservation"
    | "reputation"
    | "xtoken"
    | "hand"
    | "income"
    | "break"
    | "kiosk"
    | "partner-zoo"
    | "fac"
    | "upgrade-card"
    | "endgame"
    | "add-worker"
    | "take-in-range"
    | "action-animals"
    | "action-association"
    | "action-build"
    | "action-cards"
    | "action-sponsors"
    | "venom"
    | "constriction"
    | "multiplier";

/** 数字是白字（深色图标上）还是深色字（浅色图标上） */
const DARK_TEXT = new Set<IconName>(["appeal", "conservation", "hand", "income"]);

export function Ico({ name, size = 28, n, title, className = "" }: { name: IconName; size?: number; n?: ReactNode; title?: string; className?: string }) {
    const w = size * (ASPECT[name] ?? 1);
    return (
        <span className={`ico ${className}`} style={{ width: w, height: size } as CSSProperties} title={title} aria-label={title}>
            <span className={`arknova-icon icon-${name}`} style={{ width: w, height: size }} aria-hidden />
            {n !== undefined && (
                <b className={`ico-n${DARK_TEXT.has(name) ? " dark" : ""}${name === "reputation" ? " low" : ""}`} style={{ fontSize: Math.round(size * 0.5) }}>
                    {n}
                </b>
            )}
        </span>
    );
}

/** 动物园里的图标：大洲、动物类别、科研、岩石、水 */
export const TAG_BADGE: Record<string, string> = {
    africa: "Africa",
    americas: "Americas",
    asia: "Asia",
    australia: "Australia",
    europe: "Europe",
    bird: "Bird",
    predator: "Predator",
    reptile: "Reptile",
    herbivore: "Herbivore",
    primate: "Primate",
    pet: "Pet",
    bear: "Bear",
    seaAnimal: "SeaAnimal",
    science: "Science",
    rock: "Rock",
    water: "Water",
};

export function TagBadge({ tag, n, size = 24, title }: { tag: string; n: number; size?: number; title?: string }) {
    return (
        <span className={`tagb${n === 0 ? " zero" : ""}`} style={{ width: size, height: size }} title={title}>
            <span className="badge-icon" data-type={TAG_BADGE[tag]} style={{ width: size, height: size }} aria-hidden />
            {n > 0 && <b>{n}</b>}
        </span>
    );
}

export const ACTION_ICON = {
    animals: "action-animals",
    association: "action-association",
    build: "action-build",
    cards: "action-cards",
    sponsors: "action-sponsors",
} as const;

/** 行动卡上的毒液、缠绕标记（M4-5）：地图下面的卡、底部行动栏、玩家卡片那一行都画 */
/** 乘数标记（实物是蓝色圆片、白字 x2，12-18 10:51）：卡上放了几个就画几个 */
export function MultiplierToken({ size = 16 }: { size?: number }) {
    return (
        <svg className="mult-token" width={size} height={size} viewBox="0 0 40 40" role="img" aria-label="乘数标记">
            <title>乘数标记：下次用这张卡，同样的强度做两次</title>
            <circle cx="20" cy="20" r="18.5" fill="#324a96" stroke="#fff" strokeWidth="2" />
            <text x="20" y="21" fill="#fff" fontFamily="Espera, sans-serif" fontWeight="700" fontSize="19" textAnchor="middle" dominantBaseline="middle">
                x2
            </text>
        </svg>
    );
}

export function CardTokens({ c, size = 16 }: { c: { venom?: boolean; constriction?: boolean; multipliers?: number }; size?: number }) {
    if (!c.venom && !c.constriction && !c.multipliers) return null;
    return (
        <span className="card-tokens">
            {Array.from({ length: c.multipliers ?? 0 }, (_, i) => (
                <MultiplierToken key={`m${i}`} size={size} />
            ))}
            {c.venom && <Ico name="venom" size={size} title="毒液标记：用这张卡就拿掉；这回合一个都没拿掉，回合结束付 2 元" />}
            {c.constriction && <Ico name="constriction" size={size} title="缠绕标记：用这张卡强度 −2，用完拿掉" />}
        </span>
    );
}

/** 变体行动卡的圆形小图标（玩家卡片、底部行动栏，12-18 22:46）；基础卡不画 */
export function VariantBadge({ type, variant, upgraded, size = 20 }: { type: ActionType; variant?: number; upgraded?: boolean; size?: number }) {
    const src = variantBadgeImg(type, variant, upgraded);
    if (src === null) return null;
    const name = variantName(type, variant) ?? "";
    return <img className="variant-badge" src={src} width={size} height={size} alt={name} title={name} />;
}

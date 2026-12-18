// 行动卡的图（M7-5）：基础卡用中文版的；变体卡用 cn 文件夹里的（文件名里有中文和空格，要编码）
import { ACTION_CARDS, type ActionType } from "@ark/engine";

export function actionCardImg(type: ActionType, variant: number | undefined, upgraded: boolean): string {
    if (!variant) return `/img/actions/base/zh/${type}_0_${upgraded ? 2 : 1}.webp`;
    const card = ACTION_CARDS.find((c) => c.id === `${type}_${variant}_${upgraded ? 2 : 1}`);
    // ?v=2：建造变体的图一开始没传上服务器，浏览器把当时拿到的首页记成了这张图（缓存一周）；换个地址让它重新拿（12-18 22:36）
    return card ? `${encodeURI(card.image)}?v=2` : `/img/actions/base/zh/${type}_0_${upgraded ? 2 : 1}.webp`;
}

/** 变体卡右上角那个圆形小图标（从卡面上剪下来的，12-18 22:46；II 面的不一样，12-18 23:10）；基础卡是 null */
export function variantBadgeImg(type: ActionType, variant: number | undefined, upgraded = false): string | null {
    return variant ? `/img/actions/badges/${type}_${variant}${upgraded ? "_ii" : ""}.webp` : null;
}

/** 变体卡的中文名（"动物减条件"）；基础卡是 null */
export function variantName(type: ActionType, variant: number | undefined): string | null {
    if (!variant) return null;
    const card = ACTION_CARDS.find((c) => c.id === `${type}_${variant}_1`);
    return card ? card.name.replace(/（.*）$/, "").trim() : null;
}

/** 轮抽里的一张（"animals_3"） */
export const draftImg = (id: string) => actionCardImg(id.split("_")[0] as ActionType, Number(id.split("_")[1]), false);
export const draftName = (id: string) => variantName(id.split("_")[0] as ActionType, Number(id.split("_")[1])) ?? id;

// 终局加分每一项怎么写（M5-5）：「研究动物园」5 个研究图标 → +3 保护点
import type { FinalScoreItem } from "@ark/engine";

import { cardName, finalScoringName } from "./labels";

/** 建筑动物园的四条 */
const ARCH = ["水域都连上", "岩石都连上", "边界格盖满", "地图盖满"];

/** 数到的是什么 */
function what(it: FinalScoreItem): string {
    const n = it.count;
    const yes = (ok: string, no: string) => (n > 0 ? ok : no);
    switch (it.source) {
        case "001":
            return `${n} 只大型动物`;
        case "002":
            return `${n} 只小型动物`;
        case "003":
        case "201":
            return `${n} 个研究图标`;
        case "004":
            return (it.checks ?? []).map((ok, i) => `${ARCH[i]}${ok ? "✓" : "✗"}`).join(" ");
        case "005":
        case "215":
        case "218":
            return `支持了 ${n} 次保护项目`;
        case "006":
            return `${n} 个空着的能建造的格子`;
        case "007":
            return `声望 ${n}`;
        case "008":
            return `${n} 张赞助商牌`;
        case "009":
            return `${n} 种动物类目比右手边的人多`;
        case "010":
            return `${n} 个岩石图标`;
        case "011":
            return `${n} 个水域图标`;
        case "208":
        case "261":
            return `${n} 种动物类目`;
        case "225":
        case "226":
            return `${n} 种大洲`;
        case "241":
            return yes("水域都连上了", "水域没都连上");
        case "242":
            return yes("岩石都连上了", "岩石没都连上");
        case "257":
        case "217":
            return yes("地图盖满了", "地图没盖满");
        case "203":
        case "209":
            return `${n} 所大学`;
        case "210":
            return `${n} 个贩售亭`;
        case "211":
            return `${n} 个 1 格饲养区`;
        case "214":
            return `${n} 个 X 标记`;
        case "216":
        case "220":
            return `声望 ${n}`;
        case "219":
            return `${n} 对水域 + 岩石图标`;
        case "221":
            return yes("边界格都盖住了", "边界格没都盖住");
        case "243":
            return `${n} 个食草图标`;
        case "244":
            return `${n} 个鸟图标`;
        case "245":
            return `${n} 个水域图标`;
        case "246":
            return `${n} 个岩石图标`;
        case "247":
            return `${n} 个灵长图标`;
        case "251":
            return `${n} 个熊图标`;
        case "258":
            return `${n} 个孤立的水域格`;
        case "259":
            return `${n} 个孤立的岩石格`;
        case "264":
            return `${n} 个孤立的放置奖励格`;
        case "260":
            return `${n} 组 6 格连着的空地`;
        // 海洋世界（M7-3）
        case "012":
            return `${n} 种不同形状的建筑`;
        case "013":
            return `没支持过的大洲里最多的一种 ${n} 个图标`;
        case "014":
            return `没支持过的动物类目里最多的一种 ${n} 个图标`;
        case "015":
            return `${n} 套贩售亭 + 休憩亭`;
        case "016":
            return `牌上一共 ${n} 个打出条件`;
        case "017":
            return `${n} 种大洲比右手边的人多`;
        case "265":
            return `${n} 个贩售亭`;
        case "267":
            return `${n} 个挨着 3 格空地的贩售亭`;
        case "268":
            return `捐了 ${n} 次`;
        case "269":
            return `育儿袋里 ${n} 张`;
        case "271":
            return yes("放置奖励都盖住了", "放置奖励没都盖住");
        case "272":
            return yes("边界格都盖住了", "边界格没都盖住");
        case "274":
            return `${n} 个人吸引力比你高`;
        case "279":
            return `挨着 ${n} 个水族馆`;
        case "280":
            return yes("地图盖满了", "地图没盖满");
        default:
            return String(n);
    }
}

/** 拿了什么 */
export function gainText(it: { conservation: number; appeal: number }): string {
    const parts = [it.conservation > 0 ? `+${it.conservation} 保护点` : "", it.appeal > 0 ? `+${it.appeal} 吸引力` : ""].filter(Boolean);
    return parts.length > 0 ? parts.join("、") : "没有分";
}

/** 一项：牌名、数到什么、拿了什么 */
export function finalItem(it: FinalScoreItem): { name: string; what: string; gain: string } {
    return { name: it.kind === "final" ? finalScoringName(it.source) : cardName(it.source), what: what(it), gain: gainText(it) };
}

/** 日志里的一行 */
export const finalItemText = (it: FinalScoreItem) => {
    const f = finalItem(it);
    return `「${f.name}」${f.what} → ${f.gain}`;
};

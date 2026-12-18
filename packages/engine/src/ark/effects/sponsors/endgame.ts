// 赞助商的终局效果（M5-5）：算分写在 finalScoring.ts（和终局计分卡一起算），这里只登记"这一类自动了"
import type { SponsorEffect } from "./types.js";

const endgame: SponsorEffect = { covers: ["endgame"] };

export const ENDGAME_EFFECTS: Record<string, SponsorEffect> = Object.fromEntries(
    [
        ...["201", "208", "215", "218", "225", "226", "241", "242", "257", "258", "259", "260", "261", "264"],
        // 卡面棕框里有、E神说明里没写的（12-18 02:40 核对）
        ...["203", "209", "210", "211", "214", "216", "217", "219", "220", "221", "243", "244", "245", "246", "247", "251"],
    ].map((id) => [id, endgame]),
);

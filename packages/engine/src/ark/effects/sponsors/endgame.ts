// 赞助商的终局效果（M5-5）：算分写在 finalScoring.ts（和终局计分卡一起算），这里只登记"这一类自动了"
import type { SponsorEffect } from "./types.js";

const endgame: SponsorEffect = { covers: ["endgame"] };

export const ENDGAME_EFFECTS: Record<string, SponsorEffect> = Object.fromEntries(
    ["201", "208", "215", "218", "225", "226", "241", "242", "257", "258", "259", "260", "261", "264"].map((id) => [id, endgame]),
);

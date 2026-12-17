// 执着：从没翻开的基础保护项目里挑 1 张拿进手牌（卡面"你可以"，可以不拿）。一张都不剩就没效果。
// 挑的时候自己看得到那一叠（照抄进决定里），拿了哪张别人看不到（12-17 20:29 你定的）。
// 拿到手的照常用协会行动打出来，放到协会板上方（说明册）
import { queueAbilityDecision, type AbilityEffect } from "./types.js";

export const assertion: AbilityEffect = {
    keyword: "ASSERTION",
    play(ctx) {
        if (ctx.state.board.baseProjectPile.length === 0) return;
        queueAbilityDecision(ctx, "takeBaseProject", { options: [...ctx.state.board.baseProjectPile].sort() });
    },
};

// 休息轨（规则书第 7 页 The Break Track、第 18 页 Break）。
//  - 推休息标记：走到终点就叫休息，叫的人拿 1 个 X 标记；多出来的格数不算
//  - 这个回合结束后休息，休息完标记回到起点
// 休息一共六步，现在做了 ③ 收回工人、补协会板（M1-5）、④ 展示区、⑥ 标记回起点；
// ① 弃到手牌上限、② 拿掉行动卡上的标记、⑤ 收入，M1-7 再加。
import { resetAssociation } from "./association.js";
import { BREAK_CALLER_X_TOKENS, BREAK_DISPLAY_DISCARD, BREAK_TRACK_LENGTH } from "./constants.js";
import { refillDisplay } from "./display.js";
import { gainXTokens } from "./resources.js";
import type { CardId, GameEvent, GameState, Seat } from "./types.js";

/** 推休息标记 steps 格。已经在终点（这一轮已经有人叫了休息）就不动 */
export function advanceBreak(state: GameState, seat: Seat, steps: number, events: GameEvent[]) {
    const b = state.board;
    if (steps <= 0 || b.breakRemaining === 0) return;
    const moved = Math.min(steps, b.breakRemaining);
    b.breakRemaining -= moved;
    events.push({ type: "breakAdvanced", seat, steps: moved, remaining: b.breakRemaining });
    if (b.breakRemaining === 0) {
        b.breakCalledBy = seat;
        events.push({ type: "breakCalled", seat });
        gainXTokens(state, seat, BREAK_CALLER_X_TOKENS, "叫休息", events);
    }
}

/** 休息（在叫休息的那个回合结束、补完展示区以后） */
export function runBreak(state: GameState, events: GameEvent[]) {
    const b = state.board;
    const calledBy = b.breakCalledBy;
    if (calledBy === null) return;

    // ④ 要弃的展示区前两格先记下来，"休息"事件排在最前面
    const displayDiscarded = b.display.slice(0, BREAK_DISPLAY_DISCARD).filter((c): c is CardId => c !== null);
    events.push({ type: "break", calledBy, displayDiscarded });

    // ③ 工人收回，协会板补齐
    resetAssociation(state, events);

    // ④ 展示区第 1、2 格的牌弃掉，其余往下挪，补满
    for (let i = 0; i < BREAK_DISPLAY_DISCARD; i++) b.display[i] = null;
    b.discard.push(...displayDiscarded);
    refillDisplay(state, events);

    // ⑥ 休息标记回到起点
    b.breakRemaining = BREAK_TRACK_LENGTH[state.options.playerCount];
    b.breakCalledBy = null;
}

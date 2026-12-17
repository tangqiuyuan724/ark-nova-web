// 把指令、事件写成中文句子（万能按钮、日志、提示条用）。
// 事件可能是按座位过滤过的（别人抽到的牌换成了 HIDDEN），这时只说张数。
import {
    abilityLabel,
    HIDDEN,
    type AssociationTask,
    type BuildSpec,
    type CardId,
    type DecisionChoice,
    type GameEvent,
    type ManualOp,
    type Move,
    type SponsorPlay,
} from "@ark/engine";

import {
    ACTION_LABEL,
    BONUS_TILE_LABEL,
    buildingLabel,
    cardName,
    CONTINENT_LABEL,
    finalScoringName,
    HOUSING_LABEL,
    PHASE_LABEL,
    UNIVERSITY_LABEL,
} from "./labels";
import { scoreFromVp } from "./score";

/** 座位号 → 名字 */
export type Names = readonly string[];

const hex = (h: string) => `(${h})`;
const hexes = (hs: readonly string[]) => hs.map(hex).join("");
/** 一串牌：都看得到就写名字，看不到就只说张数 */
function cards(ids: readonly CardId[]): string {
    if (ids.length === 0) return " 0 张";
    if (ids.every((c) => c === HIDDEN)) return ` ${ids.length} 张`; // 前面带空格："抽了 2 张"
    return ids.map((c) => `「${cardName(c)}」`).join("");
}
const from = (f: "hand" | number) => (f === "hand" ? "手牌" : `展示区第 ${f + 1} 格`);
const xs = (x: number) => (x > 0 ? `（花 ${x} 个 X 标记）` : "");

function buildSpec(b: BuildSpec): string {
    const moved = b.moveIn?.length ? `，搬进${cards(b.moveIn)}` : "";
    return `${buildingLabel(b.building)} ${hexes(b.hexes)}${moved}`;
}

function task(t: AssociationTask): string {
    switch (t.task) {
        case "reputation":
            return "声望 +2";
        case "partnerZoo":
            return `伙伴动物园：${CONTINENT_LABEL[t.continent]}`;
        case "university":
            return UNIVERSITY_LABEL[t.university];
        case "project": {
            const s = t.support;
            const src = s.from === "board" ? "" : `（从${from(s.from)}打出）`;
            const release = s.release ? `，放归「${cardName(s.release)}」` : "";
            return `支持「${cardName(s.card)}」第 ${s.slot + 1} 档${src}，拿地图左边第 ${s.token + 1} 个标记${release}`;
        }
    }
}

function sponsorPlay(p: SponsorPlay): string {
    const where = p.building ? `，放在 ${hexes(p.building)}` : "";
    return `「${cardName(p.card)}」（${from(p.from)}）${where}`;
}

export function describeManualOp(op: ManualOp): string {
    switch (op.op) {
        case "money":
        case "appeal":
        case "conservation":
        case "reputation":
        case "xTokens": {
            const what = { money: "钱", appeal: "吸引力", conservation: "保护点", reputation: "声望", xTokens: "X 标记" }[op.op];
            return `${what} ${op.delta > 0 ? "+" : ""}${op.delta}`;
        }
        case "draw":
            return `从牌库抽 ${op.count} 张`;
        case "takeDisplay":
            return `从展示区第 ${op.slot + 1} 格拿 1 张`;
        case "discard":
            return op.card === HIDDEN ? "弃 1 张手牌" : `弃「${cardName(op.card)}」`;
        case "break":
            return `${op.delta > 0 ? "推" : "退"}休息标记 ${Math.abs(op.delta)} 格`;
        case "build":
            return `放 ${buildingLabel(op.building)} ${hexes(op.hexes)}`;
        case "upgrade":
            return `升级${ACTION_LABEL[op.card]}卡`;
        case "activateWorker":
            return "唤醒一个工人";
    }
}

function choice(c: DecisionChoice): string {
    switch (c.kind) {
        case "takeFromDisplay":
            return c.slot === null ? "不拿（展示区没有能拿的）" : `拿展示区第 ${c.slot + 1} 格`;
        case "drawCards": {
            const parts = [];
            if (c.deck > 0) parts.push(`从牌库抽 ${c.deck} 张`);
            if (c.slots.length > 0) parts.push(`拿展示区第 ${c.slots.map((s) => s + 1).join("、")} 格`);
            return parts.join("，") || "不抽";
        }
        case "discardCards":
            return `弃${cards(c.cards)}`;
        case "playAnimal":
            return c.play === null ? "不打了" : `打「${cardName(c.play.card)}」（${from(c.play.from)}），住进 ${hex(c.play.at)}`;
        case "upgradeAction":
            return `升级${ACTION_LABEL[c.card]}卡`;
        case "freeEnclosure":
            return c.hexes === null ? "放不下，跳过" : `放在 ${hexes(c.hexes)}`;
        case "playSponsor":
            return c.play === null ? "不打了" : `打${sponsorPlay(c.play)}`;
        case "manualDone":
            return "结算完了";
        case "moreAssociation":
            return c.task !== null ? `协会接着做：${task(c.task)}` : c.donate ? "协会：捐 1 次" : "协会：不做了";
        case "conservation2":
            return c.upgrade ? `升级${ACTION_LABEL[c.upgrade]}卡` : "唤醒一个工人";
        case "conservationTile":
            return c.tile === null ? "拿 5 元" : `拿旁边第 ${c.tile + 1} 块奖励板块`;
        case "placeMultiplier":
            return `放在${ACTION_LABEL[c.card]}卡上`;
        case "takeUniversity":
            return c.university === null ? "板上没有能拿的，跳过" : `拿${UNIVERSITY_LABEL[c.university]}`;
        case "takePartnerZoo":
            return c.continent === null ? "板上没有能拿的，跳过" : `拿伙伴动物园：${CONTINENT_LABEL[c.continent]}`;
        case "sponsorForMoney":
            return c.play === null ? "不打" : `打${sponsorPlay(c.play)}`;
        case "discardFinalScoring":
            return c.card === HIDDEN ? "弃 1 张终局计分卡" : `弃「${finalScoringName(c.card)}」`;
        case "finalScore": {
            const extra = c.conservation || c.appeal ? `，带终局图标的牌 +${c.conservation} 保护点、+${c.appeal} 吸引力` : "";
            return `终局计分卡 +${c.scoringCards} 保护点${extra}`;
        }
    }
}

/** 一条指令写成一句话（不带"谁"） */
export function describeMove(move: Move): string {
    switch (move.t) {
        case "keepCards":
            return `留下${cards(move.keep)}`;
        case "build":
            return `建造${xs(move.x)}：${move.builds.map(buildSpec).join("；")}`;
        case "cards":
            if (move.snap !== undefined) return `卡牌${xs(move.x)}：精选展示区第 ${move.snap + 1} 格`;
            return `卡牌${xs(move.x)}：${move.draw ? choice({ kind: "drawCards", ...move.draw }) : "抽牌"}`;
        case "animals":
            return `动物${xs(move.x)}：${move.reputation ? "先 +1 声望，" : ""}打「${cardName(move.play.card)}」（${from(move.play.from)}），住进 ${hex(move.play.at)}`;
        case "association":
            return `协会${xs(move.x)}：${move.tasks.map(task).join("；")}${move.donate ? "；再捐一次" : ""}`;
        case "sponsors":
            if (move.breakMoney) return `赞助商${xs(move.x)}：推休息标记拿钱`;
            return `赞助商${xs(move.x)}：打${move.play ? sponsorPlay(move.play) : "？"}`;
        case "manual":
            return `工具箱：${describeManualOp(move.op)}`;
        case "xToken":
            return `X 标记行动：${ACTION_LABEL[move.card]}卡挪到 1 号位，拿 1 个 X 标记`;
        case "decide":
            return choice(move.choice);
        case "endTurn":
            return "结束回合";
    }
}

/** 引擎写的原因里带着牌的编号（"动物 415""赞助商 227""保护项目 103"），换成牌名 */
const namedWhy = (why: string) => why.replace(/(动物|赞助商|保护项目) (\d{3})/g, (_, kind: string, id: string) => `${kind}「${cardName(id)}」`);

const GAIN_LABEL = { money: "元", appeal: "吸引力", reputation: "声望", xToken: "X 标记", worker: "工人", conservation: "保护点" } as const;
const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

/** 一条事件写成一句话；不值得进日志的返回 null */
export function describeEvent(e: GameEvent, names: Names): string | null {
    const who = (s: number) => names[s] ?? `座位 ${s + 1}`;
    switch (e.type) {
        case "setup":
            return `开局，${who(e.startSeat)}先手`;
        case "keptCards":
            return `${who(e.seat)}留下${cards(e.cards)}，弃掉${cards(e.discarded)}`;
        case "displayRevealed":
            return `展示区翻开：${cards(e.cards)}`;
        case "phase":
            return e.phase === "actions" ? null : `进入${PHASE_LABEL[e.phase]}`;
        case "action":
            return `${who(e.seat)}用${ACTION_LABEL[e.card]}卡，强度 ${e.strength}${e.x > 0 ? `（花了 ${e.x} 个 X 标记）` : ""}`;
        case "built":
            return `${who(e.seat)}造了${buildingLabel(e.building)} ${hexes(e.hexes)}${e.cost > 0 ? `，花 ${e.cost} 元` : ""}`;
        case "gain":
            if (e.amount === 0) return null;
            return `${who(e.seat)} ${signed(e.amount)} ${GAIN_LABEL[e.what]}${e.why ? `（${namedWhy(e.why)}）` : ""}`;
        case "tookFromDisplay":
            return `${who(e.seat)}${e.snap ? "精选了" : "从展示区第 " + (e.slot + 1) + " 格拿了"}「${cardName(e.card)}」`;
        case "drewCards":
            return `${who(e.seat)}从牌库抽了${cards(e.cards)}`;
        case "discardedCards":
            return `${who(e.seat)}弃了${cards(e.cards)}`;
        case "deckReshuffled":
            return `牌库抽完了，弃牌堆 ${e.count} 张洗成新牌库`;
        case "breakAdvanced":
            return `休息标记前进 ${e.steps} 格，还差 ${e.remaining} 格`;
        case "breakCalled":
            return `${who(e.seat)}把休息标记推到终点，这回合结束后休息`;
        case "animalPlayed":
            return `${who(e.seat)}打出「${cardName(e.card)}」（${from(e.from)}，${e.cost} 元），住进${HOUSING_LABEL[e.housing]}`;
        case "animalMoved":
            return `${who(e.seat)}把「${cardName(e.card)}」搬进${HOUSING_LABEL[e.housing]}`;
        case "associationTask":
            return `${who(e.seat)}做协会任务「${{ reputation: "声望", partnerZoo: "伙伴动物园", university: "大学", project: "保护项目" }[e.task]}」，放 ${e.workers} 个工人`;
        case "partnerZoo":
            return `${who(e.seat)}拿到伙伴动物园：${CONTINENT_LABEL[e.continent]}`;
        case "university":
            return `${who(e.seat)}拿到${UNIVERSITY_LABEL[e.university]}`;
        case "projectPlayed":
            return `${who(e.seat)}打出保护项目「${cardName(e.card)}」${e.cost > 0 ? `（${e.cost} 元）` : ""}${e.discarded ? `，「${cardName(e.discarded)}」被挤掉` : ""}`;
        case "projectSupported":
            return `${who(e.seat)}支持「${cardName(e.card)}」第 ${e.slot + 1} 档，用地图左边第 ${e.token + 1} 个标记`;
        case "released":
            return `${who(e.seat)}把「${cardName(e.card)}」放归野外，吸引力 −${e.appeal}`;
        case "donated":
            return `${who(e.seat)}捐了 ${e.cost} 元`;
        case "upgraded":
            return `${who(e.seat)}的${ACTION_LABEL[e.card]}卡升级到 II 面`;
        case "associationReset":
            return "工人收回，协会板补齐";
        case "sponsorPlayed":
            return `${who(e.seat)}打出赞助商「${cardName(e.card)}」（${from(e.from)}${e.cost > 0 ? `，${e.cost} 元` : ""}）${e.building ? `，放在 ${hexes(e.building)}` : ""}`;
        case "sponsorBreak":
            return `${who(e.seat)}推休息标记 ${e.steps} 格，拿 ${e.money} 元`;
        case "manual":
            return `${who(e.seat)}手动结算：${describeManualOp(e.op)}`;
        case "ability":
            return `${who(e.seat)}「${cardName(e.card)}」的能力：${abilityLabel(e.keyword, e.value)}`;
        case "tookBaseProject":
            return `${who(e.seat)}从没翻开的基础保护项目里拿了「${cardName(e.card)}」`;
        case "bonusTile":
            return `${who(e.seat)}拿了奖励板块「${BONUS_TILE_LABEL[e.tile]}」（保护点 ${e.space} 格）`;
        case "conservation10":
            return `${who(e.seat)}第一个到保护点 10，所有人弃一张终局计分卡`;
        case "finalScoringDiscarded":
            return `${who(e.seat)}弃了${e.card === HIDDEN ? "一张终局计分卡" : `终局计分卡「${finalScoringName(e.card)}」`}`;
        case "income":
            return `${who(e.seat)}的收入：吸引力 ${e.appeal} 元${e.kiosks > 0 ? `，贩售亭 ${e.kiosks} 元` : ""}`;
        case "breakStage":
            return e.stage === "done" ? "休息结束" : null;
        case "break":
            return `休息（${who(e.calledBy)}叫的）${e.displayDiscarded.length ? `，展示区弃掉${cards(e.displayDiscarded)}` : ""}`;
        case "displayRefilled":
            return null;
        case "xTokenAction":
            return `${who(e.seat)}做 X 标记行动：${ACTION_LABEL[e.card]}卡挪到 1 号位`;
        case "turn":
            return `轮到${who(e.seat)}`;
        case "gameEndTriggered":
            return `${who(e.seat)}的分数到了 100，游戏进入结束：${e.lastTurns.map(who).join("、")}各再走一回合`;
        case "finalScore":
            return `${who(e.seat)}终局计分：${choice({ kind: "finalScore", scoringCards: e.scoringCards, conservation: e.conservation, appeal: e.appeal })}`;
        case "gameEnded":
            return `游戏结束：${e.result.winners.map(who).join("、")}${e.result.winners.length > 1 ? "并列" : ""}第一（${scoreFromVp(e.result.players[0].victoryPoints)} 分）`;
    }
}

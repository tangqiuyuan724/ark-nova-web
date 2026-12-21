// 把指令、事件写成中文句子（万能按钮、日志、提示条用）。
// 事件可能是按座位过滤过的（别人抽到的牌换成了 HIDDEN），这时只说张数。
import { draftName } from "./actionArt";
import {
    abilityLabel,
    animalById,
    GLIDE_REWARD,
    HIDDEN,
    CHEAP_SPONSOR_LEVEL,
    SELL_SPONSOR_MONEY,
    TRADE_X_MONEY,
    MARK_MONEY,
    TRADE_MONEY,
    type Seat,
    type AnimalPlay,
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
    MAP_BONUS_LABEL,
    PHASE_LABEL,
    UNIVERSITY_LABEL,
} from "./labels";
import { finalItemText, gainText } from "./finalItems";
import { scoreFromVp } from "./score";
import { mapName } from "./mapSetup";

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
    return `${buildingLabel(b.building)} ${hexes(b.hexes)}`;
}

/** 打的动物住哪：饲养区的格子，或者和哪只住一起（群集动物） */
const home = (p: AnimalPlay) => (p.share !== undefined ? `和「${cardName(p.share)}」住一起` : `住进 ${hex(p.at ?? "?")}`);

const task = (t: AssociationTask): string => taskBase(t) + extraWorkers(t);

function taskBase(t: AssociationTask): string {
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
        case "hire":
            return "雇 1 个新工人（生人协）";
    }
}

/** 生人协 II 多放的工人（M7-5-3） */
const extraWorkers = (t: AssociationTask) => (t.extra ? `，多放 ${t.extra} 个工人` : "");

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

/** 变体赞助商卡"行动之外"那一样（M7-5-3） */
export function sponsorExtraText(_state: unknown, o: string): string {
    const [kind, card, slot] = o.split(":");
    const name = (c: string) => (c === HIDDEN ? "1 张手牌" : `「${cardName(c)}」`);
    switch (kind) {
        case "x2money":
            return `1 个 X 标记换 ${TRADE_X_MONEY} 元`;
        case "money2x":
            return `${TRADE_X_MONEY} 元换 1 个 X 标记`;
        case "x2rep":
            return "1 个 X 标记换 1 声望";
        case "money2rep":
            return `${TRADE_X_MONEY} 元换 1 声望`;
        case "sell":
            return `弃${name(card)}拿 ${SELL_SPONSOR_MONEY} 元`;
        case "cheap":
            return `弃${name(card)}，这次赞助商强度 +${CHEAP_SPONSOR_LEVEL}`;
        case "swap":
            return `弃${name(card)}，换展示区第 ${Number(slot) + 1} 格`;
        case "fund":
            return `弃${name(card)}，付钱打一张赞助商`;
    }
    return o;
}

function choice(c: DecisionChoice): string {
    switch (c.kind) {
        case "sponsorExtra":
            return c.option === null ? "不做了" : sponsorExtraText(null, c.option);
        case "cardsChoice":
            return c.snap === undefined ? "抽牌" : `精选展示区第 ${c.snap + 1} 格`;
        case "chooseMap":
            return `选地图：${mapName(c.map)}`;
        case "draftPick":
            return c.cards.includes("?") ? `留 ${c.cards.length} 张变体行动卡` : `留下${c.cards.map((x) => `「${draftName(x)}」`).join("")}`;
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
            return c.play === null ? "不打了" : `打「${cardName(c.play.card)}」（${from(c.play.from)}），${home(c.play)}`;
        case "upgradeAction":
            return `升级${ACTION_LABEL[c.card]}卡`;
        case "laterReputation":
            return "拿声望";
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
        case "reputationTile":
            return c.take ? "声望 15 格：拿那块奖励板块" : "声望 15 格：+1 吸引力";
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
        // M4-2 动物能力的决定（终局计分卡也走 cards()：看得到的写牌名）
        case "chooseCards":
            return `留下${cards(c.cards)}`;
        case "sellCards":
            return c.cards.length === 0 ? "日光浴：不卖" : `日光浴：卖${cards(c.cards)}`;
        case "tuckCards":
            return c.cards.length === 0 ? "育儿袋：不压" : `育儿袋：压${cards(c.cards)}`;
        case "digging":
            if (c.slot !== undefined) return `刨挖：弃展示区第 ${c.slot + 1} 格`;
            if (c.discard !== undefined) return c.discard === HIDDEN ? "刨挖：弃 1 张手牌，抽 1 张" : `刨挖：弃「${cardName(c.discard)}」，抽 1 张`;
            return "刨挖：不挖了";
        case "snapCard":
            if (c.refill) return "捕捉：先补展示区";
            return c.slot === undefined ? "捕捉：展示区空了，不拿" : `捕捉：拿展示区第 ${c.slot + 1} 格`;
        case "moveIn":
            return c.cards.length === 0 ? "不搬动物" : `搬进${cards(c.cards)}`;
        case "archaeologist":
            return c.bonus === null ? "不拿" : `再拿一个放置奖励：${MAP_BONUS_LABEL[c.bonus]}`;
        case "wazaSize":
            return c.size === "small" ? "标小型动物" : "标大型动物";
        case "animalEffect":
            return "接着结算";
        case "incomeEffect":
            return "先结算收入的这一样";
        case "sponsorEffect":
            return "接着结算";
        case "projectEffect":
            return "接着拿";
        case "placeBuilding":
            return c.building === undefined || c.hexes === undefined ? "不放了" : `免费放${buildingLabel(c.building)} ${hexes(c.hexes)}`;
        case "takeBaseProject":
            if (c.project === null) return "执着：不拿";
            return c.project === HIDDEN ? "执着：拿 1 张基础保护项目" : `执着：拿「${cardName(c.project)}」`;
        // M4-4
        case "moveActionCard":
            return c.card === null ? "不挪行动卡" : `${ACTION_LABEL[c.card]}卡挪到 ${c.to} 号位`;
        case "extraAction":
            return "不再做行动了";
        // M4-5
        case "pickPlayer":
            return `挑了座位 ${c.seat + 1}`;
        case "hypnosis":
            return "催眠：不做了";
        case "pilfer":
            return c.give === "money" ? "被偷：给钱" : "被偷：给 1 张手牌";
        // M7-2
        case "marine":
            return c.option === null ? "到此为止" : marineOptionText(c.option);
    }
}

const TASK_NAME = { reputation: "声望", partnerZoo: "伙伴动物园", university: "大学", project: "保护项目" } as const;

/** 海洋世界的能力（M7-2）选的那一样怎么说 */
export function marineOptionText(o: string): string {
    const [tag, ...rest] = o.split(":");
    const arg = rest.join(":");
    switch (tag) {
        case "slot":
            return `展示区第 ${Number(arg) + 1} 格`;
        case "card":
            return arg === HIDDEN ? "弃 1 张手牌" : `弃「${cardName(arg)}」`;
        case "task":
            return `收回「${TASK_NAME[arg as keyof typeof TASK_NAME]}」上的 1 个工人`;
        case "hex":
            return `拆掉 ${arg} 的饲养区`;
        case "ab": {
            const [card, i] = arg.split(":");
            const ab = animalById(card)?.abilities?.[Number(i)];
            return `用「${cardName(card)}」的${ab ? abilityLabel(ab.keyword, ab.value) : "能力"}`;
        }
        case "x2money":
            return `1 个 X 标记换 ${TRADE_MONEY} 元`;
        case "money2x":
            return `${TRADE_MONEY} 元换 1 个 X 标记`;
        case "reputation":
            return `+${GLIDE_REWARD.reputation} 声望`;
        case "appeal":
            return `+${GLIDE_REWARD.appeal} 吸引力`;
        case "kiosk":
            return "免费建 1 个贩售亭";
        case "send":
            return `派遣「${cardName(arg)}」+1 保护点`;
        case "scuba":
            return "蛙潜 3";
        case "donate":
            return "捐 1 次";
        case "pick":
            return `挪 ${arg} 的建筑`;
        // 动物狩猎（变体动物 2，M7-5-2）
        case "hunt":
            return "亮出手牌，狩猎";
    }
    return o;
}

/** 终局计分卡：看得到的写名字，看不到的只说张数 */
function finals(ids: readonly string[]): string {
    if (ids.length === 0) return " 0 张";
    if (ids.every((c) => c === HIDDEN)) return ` ${ids.length} 张终局计分卡`;
    return ids.map((c) => `「${finalScoringName(c)}」`).join("");
}

const LOOK_FROM = { deck: "从牌库", discard: "从弃牌堆随机", finalScoring: "从终局计分卡里" } as const;

/** 一条指令写成一句话（不带"谁"） */
export function describeMove(move: Move): string {
    switch (move.t) {
        case "keepCards":
            return `留下${cards(move.keep)}`;
        case "build":
            return `建造${xs(move.x)}：${move.builds.map(buildSpec).join("；")}`;
        case "cards":
            if (move.snap !== undefined) return `卡牌${xs(move.x)}：精选展示区第 ${move.snap + 1} 格${move.snapAlso !== undefined ? `、第 ${move.snapAlso + 1} 格` : ""}`;
            // 刨挖牌也走这里（先挖、挖完再选），不写"抽牌"免得看错
            return move.draw ? `卡牌${xs(move.x)}：${choice({ kind: "drawCards", ...move.draw })}` : `卡牌${xs(move.x)}`;
        case "animals":
            if (move.play === undefined) return `动物${xs(move.x)}：开始，再挑要打的动物`;
            return `动物${xs(move.x)}：${move.reputation ? "先 +1 声望，" : ""}打「${cardName(move.play.card)}」（${from(move.play.from)}），${home(move.play)}`;
        case "association":
            if (move.pass) return `协会${xs(move.x)}：什么都不做，再做一个行动（果断协）`;
            return `协会${xs(move.x)}：${move.tasks.map(task).join("；")}${move.donate ? "；再捐一次" : ""}`;
        case "sponsors": {
            const pre = move.extra ? `先${sponsorExtraText(null, move.extra)}，` : "";
            if (move.breakMoney) return `赞助商${xs(move.x)}：${pre}推休息标记拿钱`;
            return `赞助商${xs(move.x)}：${pre}打${move.play ? sponsorPlay(move.play) : "？"}`;
        }
        case "manual":
            return `工具箱：${describeManualOp(move.op)}`;
        case "xToken":
            return `X 标记行动：${ACTION_LABEL[move.card]}卡挪到 1 号位，拿 1 个 X 标记`;
        case "harbor":
            return `商业港口：弃「${cardName(move.card)}」换 3 元`;
        case "tile":
            return move.tile === "overtime" ? `加班：收回「${TASK_NAME[move.task!]}」上的 1 个工人` : "奖励板块：付钱打赞助商";
        case "boostAnimal":
            return "动物 -2C II：付 2 元换 1 吸引力";
        case "decide":
            return choice(move.choice);
        case "endTurn":
            return "结束回合";
    }
}

/** 引擎写的原因里带着牌的编号（"动物 415""赞助商 227""保护项目 103"），换成牌名 */
const namedWhy = (why: string) =>
    why
        .replace(/(动物|赞助商|保护项目) (\d{3})/g, (_, kind: string, id: string) => `${kind}「${cardName(id)}」`)
        .replace(/变体行动卡 ([a-z]+_\d)/g, (_, id: string) => `「${draftName(id)}」`); // 变体行动卡上的能力（M7-5-2）

const GAIN_LABEL = { money: "元", appeal: "吸引力", reputation: "声望", xToken: "X 标记", worker: "工人", conservation: "保护点" } as const;
const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

/** 一条事件写成一句话；不值得进日志的返回 null */
export function describeEvent(e: GameEvent, names: Names): string | null {
    const who = (s: number) => names[s] ?? `座位 ${s + 1}`;
    switch (e.type) {
        case "setup":
            return `开局，${who(e.startSeat)}先手`;
        case "waveDiscarded":
            return `补展示区翻出了带波浪的牌，弃掉展示区第 1 格「${cardName(e.card)}」`;
        case "draftPicked":
            return e.cards.includes("?") ? `${who(e.seat)}留了 ${e.cards.length} 张变体行动卡` : `${who(e.seat)}留下${e.cards.map((x) => `「${draftName(x)}」`).join("")}`;
        case "draftDone":
            return `变体行动卡抽完：${e.variants.map((v, s) => `${who(s)}${v.map((x) => `「${draftName(x)}」`).join("")}`).join("，")}`;
        case "mapChosen":
            return `${who(e.seat)}选了${mapName(e.map)}`;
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
            return `${who(e.seat)}打出「${cardName(e.card)}」（${from(e.from)}，${e.cost} 元），${e.sharedWith ? `和「${cardName(e.sharedWith)}」住一起，不翻饲养区` : `住进${HOUSING_LABEL[e.housing]}`}`;
        case "animalMoved":
            return `${who(e.seat)}把「${cardName(e.card)}」搬进${HOUSING_LABEL[e.housing]}`;
        case "associationTask":
            return `${who(e.seat)}做协会任务「${TASK_NAME[e.task]}」，放 ${e.workers} 个工人`;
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
            return `${who(e.seat)}「${cardName(e.card)}」的${e.reef ? "珊瑚礁效果" : "能力"}：${abilityLabel(e.keyword, e.value)}`;
        // 海洋世界（M7-2）
        case "marked":
            return `${who(e.seat)}标示了展示区的「${cardName(e.card)}」`;
        case "markResolved":
            if (e.how === "hand") return `标示的「${cardName(e.card)}」被弃掉，进了${who(e.seat)}的手牌`;
            if (e.how === "money") return `${e.by !== undefined ? who(e.by) : "别人"}拿走了${who(e.seat)}标示的「${cardName(e.card)}」，${who(e.seat)}拿 ${MARK_MONEY} 元`;
            return `${who(e.seat)}标示的「${cardName(e.card)}」被自己拿走`;
        case "traded":
            return e.dir === "x2money" ? `${who(e.seat)}用 1 个 X 标记换 ${TRADE_MONEY} 元` : `${who(e.seat)}用 ${TRADE_MONEY} 元换 1 个 X 标记`;
        case "workerReturned":
            return `${who(e.seat)}从协会任务「${TASK_NAME[e.task]}」收回 1 个工人`;
        case "tileUsed":
            return `${who(e.seat)}用掉了「${BONUS_TILE_LABEL[e.tile]}」`;
        case "sponsorSentAway":
            return `${who(e.seat)}派遣了「${cardName(e.card)}」（${cardName(e.by)}）`;
        case "enclosureGrown":
            return `${who(e.seat)}把饲养区扩大成${buildingLabel(e.building)}，多盖了 ${hexes(e.added)}`;
        case "buildingMoved":
            return `${who(e.seat)}把${buildingLabel(e.building)}从 ${hexes(e.from)} 挪到 ${hexes(e.hexes)}`;
        case "buildingRemoved":
            return `${who(e.seat)}拆掉${buildingLabel(e.building)} ${hexes(e.hexes)}`;
        case "tookBaseProject":
            return `${who(e.seat)}从没翻开的基础保护项目里拿了${e.card === HIDDEN ? " 1 张" : `「${cardName(e.card)}」`}`;
        case "lookedAtCards": {
            // 从牌库顶一张张翻到要的那张为止（12-18 13:23）：翻过的进弃牌堆，找到的进手牌；别人只看到几张
            if (e.until) {
                const tossed = e.until.found ? e.cards.slice(0, -1) : e.cards;
                const where = e.until.bottom ? "塞回牌库底" : "进弃牌堆";
                const got = e.until.found ? (e.cards.at(-1) === HIDDEN ? "，1 张进手牌" : `，拿到「${cardName(e.cards.at(-1)!)}」`) : "，没翻到要的";
                return `${who(e.seat)}从牌库顶一张张翻了 ${e.cards.length} 张：${tossed.length > 0 ? `${cards(tossed).trim()}${where}` : `没有${where}的`}${got}`;
            }
            const shown = e.from === "finalScoring" ? finals(e.cards) : cards(e.cards);
            return e.privateTo === null ? `${who(e.seat)}翻开牌库顶：${shown}` : `${who(e.seat)}${LOOK_FROM[e.from]}抽了${shown}`;
        }
        case "choseCards": {
            const show = e.finalScoring ? finals : cards;
            if (e.kept.length === 0) return `${who(e.seat)}一张都留不了，弃掉${show(e.discarded)}`;
            return `${who(e.seat)}留下${show(e.kept)}${e.discarded.length > 0 ? `，${e.finalScoring ? "放回" : "弃掉"}${show(e.discarded)}` : ""}`;
        }
        case "soldCards":
            return `${who(e.seat)}卖了${cards(e.cards)}`;
        case "tuckedCards":
            return `${who(e.seat)}把${cards(e.cards)}压到「${cardName(e.card)}」下面`;
        case "wazaMarked":
            return `${who(e.seat)}在「${cardName("227")}」上标了${e.size === "small" ? "小型" : "大型"}动物`;
        case "sponsorTokenUsed":
            return `${who(e.seat)}用掉「${cardName(e.card)}」上的 1 个标记`;
        case "displayDiscarded":
            return `${who(e.seat)}弃掉展示区第 ${e.slot + 1} 格「${cardName(e.card)}」，补展示区`;
        case "bonusTile":
            return `${who(e.seat)}拿了奖励板块「${BONUS_TILE_LABEL[e.tile]}」（${e.space === 15 ? "声望 15 格" : `保护点 ${e.space} 格`}）`;
        case "conservation10":
            return `${who(e.seat)}第一个到保护点 10，所有人弃一张终局计分卡`;
        case "finalScoringDiscarded":
            return `${who(e.seat)}弃了${e.card === HIDDEN ? "一张终局计分卡" : `终局计分卡「${finalScoringName(e.card)}」`}`;
        case "income":
            return `${who(e.seat)}的收入：吸引力 ${e.appeal} 元${e.kiosks > 0 ? `，贩售亭 ${e.kiosks} 元` : ""}${e.map ? `，地图 ${e.map} 元` : ""}`;
        case "breakStage":
            return e.stage === "done" ? "休息结束" : null;
        case "break":
            return `休息（${who(e.calledBy)}叫的）${e.displayDiscarded.length ? `，展示区弃掉${cards(e.displayDiscarded)}` : ""}`;
        case "displayRefilled":
            return null;
        case "xTokenAction":
            return `${who(e.seat)}做 X 标记行动：${ACTION_LABEL[e.card]}卡挪到 1 号位`;
        case "actionCardMoved":
            return `${who(e.seat)}的${ACTION_LABEL[e.card]}卡挪到 ${e.to} 号位（${namedWhy(e.why)}）`;
        case "tokensPlaced":
            return `${who(e.seat)}的${e.cards.map((c) => ACTION_LABEL[c]).join("、")}卡上放了${e.kind === "venom" ? "毒液" : "缠绕"}标记（${namedWhy(e.why)}）`;
        case "venomPaid":
            return `${who(e.seat)}这回合没拿掉毒液标记，付 ${e.amount} 元`;
        case "pilfered":
            return e.money !== undefined
                ? `${who(e.from)}被${who(e.to)}偷了 ${e.money} 元（${namedWhy(e.why)}）`
                : `${who(e.from)}被${who(e.to)}抽走 1 张手牌${e.card && e.card !== HIDDEN ? `「${cardName(e.card)}」` : ""}（${namedWhy(e.why)}）`;
        case "hypnotized":
            return `${who(e.seat)}催眠：用${who(e.target)}的${ACTION_LABEL[e.card]}卡`;
        case "multiplierPlaced":
            return `${who(e.seat)}在${ACTION_LABEL[e.card]}卡上放了 1 个倍数标记（${namedWhy(e.why)}）`;
        case "turn":
            return `轮到${who(e.seat)}`;
        case "gameEndTriggered":
            return `${who(e.seat)}的分数到了 100，游戏进入结束：${e.lastTurns.map(who).join("、")}各再走一回合`;
        case "finalScore":
            return `${who(e.seat)}终局计分（一共 ${gainText(e)}）：${e.items.map(finalItemText).join("；")}`;
        case "gameEnded":
            return `游戏结束：${e.result.winners.map(who).join("、")}${e.result.winners.length > 1 ? "并列" : ""}第一（${scoreFromVp(e.result.players[0].victoryPoints)} 分）`;
    }
}

// ---------- 日志里看不到内容的那一步写在哪个行动里（12-17 20:29） ----------

/** 一步是在什么时候走的：行动卡名 + 等级（"卡牌 3"，谁的行动）；休息、开局、终局计分里是这几个字（大家都算） */
export interface StepContext {
    seat: Seat | null;
    label: string;
}

/**
 * 按顺序走一遍日志，算出每一步的"时候"：用了一张行动卡就是那张卡和等级（位置 1~5），换人以后清掉；
 * 休息、开局、终局计分另算。只看事件，联机时手上没有局面也能算
 */
export function stepContexts(steps: readonly { events: readonly GameEvent[] }[]): (StepContext | null)[] {
    let ctx: StepContext | null = { seat: null, label: "开局" };
    return steps.map((s) => {
        const act = s.events.find((e) => e.type === "action");
        if (act?.type === "action") ctx = { seat: act.seat, label: `${ACTION_LABEL[act.card]} ${act.strength}` };
        const here = ctx;
        for (const e of s.events) {
            if (e.type === "turn") ctx = null;
            if (e.type === "break") ctx = { seat: null, label: "休息" };
            if (e.type === "phase" && e.phase === "finalScoring") ctx = { seat: null, label: "终局计分" };
        }
        return here;
    });
}

/** 指令里有没有看不到的牌（别人留了、弃了、卖了哪几张……） */
export const hasHidden = (move: Move): boolean => JSON.stringify(move).includes(JSON.stringify(HIDDEN));

/**
 * 日志里一步的那一句。看不到内容的（别人弃牌、卖牌、留牌……）前面写上是哪张行动卡、几级的时候做的："卡牌 3：弃 2 张"。
 * 手动结算、弃终局计分卡（别人到了保护点 10 时大家都弃）不是哪张行动卡带来的，不写
 */
export function moveLine(move: Move, seat: Seat, ctx: StepContext | null): string {
    const text = describeMove(move);
    if (!hasHidden(move) || ctx === null || (ctx.seat !== null && ctx.seat !== seat)) return text;
    if (move.t === "manual" || (move.t === "decide" && move.choice.kind === "discardFinalScoring")) return text;
    return `${ctx.label}${text.includes("：") ? "，" : "："}${text}`;
}

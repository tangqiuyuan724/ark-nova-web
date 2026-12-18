// 动物能力的效果文件（M4，总计划 4.4 节）：一个关键词一个文件，都长这样。
import { animalById, sponsorById, type AnimalCard } from "../../content/index.js";
import type { AbilitySource, CardId, Decision, GameEvent, GameState, Seat } from "../../types.js";
import { abilityLabel } from "./names.js";

export interface AbilityContext {
    state: GameState;
    /** 打出这只动物的人 */
    seat: Seat;
    /** 这只动物 */
    card: AnimalCard;
    keyword: string;
    /** 牌上印的数（疾跑 3 的 3）或者大洲（标志性动物：Europe）；没印的是 undefined */
    value: number | string | undefined;
    events: GameEvent[];
    /** 这只动物已经加了多少吸引力（M4-5：挑对象时不算它；先结算能力、后加吸引力时是 0） */
    ownAppeal?: number;
}

export interface AbilityEffect {
    /** E神数据里的关键词（keywords.json 的 id） */
    keyword: string;
    /** 打出这只动物、吸引力 / 保护点 / 声望加完以后马上做。要选的排成决定（queueAbilityDecision） */
    play(ctx: AbilityContext): void;
}

/** 牌上印的数；没印的当 1（E神数据里"创造力"没写数，卡面上是拿 1 个） */
export const amount = (ctx: AbilityContext): number => (typeof ctx.value === "number" ? ctx.value : 1);

/** 日志里"为什么"那一栏：牌号 + 能力名，比如"动物 402的群居"（前端把"动物 402"换成牌名：动物「狮子」的群居） */
export const abilityWhy = (s: AbilitySource): string =>
    s.card.startsWith("V:")
        ? `变体行动卡 ${s.card.slice(2)}的${abilityLabel(s.keyword, s.value)}`
        : s.card === "map"
        ? `地图奖励的${abilityLabel(s.keyword, s.value)}`
        : s.card === "tile"
          ? `奖励板块的${abilityLabel(s.keyword, s.value)}`
          : `${animalById(s.card) ? "动物" : "赞助商"} ${s.card}的${abilityLabel(s.keyword, s.value)}`;
export const why = (ctx: AbilityContext): string => abilityWhy(sourceOf(ctx));

/** 这个能力是哪只动物的哪个能力（记在排出来的决定上） */
export const sourceOf = (ctx: AbilityContext): AbilitySource => ({
    card: ctx.card.id,
    keyword: ctx.keyword,
    ...(ctx.value !== undefined ? { value: ctx.value } : {}),
});

/** 动物能力排出来的决定（M4-2） */
export type AbilityDecision = Extract<Decision, { keyword: string }>;
export type AbilityDecisionKind = AbilityDecision["kind"];
export const ABILITY_DECISION_KINDS: readonly AbilityDecisionKind[] = ["marine", "chooseCards", "sellCards", "tuckCards", "digging", "snapCard", "takeBaseProject", "placeBuilding", "moveActionCard", "pickPlayer", "hypnosis"];
export const isAbilityDecision = (d: Decision): d is AbilityDecision => (ABILITY_DECISION_KINDS as readonly string[]).includes(d.kind);

/** 排一个能力的决定（编号、座位、哪只动物的哪个能力都填好） */
type Body<K extends AbilityDecisionKind> = Omit<Extract<AbilityDecision, { kind: K }>, "id" | "seat" | keyof AbilitySource>;
export function queueAbilityDecision<K extends AbilityDecisionKind>(ctx: AbilityContext, kind: K, body: Omit<Body<K>, "kind">) {
    const d = { id: `d${ctx.state.decisionSeq++}`, seat: ctx.seat, ...sourceOf(ctx), kind, ...body } as unknown as AbilityDecision;
    ctx.state.pending.push(d);
}

/**
 * 翻开、抽出几张来挑（狩猎、食腐、洞察力、抵抗）：能留的不多于 keep 张就直接留下（没什么好选的），不然排"从几张里留几张"。
 * looked 是翻开、抽出的那几张（已经从原来的地方拿出来了）
 */
export function offerCards(
    ctx: AbilityContext,
    looked: CardId[],
    keep: number,
    opts: { animalsOnly?: boolean; sponsorsOnly?: boolean; finalScoring?: boolean; shown?: boolean },
) {
    const eligible = opts.animalsOnly ? looked.filter((c) => animalById(c) !== undefined) : opts.sponsorsOnly ? looked.filter((c) => sponsorById(c) !== undefined) : looked;
    if (eligible.length <= keep) {
        resolveChosen(ctx.state, ctx.seat, sourceOf(ctx), looked, eligible, opts, ctx.events);
        return;
    }
    queueAbilityDecision(ctx, "chooseCards", {
        options: looked,
        keep,
        ...(opts.animalsOnly ? { animalsOnly: true } : {}),
        ...(opts.sponsorsOnly ? { sponsorsOnly: true } : {}),
        ...(opts.finalScoring ? { finalScoring: true } : {}),
        ...(opts.shown ? { shown: true } : {}),
    });
}

/** 留下 kept（进手牌 / 终局计分卡），别的弃掉（进弃牌堆 / 终局计分卡那叠底下） */
export function resolveChosen(
    state: GameState,
    seat: Seat,
    src: AbilitySource,
    looked: readonly CardId[],
    kept: readonly CardId[],
    opts: { finalScoring?: boolean; shown?: boolean },
    events: GameEvent[],
) {
    const p = state.players[seat];
    const discarded = looked.filter((c) => !kept.includes(c));
    if (opts.finalScoring) {
        p.finalScoring.push(...kept);
        state.board.finalScoringDeck.push(...discarded);
    } else {
        p.hand.push(...kept);
        state.board.discard.push(...discarded);
    }
    events.push({
        type: "choseCards",
        seat,
        card: src.card,
        keyword: src.keyword,
        kept: [...kept],
        discarded,
        ...(opts.finalScoring ? { finalScoring: true } : {}),
        privateTo: opts.shown ? null : seat,
    });
}

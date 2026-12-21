// 客户端发来的指令先过一遍格式（照大创的 rooms/moveSchema.ts）：
// 字段齐不齐、类型对不对、数字在不在范围里、字符串有没有长得离谱。格式不对的连引擎都进不去。
// 规则上能不能走是引擎（validateMove）的事，这里只管"长得像不像一条指令"。
// 对着引擎 types.ts 里的 Move、DecisionChoice、ManualOp 一项项写；引擎加了指令，这里也要加（测试会提醒）。
import { BUILDING_TYPES, MAP_BONUSES, type BuildingType, type MapBonus, type Move } from "@ark/engine";
import z from "zod";

/** 牌的编号、决定的编号：不长，只有字母数字和几个符号 */
const Id = z.string().min(1).max(40).regex(/^[A-Za-z0-9_\-?]+$/);
/** 六角格："q,r" */
const Hex = z.string().max(12).regex(/^-?\d{1,3},-?\d{1,3}$/);
const Hexes = z.array(Hex).min(1).max(8);
const Action = z.enum(["animals", "cards", "build", "association", "sponsors"]);
const Building = z.enum(BUILDING_TYPES as [BuildingType, ...BuildingType[]]);
const Continent = z.enum(["africa", "americas", "asia", "australia", "europe"]);
const University = z.enum([
    "handLimit",
    "science2",
    "science1reputation2",
    // 海洋世界的新大学（M7-4）
    "marinePredator",
    "marineHerbivore",
    "marineBird",
    "marineReptile",
    "marinePrimate",
    "marineSeaAnimal",
]);
/** 展示区第几格（0 起） */
const Slot = z.number().int().min(0).max(5);
/** 花几个 X 标记 */
const X = z.number().int().min(0).max(5);
/** 小的整数（张数、加减多少） */
const Small = (min: number, max: number) => z.number().int().min(min).max(max);

const From = z.union([z.literal("hand"), Slot]);

const BuildSpec = z.strictObject({
    building: Building,
    hexes: Hexes,
});

const DrawBatch = {
    deck: Small(0, 10),
    slots: z.array(Slot).max(6),
};

/** 住哪二选一：at（饲养区）或者 share（群集动物和哪只住一起，M4-3-1）；两样都写、都不写引擎会拒绝 */
/** 收入和能力的先后（12-17 22:46） */
const Order = z.array(z.string().max(20)).max(10);
const AnimalPlay = z.strictObject({ card: Id, from: From, at: Hex.optional(), share: Id.optional(), order: Order.optional(), first: z.string().max(20).optional(), boost: z.boolean().optional(), useTile: z.boolean().optional() });

const SponsorPlay = z.strictObject({ card: Id, from: From, building: Hexes.optional(), order: Order.optional(), first: z.string().max(20).optional() });

const AssociationTask = z.discriminatedUnion("task", [
    // extra：生人协 II 多放的工人（M7-5-3）
    z.strictObject({ task: z.literal("reputation"), extra: Small(1, 2).optional() }),
    z.strictObject({ task: z.literal("partnerZoo"), continent: Continent, extra: Small(1, 2).optional() }),
    z.strictObject({ task: z.literal("university"), university: University, extra: Small(1, 2).optional() }),
    z.strictObject({ task: z.literal("hire"), extra: Small(1, 2).optional() }),
    z.strictObject({
        task: z.literal("project"),
        extra: Small(1, 2).optional(),
        support: z.strictObject({
            card: Id,
            from: z.union([z.literal("board"), z.literal("hand"), Slot]),
            slot: Small(0, 2),
            token: Small(0, 6),
            release: Id.optional(),
            order: Order.optional(),
            wildcard: Id.optional(), enclosure: Hex.optional(), first: z.string().max(20).optional(),
        }),
    }),
]);

const ManualOp = z.discriminatedUnion("op", [
    z.strictObject({ op: z.enum(["money", "appeal", "conservation", "reputation", "xTokens"]), delta: Small(-100, 100) }),
    z.strictObject({ op: z.literal("draw"), count: Small(1, 10) }),
    z.strictObject({ op: z.literal("takeDisplay"), slot: Slot }),
    z.strictObject({ op: z.literal("discard"), card: Id }),
    z.strictObject({ op: z.literal("break"), delta: Small(-20, 20) }),
    z.strictObject({ op: z.literal("build"), building: Building, hexes: Hexes }),
    z.strictObject({ op: z.literal("upgrade"), card: Action }),
    z.strictObject({ op: z.literal("activateWorker") }),
]);

const DecisionChoice = z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("takeFromDisplay"), slot: Slot.nullable() }),
    z.strictObject({ kind: z.literal("drawCards"), ...DrawBatch }),
    z.strictObject({ kind: z.literal("discardCards"), cards: z.array(Id).max(20) }),
    z.strictObject({ kind: z.literal("playAnimal"), play: AnimalPlay.nullable() }),
    z.strictObject({ kind: z.literal("animalEffect"), item: z.string().max(20) }),
    z.strictObject({ kind: z.literal("upgradeAction"), card: Action }),
    z.strictObject({ kind: z.literal("laterReputation") }),
    z.strictObject({ kind: z.literal("incomeEffect"), item: z.string().max(20) }),
    z.strictObject({ kind: z.literal("sponsorEffect"), item: z.string().max(20) }),
    z.strictObject({ kind: z.literal("projectEffect"), item: z.string().max(20) }),
    z.strictObject({ kind: z.literal("freeEnclosure"), hexes: Hexes.nullable() }),
    z.strictObject({ kind: z.literal("playSponsor"), play: SponsorPlay.nullable(), breakMoney: z.boolean().optional() }),
    z.strictObject({ kind: z.literal("manualDone") }),
    z.strictObject({ kind: z.literal("moreAssociation"), task: AssociationTask.nullable(), donate: z.boolean().optional(), takeCard: z.boolean().optional() }),
    z.strictObject({ kind: z.literal("conservation2"), upgrade: Action.optional() }),
    z.strictObject({ kind: z.literal("conservationTile"), tile: Small(0, 1).nullable() }),
    // 声望 15 格（海洋世界，M7-4）
    z.strictObject({ kind: z.literal("reputationTile"), take: z.boolean() }),
    z.strictObject({ kind: z.literal("placeMultiplier"), card: Action }),
    z.strictObject({ kind: z.literal("takeUniversity"), university: University.nullable() }),
    z.strictObject({ kind: z.literal("takePartnerZoo"), continent: Continent.nullable() }),
    z.strictObject({ kind: z.literal("sponsorForMoney"), play: SponsorPlay.nullable() }),
    z.strictObject({ kind: z.literal("sponsorExtra"), option: z.string().max(40).nullable() }),
    z.strictObject({ kind: z.literal("cardsChoice"), snap: z.number().int().min(0).max(5).optional() }),
    z.strictObject({ kind: z.literal("discardFinalScoring"), card: Id }),
    // M4-2 动物能力的决定
    z.strictObject({ kind: z.literal("chooseCards"), cards: z.array(Id).max(10) }),
    // 海洋世界的能力要选的（M7-2）："slot:2"、"card:401"、"task:project"、"hex:3,2"、"ab:529:0"、"x2money"……
    z.strictObject({ kind: z.literal("marine"), option: z.string().max(40).nullable() }),
    z.strictObject({ kind: z.literal("sellCards"), cards: z.array(Id).max(10) }),
    z.strictObject({ kind: z.literal("tuckCards"), cards: z.array(Id).max(10) }),
    z.strictObject({ kind: z.literal("digging"), slot: Slot.optional(), discard: Id.optional() }),
    z.strictObject({ kind: z.literal("snapCard"), slot: Slot.optional(), refill: z.boolean().optional() }),
    z.strictObject({ kind: z.literal("takeBaseProject"), project: Id.nullable() }),
    // M4-4：机灵、推动挪哪张卡到几号位（null 是不挪）；再做一个行动不做了
    z.strictObject({ kind: z.literal("moveActionCard"), card: Action.nullable(), to: z.union([z.literal(1), z.literal(5)]).optional() }),
    z.strictObject({ kind: z.literal("extraAction") }),
    // M4-5：偷窃、催眠挑谁；催眠不做了；被偷的人给钱还是给牌
    z.strictObject({ kind: z.literal("pickPlayer"), seat: z.number().int().min(0).max(3) }),
    z.strictObject({ kind: z.literal("hypnosis") }),
    z.strictObject({ kind: z.literal("pilfer"), give: z.enum(["money", "card"]) }),
    // M4-3-1 搬动物进刚造好的特殊饲养区
    z.strictObject({ kind: z.literal("chooseMap"), map: z.string().max(10) }),
    z.strictObject({ kind: z.literal("draftPick"), cards: z.array(z.string().max(20)).max(2) }),
    z.strictObject({ kind: z.literal("moveIn"), cards: z.array(Id).max(20), from: z.array(Hex.nullable()).max(20).optional() }),
    // M4-3 免费放建筑（姿态、炫耀）：都不写是不放了
    z.strictObject({ kind: z.literal("placeBuilding"), building: Building.optional(), hexes: Hexes.optional() }),
    // M5-3 考古学家拿哪种放置奖励（null 不拿）；世界动物园协会特别任务标小型还是大型（12-18 13:23 补上）
    z.strictObject({ kind: z.literal("archaeologist"), bonus: z.enum(MAP_BONUSES as unknown as [MapBonus, ...MapBonus[]]).nullable() }),
    z.strictObject({ kind: z.literal("wazaSize"), size: z.enum(["small", "large"]) }),
]);

export const MoveSchema = z.discriminatedUnion("t", [
    z.strictObject({ t: z.literal("keepCards"), keep: z.array(Id).max(8) }),
    // hypnosis：回答催眠，用对象的卡（M4-5）
    z.strictObject({ t: z.literal("build"), x: X, builds: z.array(BuildSpec).min(1).max(8), hypnosis: z.boolean().optional() }),
    z.strictObject({ t: z.literal("cards"), x: X, snap: Slot.optional(), snapAlso: Slot.optional(), draw: z.strictObject(DrawBatch).optional(), hypnosis: z.boolean().optional() }),
    z.strictObject({ t: z.literal("animals"), x: X, play: AnimalPlay.optional(), reputation: z.boolean().optional(), hypnosis: z.boolean().optional() }),
    z.strictObject({ t: z.literal("association"), x: X, tasks: z.array(AssociationTask).max(4), donate: z.boolean().optional(), pass: z.boolean().optional(), hypnosis: z.boolean().optional() }),
    z.strictObject({ t: z.literal("sponsors"), x: X, play: SponsorPlay.optional(), breakMoney: z.boolean().optional(), extra: z.string().max(40).optional(), hypnosis: z.boolean().optional() }),
    z.strictObject({ t: z.literal("manual"), op: ManualOp }),
    z.strictObject({ t: z.literal("xToken"), card: Action }),
    z.strictObject({ t: z.literal("harbor"), card: Id }),
    // 留着的奖励板块（海洋世界，M7-4）
    z.strictObject({ t: z.literal("tile"), tile: z.enum(["overtime", "sponsorMoney"]), task: z.enum(["reputation", "partnerZoo", "university", "project"]).optional() }),
    z.strictObject({ t: z.literal("boostAnimal") }),
    z.strictObject({ t: z.literal("decide"), id: Id, choice: DecisionChoice }),
    z.strictObject({ t: z.literal("endTurn") }),
]);

// 编译时核对：schema 解析出来的东西一定能当成引擎的 Move 用（引擎改了指令、这里没跟上，类型检查会报错）
type Parsed = z.infer<typeof MoveSchema>;
const _check: (m: Parsed) => Move = (m) => m;
void _check;

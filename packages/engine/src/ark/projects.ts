// 保护项目（规则书第 15 页、卡面）。
//  - 打出新的项目牌：放到协会板上方最左边，原来的往右挪；超过 2/3/4 张（看人数）最右边那张进弃牌堆，上面的标记回各人手边
//  - 支持：满足一档没被占的条件，每人每个项目只能支持一次；从地图左边拿一个标记放上去，拿这一档的奖励和那一格的奖励
//  - 条件：
//      基础 / 普通项目：动物园里的图标数 ≥ 这一档的数字
//      放归野外：放走一只有这个大洲图标的动物，它要的标准饲养区大小：第 1 档 ≥ 4、第 2 档 = 3、第 3 档 ≤ 2；
//                吸引力退回这只动物的吸引力；打出这张牌的人 +1 声望
//      繁育计划：有 1 只这个类别的动物，并且有和它同大洲的伙伴动物园
import { checkOrder, inOrder } from "./order.js";
import { animalById, projectById, type ContinentTag, type ProjectCard, type Tag } from "./content/index.js";
import { flipChoices, flipEnclosureFor } from "./animals.js";
import type { HexId } from "./hex.js";
import { takeMapBonus } from "./bonuses.js";
import { MAX_PROJECTS_ABOVE, RELEASE_PLAY_REPUTATION, RELEASE_SIZE } from "./constants.js";
import { reputationRange } from "./display.js";
import { zooMap } from "./content/maps/index.js";
import { CONTINENT_TAGS, projectIconCount } from "./icons.js";
import { gainAppeal, gainConservation, gainReputation } from "./resources.js";
import { MIGRATION_CP, owns, WILDCARD_SPONSORS } from "./effects/sponsors/rules.js";
import type { CardId, GameEvent, GameState, PlayerState, ProjectState, ProjectSupport, RuleError, Seat } from "./types.js";
import { hasKept, useKept } from "./marineBoard.js";

/** 场上的项目（上方 + 下方基础项目）里找这张 */
export function projectOnBoard(state: GameState, card: string): ProjectState | undefined {
    return state.board.projects.find((x) => x.card === card) ?? state.board.baseProjects.find((x) => x.card === card);
}

export function validateSupport(state: GameState, seat: Seat, s: ProjectSupport, associationUpgraded: boolean): RuleError | null {
    const p = state.players[seat];
    const card = projectById(s.card);
    if (card === undefined) return "not-a-project";

    let onBoard: ProjectState | undefined;
    if (s.from === "board") {
        onBoard = projectOnBoard(state, s.card);
        if (onBoard === undefined) return "not-a-project";
    } else if (s.from === "hand") {
        if (!p.hand.includes(s.card)) return "not-in-hand";
    } else {
        if (!associationUpgraded) return "not-upgraded";
        if (!Number.isInteger(s.from) || s.from < 0 || s.from >= reputationRange(state, seat)) return "out-of-range";
        if (state.board.display[s.from] !== s.card) return "empty-slot";
        if (p.money < s.from + 1) return "not-enough-money";
    }

    if (!Number.isInteger(s.slot) || s.slot < 0 || s.slot >= card.slots.length) return "wrong-choice";
    if (checkOrder(s.order, projectEffectItems(card, s.slot)) !== null) return "wrong-choice";
    if (s.first !== undefined && (s.order !== undefined || !projectSupportItems(p, card, s).includes(s.first))) return "wrong-choice";
    if (s.wildcard === "tile") {
        // "基础项目 +1"板块（海洋世界，M7-4）
        if (card.type !== "Base" || !hasKept(p, "baseIcon")) return "wrong-choice";
    } else if (s.wildcard !== undefined) {
        if (card.type !== "Base" || !(WILDCARD_SPONSORS as readonly string[]).includes(s.wildcard) || !owns(p, s.wildcard)) return "wrong-choice";
        if ((p.sponsorTokens?.[s.wildcard] ?? 0) < 1) return "wrong-choice";
    }
    if (onBoard !== undefined) {
        // 迁徙记录（224）：放归野外项目能支持好几次（M5-3）
        const again = card.type === "Release" && owns(p, "224");
        if (onBoard.tokens.includes(seat) && !again) return "already-supported";
        if (onBoard.tokens[s.slot] !== null) return "slot-taken";
    }
    const left = zooMap(p.map).leftSide;
    if (!Number.isInteger(s.token) || s.token < 0 || s.token >= left.length) return "wrong-choice";
    if (p.leftTaken.includes(s.token)) return "token-taken";
    return checkCondition(p, card, s);
}

/** 这一档的条件满不满足 */
export function checkCondition(p: PlayerState, card: ProjectCard, s: ProjectSupport): RuleError | null {
    const slot = card.slots[s.slot];
    switch (card.type) {
        case "Release": {
            if (s.release === undefined) return "condition-not-met-project";
            const released = p.animals.find((a) => a.card === s.release);
            if (released === undefined) return "condition-not-met-project";
            const animal = animalById(s.release)!;
            // 翻哪个饲养区（12-18 02:33）：要是能翻的那几个之一；住特殊饲养区、和别的动物住一起的不翻，不能写
            if (s.enclosure !== undefined) {
                if (released.housing !== "standard" || released.shared) return "wrong-enclosure";
                if (!flipChoices(p, animal).some((b) => b.hexes.includes(s.enclosure!))) return "wrong-enclosure";
            }
            if (!animal.tags.includes(card.tag)) return "condition-not-met-project";
            if (!RELEASE_SIZE[s.slot](animal.size)) return "condition-not-met-project";
            return null;
        }
        case "Breed": {
            if (s.release !== undefined) return "wrong-choice";
            const ok = p.animals.some((a) => {
                const tags = animalById(a.card)!.tags;
                return tags.includes(card.tag) && tags.some((t) => (CONTINENT_TAGS as readonly Tag[]).includes(t) && p.partnerZoos.includes(t as ContinentTag));
            });
            return ok ? null : "condition-not-met-project";
        }
        default: {
            if (s.release !== undefined) return "wrong-choice";
            // 全球繁育计划、育种计划的标记当 1 个图标（M5-3）
            const extra = s.wildcard !== undefined ? 1 : 0;
            return projectIconCount(p, card.tag) + extra >= (slot.indicator ?? 0) ? null : "condition-not-met-project";
        }
    }
}

/** 支持一个项目（已经查过能支持）。新打出来的先放上协会板 */
export function supportProject(state: GameState, seat: Seat, s: ProjectSupport, events: GameEvent[]) {
    const p = state.players[seat];
    const card = projectById(s.card)!;
    // 点一样拿一样（12-18 14:31）：打出放归野外项目的 +声望、迁徙记录的 +1 保护点也进那一排，这里先不拿
    const stepwise = s.first !== undefined;
    let target = s.from === "board" ? projectOnBoard(state, s.card)! : playNewProject(state, seat, s, card, events, stepwise);

    target.tokens[s.slot] = seat;
    p.leftTaken.push(s.token);
    events.push({ type: "projectSupported", seat, card: s.card, slot: s.slot, token: s.token });

    if (s.release !== undefined) releaseAnimal(state, seat, s.release, events, s.enclosure);
    if (s.wildcard === "tile") useKept(p, "baseIcon", events);
    else if (s.wildcard !== undefined) {
        p.sponsorTokens![s.wildcard] -= 1;
        events.push({ type: "sponsorTokenUsed", seat, card: s.wildcard });
    }
    // 迁徙记录（224）：支持放归野外 +1 保护点（M5-3）
    if (!stepwise && card.type === "Release" && owns(p, "224")) gainConservation(state, seat, MIGRATION_CP, "赞助商 224", events);

    if (stepwise) {
        const items = projectSupportItems(p, card, s);
        runProjectItems(state, seat, s.card, s.slot, s.token, [s.first!], events);
        continueProjectEffects(state, seat, s.card, s.slot, s.token, items.filter((i) => i !== s.first), events);
        return;
    }
    // 那一档的奖励、地图左边标记的奖励按自己挑的顺序拿（12-17 22:46）
    runProjectItems(state, seat, s.card, s.slot, s.token, inOrder(s.order, projectEffectItems(card, s.slot)), events);
}

/** 按顺序拿这几样："bonus:N" 那一档的奖励、"token" 地图左边标记的奖励、"play" 打出放归野外项目的声望、"migration" 迁徙记录的保护点 */
export function runProjectItems(state: GameState, seat: Seat, cardId: CardId, slot: number, token: number, items: readonly string[], events: GameEvent[]) {
    const p = state.players[seat];
    const card = projectById(cardId)!;
    const why = `保护项目 ${cardId}`;
    for (const item of items) {
        if (item === "token") takeMapBonus(state, seat, zooMap(p.map).leftSide[token].bonus, "地图左边的奖励", events);
        else if (item === "play") gainReputation(state, seat, RELEASE_PLAY_REPUTATION, "打出放归野外项目", events);
        else if (item === "migration") gainConservation(state, seat, MIGRATION_CP, "赞助商 224", events);
        else {
            const b = card.slots[slot].bonuses[Number(item.slice("bonus:".length))];
            if (b.bonusType === "Conservation Point") gainConservation(state, seat, b.bonusValue, why, events);
            else gainReputation(state, seat, b.bonusValue, why, events);
        }
    }
}

/** 还剩的几样：只剩一样直接拿，好几样排成决定等玩家点（12-18 14:31） */
export function continueProjectEffects(state: GameState, seat: Seat, card: CardId, slot: number, token: number, rest: string[], events: GameEvent[]) {
    if (rest.length === 1) runProjectItems(state, seat, card, slot, token, rest, events);
    else if (rest.length > 1) state.pending.push({ id: `d${state.decisionSeq++}`, seat, kind: "projectEffects", card, slot, token, items: rest });
}

/** 支持这一档时拿的几样（按默认顺序）：那一档的每个奖励、地图左边标记的奖励 */
export function projectEffectItems(card: ProjectCard, slot: number): string[] {
    return [...(card.slots[slot]?.bonuses ?? []).map((_, i) => `bonus:${i}`), "token"];
}

/** 一样一样点时的那一排（12-18 14:31）：再加上新打出的放归野外项目的声望、迁徙记录的保护点 */
export function projectSupportItems(p: PlayerState, card: ProjectCard, s: Pick<ProjectSupport, "slot" | "from">): string[] {
    const items = projectEffectItems(card, s.slot);
    if (card.type === "Release" && s.from !== "board") items.push("play");
    if (card.type === "Release" && owns(p, "224")) items.push("migration");
    return items;
}

/** 从手牌或展示区打出一张新项目牌，放到协会板上方最左边；挤掉最右边那张 */
function playNewProject(state: GameState, seat: Seat, s: ProjectSupport, card: ProjectCard, events: GameEvent[], deferReputation = false): ProjectState {
    const p = state.players[seat];
    const b = state.board;
    let cost = 0;
    const from = s.from as "hand" | number;
    if (from === "hand") {
        p.hand.splice(p.hand.indexOf(s.card), 1);
    } else {
        cost = from + 1;
        p.money -= cost;
        b.display[from] = null; // 回合结束才补
    }
    const placed: ProjectState = { card: s.card, tokens: card.slots.map(() => null) };
    b.projects.unshift(placed);
    let discarded: string | null = null;
    if (b.projects.length > MAX_PROJECTS_ABOVE[state.options.playerCount]) {
        // 最右边那张进弃牌堆；上面的标记回各人手边，不回地图（不用记）
        discarded = b.projects.pop()!.card;
        b.discard.push(discarded);
    }
    events.push({ type: "projectPlayed", seat, card: s.card, from, cost, discarded });
    if (card.type === "Release" && !deferReputation) gainReputation(state, seat, RELEASE_PLAY_REPUTATION, "打出放归野外项目", events);
    return placed;
}

/** 放归野外：动物离开动物园（进弃牌堆），吸引力退回它的吸引力；特殊饲养区的标记拿掉，标准饲养区按勘误翻一个回空 */
export function releaseAnimal(state: GameState, seat: Seat, cardId: string, events: GameEvent[], enclosure?: HexId) {
    const p = state.players[seat];
    const i = p.animals.findIndex((a) => a.card === cardId);
    const [a] = p.animals.splice(i, 1);
    const card = animalById(cardId)!;
    if (a.housing === "standard" && !a.shared) flipEnclosureFor(p, card, enclosure); // 群集动物没翻过饲养区，也不翻回去（M4-3）
    // 育儿袋压着的牌一起进弃牌堆，吸引力不退（说明册，M4-2）
    state.board.discard.push(cardId, ...(a.under ?? []));
    const back = Math.min(card.appeal ?? 0, p.appeal);
    if (back > 0) gainAppeal(state, seat, -back, "放归野外", events);
    events.push({ type: "released", seat, card: cardId, appeal: back });
}

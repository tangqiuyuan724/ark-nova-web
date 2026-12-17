// M1-4：动物行动 I / II、打出条件、费用、饲养区（标准、萌宠园、爬行馆、鸟禽馆）、造特殊饲养区时搬动物。
import { describe, expect, it } from "vitest";
import {
    adjacentTerrain,
    applyMove,
    BUILDINGS,
    buildableHexes,
    checkInvariants,
    createGame,
    getLegalMoves,
    isKeepDecision,
    nextRandom,
    pickRandomMove,
    placements,
    seatsToAct,
    validateMove,
    validatePlacement,
    type ActionType,
    type AnimalPlay,
    type BuildingType,
    type GameState,
    type HexId,
    type Move,
    type PlayerCount,
} from "../src/ark/index.js";
import { walkSeeds } from "./helpers.js";

function seeded(seed: number) {
    let s = seed;
    return () => {
        let r: number;
        [r, s] = nextRandom(s);
        return r;
    };
}

function started(n: PlayerCount = 2, seed = "animals"): GameState {
    let s = createGame({ playerCount: n }, seed);
    while (s.phase === "setup") {
        const d = s.pending.filter(isKeepDecision)[0];
        s = applyMove(s, d.seat, { t: "keepCards", keep: d.options.slice(0, 4) }).state;
    }
    return s;
}

function putCard(s: GameState, seat: number, card: ActionType, slot: number, upgraded = false) {
    const slots = s.players[seat].actionSlots;
    const i = slots.findIndex((c) => c.type === card);
    const [c] = slots.splice(i, 1);
    c.upgraded = upgraded;
    slots.splice(slot, 0, c);
}

/** 把一张牌放到 seat 的手里（从它原来在的地方拿走；牌数不变） */
function give(s: GameState, seat: number, id: string) {
    const b = s.board;
    if (b.deck.includes(id)) b.deck.splice(b.deck.indexOf(id), 1);
    else if (b.discard.includes(id)) b.discard.splice(b.discard.indexOf(id), 1);
    else if (b.display.includes(id)) b.display[b.display.indexOf(id)] = b.deck.shift()!;
    else {
        const owner = s.players.find((p) => p.hand.includes(id));
        if (owner === undefined) throw new Error(`找不到牌 ${id}`);
        owner.hand[owner.hand.indexOf(id)] = b.deck.shift()!;
    }
    s.players[seat].hand.push(id);
}

/** 把一张牌放到展示区第 slot 格（原来那张换回牌库顶） */
function toDisplay(s: GameState, slot: number, id: string) {
    const b = s.board;
    if (b.display.includes(id)) return;
    const old = b.display[slot]!;
    if (b.deck.includes(id)) b.deck.splice(b.deck.indexOf(id), 1);
    else {
        const owner = s.players.find((p) => p.hand.includes(id))!;
        owner.hand[owner.hand.indexOf(id)] = b.deck.shift()!;
    }
    b.display[slot] = id;
    b.deck.unshift(old);
}

/** 直接在地图上放一个建筑（不花钱、不算行动），挑第一个满足 pred 的合法位置 */
function place(s: GameState, seat: number, type: BuildingType, pred: (hexes: HexId[]) => boolean = () => true): HexId[] {
    const p = s.players[seat];
    for (const at of buildableHexes(p)) {
        for (const hexes of placements(BUILDINGS[type].shape, BUILDINGS[type].allowMirror, at)) {
            if (validatePlacement(p, type, hexes, true) === null && pred(hexes)) {
                p.buildings.push({ type, hexes, ...(BUILDINGS[type].standard ? { occupied: false } : {}) });
                return hexes;
            }
        }
    }
    throw new Error(`放不下 ${type}`);
}

/** 动物卡放在强度 strength 的位置 */
function animalsAt(strength: number, upgraded = false): GameState {
    const s = started();
    putCard(s, s.turn!, "animals", strength - 1, upgraded);
    s.players[s.turn!].money = 100;
    return s;
}

const START_ENCLOSURE = "0,4"; // 地图 A 开局那个 3 格饲养区
const KIOSK = "0,3";
const play = (card: string, at: HexId, from: "hand" | number = "hand"): AnimalPlay => ({ card, from, at });
const animals = (p: AnimalPlay, x = 0, reputation?: boolean): Move => ({ t: "animals", x, play: p, ...(reputation ? { reputation } : {}) });
const err = (s: GameState, move: Move) => validateMove(s, s.turn!, move);
const me = (s: GameState) => s.players[s.turn!];
/** 打出有能力的动物会多一个手动结算的决定（M1-6）；这里只看动物行动自己的决定 */
/** 手动结算、"做完以后"挪行动卡（耳廓狐的机灵，M4-4）以外的决定 */
const noManual = (pending: GameState["pending"]) => pending.filter((d) => d.kind !== "manual" && d.kind !== "moveActionCard");
const animalDecision = (s: GameState) => s.pending.find((d) => d.kind === "playAnimal")!;
/** 把手动结算的决定都答成"结算完了" */
function settleManual(s: GameState): GameState {
    for (const d of s.pending.filter((x) => x.kind === "manual")) s = applyMove(s, d.seat, { t: "decide", id: d.id, choice: { kind: "manualDone" } }).state;
    // 耳廓狐的机灵（M4-4）：不挪
    for (const d of s.pending.filter((x) => x.kind === "moveActionCard")) s = applyMove(s, d.seat, { t: "decide", id: d.id, choice: { kind: "moveActionCard", card: null } }).state;
    return s;
}

describe("动物 I（规则书第 11 页）", () => {
    it("强度 1 一只都不能打；2~4 打 1 只；5 打 2 只（第二只排成决定）", () => {
        const s1 = animalsAt(1);
        give(s1, s1.turn!, "405");
        expect(err(s1, animals(play("405", START_ENCLOSURE)))).toBe("nothing-to-do");

        for (const strength of [2, 3, 4]) {
            const s = animalsAt(strength);
            give(s, s.turn!, "405");
            const r = applyMove(s, s.turn!, animals(play("405", START_ENCLOSURE)));
            expect(noManual(r.state.pending)).toEqual([]);
        }
        const s5 = animalsAt(5);
        give(s5, s5.turn!, "405");
        const r = applyMove(s5, s5.turn!, animals(play("405", START_ENCLOSURE)));
        expect(noManual(r.state.pending)).toMatchObject([{ kind: "playAnimal", remaining: 1 }]);
    });

    it("耳廓狐住进开局的 3 格饲养区：付 8 元，+3 吸引力，饲养区翻到有动物，卡挪到 1 号位", () => {
        const s = animalsAt(3);
        const seat = s.turn!;
        give(s, seat, "405");
        const before = me(s);
        const r = applyMove(s, seat, animals(play("405", START_ENCLOSURE)));
        const p = r.state.players[seat];
        expect(p.money).toBe(before.money - 8);
        expect(p.appeal).toBe(before.appeal + 3);
        expect(p.hand).not.toContain("405");
        expect(p.animals).toEqual([{ card: "405", housing: "standard", tokens: 0 }]);
        expect(p.buildings.find((b) => b.hexes.includes(START_ENCLOSURE))!.occupied).toBe(true);
        expect(p.actionSlots[0].type).toBe("animals");
        expect(r.events).toContainEqual({ type: "animalPlayed", seat, card: "405", from: "hand", cost: 8, housing: "standard", at: START_ENCLOSURE });
        expect(checkInvariants(r.state)).toEqual([]);
    });

    it("饲养区：有动物的、太小的、不是饲养区的都不行", () => {
        const s = animalsAt(3);
        const seat = s.turn!;
        give(s, seat, "404"); // 狞猫，2 格
        s.players[seat].buildings.find((b) => b.hexes.includes(START_ENCLOSURE))!.occupied = true;
        s.players[seat].animals.push({ card: s.board.deck.shift()!, housing: "standard", tokens: 0 }); // 占着的那只
        expect(err(s, animals(play("404", START_ENCLOSURE)))).toBe("enclosure-occupied");
        const one = place(s, seat, "enclosure1");
        expect(err(s, animals(play("404", one[0])))).toBe("enclosure-too-small");
        expect(err(s, animals(play("404", KIOSK)))).toBe("wrong-enclosure");
        expect(err(s, animals(play("404", "8,4")))).toBe("wrong-enclosure"); // 不是建筑
    });

    it("要挨着岩石、水：只数饲养区外面一圈的地图格", () => {
        const s = animalsAt(3);
        const seat = s.turn!;
        give(s, seat, "413"); // 美洲狮：3 格，要 1 格岩石
        give(s, seat, "423"); // 新西兰海狮：3 格，要 1 格水
        const p = me(s);
        const dry = place(s, seat, "enclosure3", (h) => {
            const t = adjacentTerrain(p, h);
            return t.rock === 0 && t.water === 0;
        });
        expect(err(s, animals(play("413", dry[0])))).toBe("needs-rock");
        expect(err(s, animals(play("423", dry[0])))).toBe("needs-water");
        // 开局的 3 格饲养区挨着 1 格岩石、1 格水
        const start = p.buildings.find((b) => b.hexes.includes(START_ENCLOSURE))!;
        expect(adjacentTerrain(p, start.hexes)).toEqual({ rock: 1, water: 1 });
        expect(err(s, animals(play("413", START_ENCLOSURE)))).toBeNull();
        expect(err(s, animals(play("423", START_ENCLOSURE)))).toBeNull();
    });

    it("要先付得起全价", () => {
        const s = animalsAt(3);
        give(s, s.turn!, "405");
        me(s).money = 7;
        expect(err(s, animals(play("405", START_ENCLOSURE)))).toBe("not-enough-money");
        me(s).money = 8;
        expect(err(s, animals(play("405", START_ENCLOSURE)))).toBeNull();
    });

    it("I 面不能从展示区打", () => {
        const s = animalsAt(3);
        toDisplay(s, 0, "405");
        expect(err(s, animals(play("405", START_ENCLOSURE, 0)))).toBe("not-upgraded");
    });

    it("保护点、声望也照牌上加", () => {
        const s = animalsAt(5);
        const seat = s.turn!;
        give(s, seat, "440"); // 山貘：2 格、1 岩石，+1 保护点
        give(s, seat, "435"); // 马来貘：2 格，+1 声望
        const two = place(s, seat, "enclosure2");
        let r = applyMove(s, seat, animals(play("440", START_ENCLOSURE)));
        // 山貘的刨挖 2（M4-2）：先不挖了，才能打下一只
        const dig = r.state.pending.find((d) => d.kind === "digging")!;
        r = applyMove(r.state, seat, { t: "decide", id: dig.id, choice: { kind: "digging" } });
        const id = animalDecision(r.state).id;
        r = applyMove(r.state, seat, { t: "decide", id, choice: { kind: "playAnimal", play: play("435", two[0]) } });
        const p = r.state.players[seat];
        expect(p.conservation).toBe(1);
        expect(p.reputation).toBe(2);
        expect(p.appeal).toBe(me(s).appeal + 4 + 5);
    });
});

describe("打出条件（牌左边）", () => {
    it("狮子要 3 个食肉图标：已经打出的动物上的才算，自己身上的不算", () => {
        const s = animalsAt(3);
        const seat = s.turn!;
        give(s, seat, "402");
        place(s, seat, "enclosure4");
        const at = me(s).buildings.at(-1)!.hexes[0];
        const addPredator = (id: string) => {
            s.board.deck.splice(s.board.deck.indexOf(id), 1);
            const enc = place(s, seat, "enclosure1");
            me(s).buildings.at(-1)!.occupied = true;
            me(s).animals.push({ card: id, housing: "standard", tokens: 0 });
            return enc;
        };
        addPredator("405");
        addPredator("410");
        expect(err(s, animals(play("402", at)))).toBe("condition-not-met");
        addPredator("404");
        expect(err(s, animals(play("402", at)))).toBeNull();
    });

    it("花豹要非洲的伙伴动物园；有了还便宜 3 元", () => {
        const s = animalsAt(3);
        give(s, s.turn!, "403");
        expect(err(s, animals(play("403", START_ENCLOSURE)))).toBe("condition-not-met");
        me(s).partnerZoos.push("africa");
        const r = applyMove(s, s.turn!, animals(play("403", START_ENCLOSURE)));
        expect(r.events).toContainEqual(expect.objectContaining({ type: "animalPlayed", cost: 20 - 3 }));
    });

    it("伙伴动物园折扣按牌上的大洲图标数：欧洲野牛两个欧洲图标，便宜 6 元", () => {
        const s = animalsAt(3);
        give(s, s.turn!, "441");
        me(s).partnerZoos.push("europe");
        const five = place(s, s.turn!, "enclosure5");
        const r = applyMove(s, s.turn!, animals(play("441", five[0])));
        expect(r.events).toContainEqual(expect.objectContaining({ type: "animalPlayed", cost: 19 - 6 }));
    });

    it("要求动物 II 的牌：I 面打不了，II 面能打", () => {
        const s = animalsAt(3);
        give(s, s.turn!, "432"); // 印度犀：4 格
        const four = place(s, s.turn!, "enclosure4");
        expect(err(s, animals(play("432", four[0])))).toBe("condition-not-met");
        me(s).actionSlots.find((c) => c.type === "animals")!.upgraded = true;
        expect(err(s, animals(play("432", four[0])))).toBeNull();
    });
});

describe("特殊饲养区（规则书第 12 页）", () => {
    it("萌宠园：宠物只能住这里，每只 1 个标记，最多 3 个", () => {
        const s = animalsAt(5);
        const seat = s.turn!;
        const pets = ["519", "520", "521", "522"];
        for (const c of pets) give(s, seat, c);
        expect(err(s, animals(play("519", START_ENCLOSURE)))).toBe("wrong-enclosure");
        const zoo = place(s, seat, "pettingZoo");
        let r = applyMove(s, seat, animals(play("519", zoo[0])));
        r = applyMove(r.state, seat, { t: "decide", id: animalDecision(r.state).id, choice: { kind: "playAnimal", play: play("520", zoo[1]) } });
        let st = r.state;
        st.players[seat].animals.push({ card: "521", housing: "pettingZoo", tokens: 1 });
        st.players[seat].hand.splice(st.players[seat].hand.indexOf("521"), 1);
        expect(checkInvariants(st)).toEqual([]);
        st.acted = false;
        putCard(st, seat, "animals", 4); // 打完卡挪到了 1 号位，挪回去再试
        expect(validateMove(st, seat, animals(play("522", zoo[0])))).toBe("enclosure-full");
        // 宠物不占标准饲养区
        expect(st.players[seat].buildings.find((b) => b.hexes.includes(START_ENCLOSURE))!.occupied).toBe(false);
    });

    it("规则书的例子：宽吻凯门鳄能住 5 格标准饲养区，也能住爬行馆（占 2 个标记，爬行馆也要挨着水）", () => {
        const s = animalsAt(3);
        const seat = s.turn!;
        give(s, seat, "480");
        const p = me(s);
        const house = place(s, seat, "reptileHouse", (h) => adjacentTerrain(p, h).water >= 1);
        const r = applyMove(s, seat, animals(play("480", house[0])));
        expect(r.state.players[seat].animals).toEqual([{ card: "480", housing: "reptileHouse", tokens: 2 }]);

        const s2 = animalsAt(3);
        give(s2, s2.turn!, "480");
        const p2 = me(s2);
        const dryHouse = place(s2, s2.turn!, "reptileHouse", (h) => adjacentTerrain(p2, h).water === 0);
        expect(err(s2, animals(play("480", dryHouse[0])))).toBe("needs-water");
    });

    it("爬行馆最多 5 个标记；小蜥蜴（卡面数据写的 0 个）不占位置", () => {
        const s = animalsAt(3);
        const seat = s.turn!;
        const p = me(s);
        const house = place(s, seat, "reptileHouse");
        give(s, seat, "473"); // 彩虹飞蜥，爬行馆 0
        give(s, seat, "476"); // 科莫多巨蜥，爬行馆 2
        for (const c of ["471", "475", "474"]) {
            s.board.deck.splice(s.board.deck.indexOf(c), 1);
            p.animals.push({ card: c, housing: "reptileHouse", tokens: c === "471" ? 2 : 1 }); // 2 + 1 + 1 = 4
        }
        expect(err(s, animals(play("476", house[0])))).toBe("enclosure-full");
        expect(err(s, animals(play("473", house[0])))).toBeNull();
    });

    it("鸟禽馆：非洲鸵鸟占 4 个标记", () => {
        const s = animalsAt(3);
        const seat = s.turn!;
        give(s, seat, "494");
        const aviary = place(s, seat, "largeBirdAviary");
        const r = applyMove(s, seat, animals(play("494", aviary[0])));
        expect(r.state.players[seat].animals).toEqual([{ card: "494", housing: "largeBirdAviary", tokens: 4 }]);
    });
});

describe("动物 II（规则书第 13 页）", () => {
    it("从声望范围内的展示区打，多付格子号的钱；拿走的格子回合结束才补", () => {
        const s = animalsAt(3, true);
        const seat = s.turn!;
        me(s).reputation = 4; // 范围第 1~3 格
        toDisplay(s, 2, "405");
        toDisplay(s, 3, "410");
        expect(err(s, animals(play("410", START_ENCLOSURE, 3)))).toBe("out-of-range");
        expect(err(s, animals(play("410", START_ENCLOSURE, 2)))).toBe("empty-slot"); // 第 3 格不是这张
        const r = applyMove(s, seat, animals(play("405", START_ENCLOSURE, 2)));
        expect(r.events).toContainEqual(expect.objectContaining({ type: "animalPlayed", from: 2, cost: 8 + 3 }));
        expect(r.state.board.display[2]).toBeNull();
        const r2 = applyMove(r.state, seat, { t: "decide", id: animalDecision(r.state).id, choice: { kind: "playAnimal", play: null } });
        const r3 = applyMove(settleManual(r2.state), seat, { t: "endTurn" });
        expect(r3.state.board.display.every((c) => c !== null)).toBe(true);
    });

    it("规则书的例子：强度 5 先 +1 声望（3 → 4），第 3 格就进了范围；+1 声望总是拿，不用选（12-18 00:49）", () => {
        const s = animalsAt(5, true);
        const seat = s.turn!;
        me(s).reputation = 3; // 范围第 1~2 格
        toDisplay(s, 2, "405");
        expect(err(s, animals(play("405", START_ENCLOSURE, 2)))).toBeNull();
        const r = applyMove(s, seat, animals(play("405", START_ENCLOSURE, 2)));
        expect(r.state.players[seat].reputation).toBe(4);
        expect(r.events).toContainEqual(expect.objectContaining({ type: "animalPlayed", from: 2, cost: 8 + 3 }));
    });

    it("+1 声望只有 II 面强度 5 才行", () => {
        const s = animalsAt(4, true);
        give(s, s.turn!, "405");
        expect(err(s, animals(play("405", START_ENCLOSURE), 0, true))).toBe("wrong-choice");
        const s1 = animalsAt(5);
        give(s1, s1.turn!, "405");
        expect(err(s1, animals(play("405", START_ENCLOSURE), 0, true))).toBe("wrong-choice");
    });

    it("强度 1 就能打 1 只；第二只可以不打；没选完不能结束回合", () => {
        const s = animalsAt(1, true);
        give(s, s.turn!, "405");
        expect(noManual(applyMove(s, s.turn!, animals(play("405", START_ENCLOSURE))).state.pending)).toEqual([]);

        const s3 = animalsAt(3, true);
        const seat = s3.turn!;
        give(s3, seat, "405");
        const r = applyMove(s3, seat, animals(play("405", START_ENCLOSURE)));
        expect(validateMove(r.state, seat, { t: "endTurn" })).toBe("decision-pending");
        const r2 = applyMove(r.state, seat, { t: "decide", id: animalDecision(r.state).id, choice: { kind: "playAnimal", play: null } });
        expect(validateMove(settleManual(r2.state), seat, { t: "endTurn" })).toBeNull();
    });
});

describe("造爬行馆、鸟禽馆时搬动物（规则书第 12 页 + 官方勘误）", () => {
    // 地图 A 上手挑的位置。两个爬行馆分别在两个测试里造，可以重叠；先放好的饲养区要避开它们。
    //  - 挨水的爬行馆：2,1 3,1 4,0 4,1 2,2（4,1 挨着水 5,1）
    //  - 不挨水的爬行馆：1,2 1,3 2,2 3,1 3,2（整张地图 A 只有 4 个这样的位置）
    //  - 不挨水的 4 格：0,0 0,1 1,1 0,2；挨水的 4 格：2,3 3,3 4,3 4,2（2,3 挨着水 2,4）；挨水的 5 格：5,2 5,3 6,2 7,1 7,2
    const WET_HOUSE = ["2,1", "4,0", "3,1", "2,2", "4,1"];
    const DRY_HOUSE = ["1,2", "1,3", "2,2", "3,1", "3,2"];
    function withCaimanAndCrocodile() {
        const s = animalsAt(3);
        const seat = s.turn!;
        const p = me(s);
        putCard(s, seat, "build", 4, true); // 建造 II，强度 5
        const dry4 = ["0,0", "0,1", "1,1", "0,2"];
        const wet4 = ["2,3", "3,3", "4,3", "4,2"];
        const wet5 = ["5,2", "5,3", "6,2", "7,1", "7,2"];
        p.buildings.push(
            { type: "enclosure4", hexes: dry4, occupied: true },
            { type: "enclosure4", hexes: wet4, occupied: true },
            { type: "enclosure5", hexes: wet5, occupied: true },
        );
        // 凯门鳄（4 格、要水）、两只不是爬行动物的大动物，三个饲养区都翻到有动物
        for (const c of ["480", "426", "432"]) {
            s.board.deck.splice(s.board.deck.indexOf(c), 1);
            p.animals.push({ card: c, housing: "standard", tokens: 0 });
        }
        expect(adjacentTerrain(p, dry4).water).toBe(0);
        expect(adjacentTerrain(p, wet4).water).toBeGreaterThan(0);
        expect(adjacentTerrain(p, wet5).water).toBeGreaterThan(0);
        expect(adjacentTerrain(p, WET_HOUSE).water).toBeGreaterThan(0);
        expect(adjacentTerrain(p, DRY_HOUSE).water).toBe(0);
        expect(checkInvariants(s)).toEqual([]);
        return { s, seat, p, wet4, wet5, dry4, wetHouse: WET_HOUSE, dryHouse: DRY_HOUSE };
    }

    /** 造爬行馆（建造 II），返回造完的局面和"搬动物"的决定（M4-3-1 起搬动物是造完以后排的决定） */
    function buildHouse(s: GameState, seat: number, hexes: HexId[]) {
        const r = applyMove(s, seat, { t: "build", x: 0, builds: [{ building: "reptileHouse", hexes }] });
        return { st: r.state, d: r.state.pending.find((x) => x.kind === "moveIn") };
    }

    it("搬进去：翻回满足全部要求的最小那个（挨着水的 4 格），不是一样大但不挨水的、也不是更大的", () => {
        const { s, seat, wet4, wet5, dry4, wetHouse } = withCaimanAndCrocodile();
        const { st, d } = buildHouse(s, seat, wetHouse);
        expect(d).toMatchObject({ seat, building: "reptileHouse", hexes: wetHouse });
        const r = applyMove(st, seat, { t: "decide", id: d!.id, choice: { kind: "moveIn", cards: ["480"] } });
        const q = r.state.players[seat];
        expect(q.animals.find((a) => a.card === "480")).toEqual({ card: "480", housing: "reptileHouse", tokens: 2 });
        const occ = (hexes: HexId[]) => q.buildings.find((b) => b.hexes[0] === hexes[0])!.occupied;
        expect(occ(wet4)).toBe(false);
        expect(occ(wet5)).toBe(true);
        expect(occ(dry4)).toBe(true);
        expect(r.events).toContainEqual(expect.objectContaining({ type: "animalMoved", card: "480", housing: "reptileHouse" }));
        expect(checkInvariants(r.state)).toEqual([]);
    });

    it("不搬也行；能搬的只有凯门鳄（不是爬行动物的不行）；合法走法是搬和不搬两种", () => {
        const { s, seat, wetHouse } = withCaimanAndCrocodile();
        const { st, d } = buildHouse(s, seat, wetHouse);
        const move = (cards: string[]) => ({ t: "decide" as const, id: d!.id, choice: { kind: "moveIn" as const, cards } });
        expect(err(st, move(["432"]))).toBe("cannot-move-animal");
        expect(err(st, move(["480", "480"]))).toBe("duplicate-card");
        expect(err(st, move([]))).toBeNull();
        expect(getLegalMoves(st, seat).filter((m) => m.t === "decide" && m.id === d!.id)).toEqual([move([]), move(["480"])]);
    });

    it("爬行馆不挨水、造的不是特殊饲养区、没有能搬的：不问", () => {
        const { s, seat, dryHouse } = withCaimanAndCrocodile();
        expect(buildHouse(s, seat, dryHouse).d).toBeUndefined(); // 凯门鳄要水
        const one = placementsFor(s, seat, "enclosure1", () => true);
        const r = applyMove(s, seat, { t: "build", x: 0, builds: [{ building: "enclosure1", hexes: one }] });
        expect(r.state.pending.some((x) => x.kind === "moveIn")).toBe(false);
    });
});

/** 找一个合法的放法，但不放 */
function placementsFor(s: GameState, seat: number, type: BuildingType, pred: (h: HexId[]) => boolean): HexId[] {
    const p = s.players[seat];
    for (const at of buildableHexes(p)) {
        for (const hexes of placements(BUILDINGS[type].shape, BUILDINGS[type].allowMirror, at)) {
            if (validatePlacement(p, type, hexes, true) === null && pred(hexes)) return hexes;
        }
    }
    throw new Error(`放不下 ${type}`);
}

describe("随机走（加上动物行动）", () => {
    it.each([2, 3, 4] as PlayerCount[])("%i 人局：随机电脑走 800 步，每步都过不变量，有人打出过动物", (n) => {
        let played = 0;
        for (const seed of walkSeeds([1, 2, 3])) {
            const random = seeded(seed * 7919 + n);
            let s = createGame({ playerCount: n }, `animals-walk-${n}-${seed}`);
            for (let step = 0; step < 800; step++) {
                if (s.phase === "ended") break; // 打完了（M1-8 起随机对局会打到终局）
                const seat = seatsToAct(s)[0];
                const moves = getLegalMoves(s, seat);
                expect(moves.length).toBeGreaterThan(0);
                const r = applyMove(s, seat, pickRandomMove(moves, random));
                played += r.events.filter((e) => e.type === "animalPlayed").length;
                s = r.state;
                const problems = checkInvariants(s);
                if (problems.length > 0) throw new Error(`第 ${step} 步：${problems.join("；")}`);
            }
        }
        expect(played).toBeGreaterThan(5);
    });
});

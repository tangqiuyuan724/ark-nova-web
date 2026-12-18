// M1-6：赞助商行动 I / II、推休息标记拿钱、打出条件、独特建筑、手动结算的工具箱。
import { describe, expect, it } from "vitest";
import {
    applyMove,
    BUILDINGS,
    BREAK_TRACK_LENGTH,
    checkInvariants,
    createGame,
    eventsForViewer,
    getLegalMoves,
    HIDDEN,
    iconCount,
    isBorder,
    matchesShape,
    neighbors,
    pickRandomMove,
    seatsToAct,
    sponsorPlayOptions,
    UNIQUE_BUILDING_OF,
    validateMove,
    type GameState,
    type HexId,
    type ManualOp,
    type Move,
    type PlayerCount,
    type SponsorPlay,
} from "../src/ark/index.js";
import { give, putCard, seeded, started, toDisplay, walkSeeds } from "./helpers.js";

/** 赞助商卡放在强度 strength 的位置，钱多给一点 */
function sponsorsAt(strength: number, upgraded = false, n: PlayerCount = 2): GameState {
    const s = started(n, "sponsors");
    putCard(s, s.turn!, "sponsors", strength - 1, upgraded);
    s.players[s.turn!].money = 100;
    return s;
}

const me = (s: GameState) => s.players[s.turn!];
const err = (s: GameState, m: Move) => validateMove(s, s.turn!, m);
const go = (s: GameState, m: Move) => applyMove(s, s.turn!, m);
const sp = (card: string, from: SponsorPlay["from"] = "hand", building?: HexId[]): Move => ({ t: "sponsors", x: 0, play: { card, from, ...(building ? { building } : {}) } });
const manual = (op: ManualOp): Move => ({ t: "manual", op });
const decisions = (s: GameState, kind: string) => s.pending.filter((d) => d.kind === kind);

describe("赞助商 I（规则书第 17 页）", () => {
    it("从手牌打 1 张，等级 ≤ 强度：大型动物专家（4 级）", () => {
        const s3 = sponsorsAt(3);
        give(s3, s3.turn!, "230");
        expect(err(s3, sp("230"))).toBe("level-too-high");
        const s = sponsorsAt(4);
        const seat = s.turn!;
        give(s, seat, "230");
        const r = go(s, sp("230"));
        expect(r.state.players[seat].sponsors).toEqual(["230"]);
        expect(r.state.players[seat].hand).not.toContain("230");
        expect(r.state.players[seat].actionSlots[0].type).toBe("sponsors");
        expect(r.state.pending).toEqual([]); // 只有持续效果，打出时不用手动结算
        expect(checkInvariants(r.state)).toEqual([]);
    });

    it("推休息标记：强度 3 推 3 格拿 3 元；走过头也照拿", () => {
        const s = sponsorsAt(3);
        const seat = s.turn!;
        const r = go(s, { t: "sponsors", x: 0, breakMoney: true });
        expect(r.state.board.breakRemaining).toBe(BREAK_TRACK_LENGTH[2] - 3);
        expect(r.state.players[seat].money).toBe(103);
        const t = sponsorsAt(3);
        t.board.breakRemaining = 1;
        const r2 = go(t, { t: "sponsors", x: 0, breakMoney: true });
        expect(r2.state.players[seat].money).toBe(103);
        expect(r2.state.board.breakCalledBy).toBe(seat);
        expect(r2.state.players[seat].xTokens).toBe(1); // 叫休息拿 1 个 X 标记
    });

    it("打牌和推休息标记只能二选一；I 面不能从展示区打", () => {
        const s = sponsorsAt(5);
        give(s, s.turn!, "230");
        expect(err(s, { t: "sponsors", x: 0, play: { card: "230", from: "hand" }, breakMoney: true })).toBe("wrong-choice");
        expect(err(s, { t: "sponsors", x: 0 })).toBe("wrong-choice");
        toDisplay(s, 0, "217");
        expect(err(s, sp("217", 0))).toBe("not-upgraded");
    });
});

describe("赞助商 II（规则书第 17 页）", () => {
    it("推休息标记拿两倍的钱", () => {
        const s = sponsorsAt(4, true);
        const r = go(s, { t: "sponsors", x: 0, breakMoney: true });
        expect(r.state.players[s.turn!].money).toBe(100 + 8);
    });

    it("等级加起来 ≤ 强度 + 1：强度 5 打 3 级 + 3 级；第二张排成决定，可以不打", () => {
        const s = sponsorsAt(5, true);
        const seat = s.turn!;
        give(s, seat, "223"); // 科学研究所，3 级
        give(s, seat, "261"); // 学校导览，3 级
        give(s, seat, "230"); // 4 级
        let r = go(s, sp("223"));
        const d = decisions(r.state, "playSponsor")[0];
        expect(d).toMatchObject({ budget: 3 });
        expect(validateMove(r.state, seat, { t: "decide", id: d.id, choice: { kind: "playSponsor", play: { card: "230", from: "hand" } } })).toBe("level-too-high");
        r = applyMove(r.state, seat, { t: "decide", id: d.id, choice: { kind: "playSponsor", play: { card: "261", from: "hand" } } });
        expect(r.state.players[seat].sponsors).toEqual(["223", "261"]);
        expect(decisions(r.state, "playSponsor")).toEqual([]); // 预算用完了

        const t = sponsorsAt(5, true);
        give(t, seat, "223");
        const r2 = go(t, sp("223"));
        const d2 = decisions(r2.state, "playSponsor")[0];
        const r3 = applyMove(r2.state, seat, { t: "decide", id: d2.id, choice: { kind: "playSponsor", play: null } });
        expect(validateMove(r3.state, seat, { t: "endTurn" })).toBeNull();
        // 不点"不打了"，直接结束回合也行：那个决定跟着清掉（12-18 02:02）
        expect(validateMove(r2.state, seat, { t: "endTurn" })).toBeNull();
        const r4 = applyMove(r2.state, seat, { t: "endTurn" });
        expect(decisions(r4.state, "playSponsor")).toEqual([]);
        expect(checkInvariants(r4.state)).toEqual([]);
    });

    it("6 级的牌：II 面强度 5 就能打（5 + 1）", () => {
        const s = sponsorsAt(5, true);
        give(s, s.turn!, "226");
        expect(err(s, sp("226"))).toBeNull();
        const t = sponsorsAt(5);
        give(t, t.turn!, "226");
        expect(err(t, sp("226"))).toBe("level-too-high");
    });

    it("从声望范围内的展示区打，多付格子号的钱", () => {
        const s = sponsorsAt(5, true);
        me(s).reputation = 4; // 第 1~3 格
        toDisplay(s, 2, "217");
        toDisplay(s, 3, "230");
        expect(err(s, sp("230", 3))).toBe("out-of-range");
        const r = go(s, sp("217", 2));
        expect(r.state.players[s.turn!].money).toBe(100 - 3);
        expect(r.state.board.display[2]).toBeNull();
    });
});

describe("打出条件（牌左边）", () => {
    it("要求赞助商 II：I 面打不了", () => {
        const s = sponsorsAt(5);
        give(s, s.turn!, "201");
        expect(err(s, sp("201"))).toBe("condition-not-met");
        me(s).actionSlots.find((c) => c.type === "sponsors")!.upgraded = true;
        expect(err(s, sp("201"))).toBeNull();
    });

    it("吸引力最多 25（卡面写着 max. 25）", () => {
        const s = sponsorsAt(5);
        const seat = s.turn!;
        give(s, seat, "222"); // 专利公开：吸引力最多 25
        me(s).appeal = 26;
        expect(err(s, sp("222"))).toBe("condition-not-met");
        me(s).appeal = 25;
        expect(err(s, sp("222"))).toBeNull();
    });

    it("要科研图标：赞助商牌上的科研图标也算", () => {
        const s = sponsorsAt(5);
        const seat = s.turn!;
        give(s, seat, "202"); // 发言人：要 1 个科研
        expect(err(s, sp("202"))).toBe("condition-not-met");
        me(s).sponsors.push("225"); // 隔离实验室，带 1 个科研图标
        s.board.deck.splice(s.board.deck.indexOf("225"), 1);
        expect(iconCount(me(s), "science")).toBe(1);
        expect(err(s, sp("202"))).toBeNull();
    });

    it("要 2 个伙伴动物园；要 1 个灵长类图标", () => {
        const s = sponsorsAt(4);
        const seat = s.turn!;
        give(s, seat, "215");
        me(s).partnerZoos = ["asia"];
        expect(err(s, sp("215"))).toBe("condition-not-met");
        me(s).partnerZoos = ["asia", "africa"];
        expect(err(s, sp("215"))).toBeNull();
        const t = sponsorsAt(3);
        give(t, t.turn!, "231");
        expect(err(t, sp("231"))).toBe("condition-not-met");
    });

    it("水文学家只算 1 个水图标（卡面只印了一个）；独特建筑等级旁边的水要求也算图标", () => {
        const s = sponsorsAt(5);
        me(s).sponsors.push("241", "245");
        expect(iconCount(me(s), "water")).toBe(1 + 2);
    });
});

describe("独特建筑（赞助商 243~257）", () => {
    it("15 个（海洋世界再加 4 个，M7-3），形状连成一片，格数对", () => {
        expect(Object.keys(UNIQUE_BUILDING_OF)).toHaveLength(19);
        for (const t of Object.values(UNIQUE_BUILDING_OF)) {
            const info = BUILDINGS[t];
            expect(info.shape).toHaveLength(info.size);
            const ids = info.shape.map((p) => `${p.q},${p.r}`);
            const seen = new Set([ids[0]]);
            for (let k = 0; k < ids.length; k++) for (const id of [...seen]) for (const n of neighbors(id)) if (ids.includes(n)) seen.add(n);
            expect(seen.size, t).toBe(ids.length);
        }
    });

    it("只能转、不能翻：企鹅馆翻过来的形状不认", () => {
        const shape = BUILDINGS.unique244.shape;
        const flipped = shape.map((p) => `${-p.q},${p.q + p.r}`); // 左右翻过来
        expect(matchesShape(flipped, shape, true)).toBe(true); // 允许翻的话是同一个
        expect(matchesShape(flipped, shape, false)).toBe(false); // 不能翻：不认
        expect(BUILDINGS.unique244.allowMirror).toBe(false);
    });

    it("狐獴窝：要声望 3、要挨着 1 格岩石；放上地图不要钱；建造行动造不了", () => {
        const s = sponsorsAt(5);
        const seat = s.turn!;
        give(s, seat, "243");
        me(s).reputation = 3;
        const options = sponsorPlayOptions(s, seat, 5).filter((p) => p.card === "243");
        expect(options.length).toBeGreaterThan(0);
        const r = go(s, sp("243", "hand", options[0].building));
        const p = r.state.players[seat];
        expect(p.buildings.at(-1)).toMatchObject({ type: "unique243", hexes: options[0].building });
        expect(p.money).toBeGreaterThanOrEqual(100); // 不要钱（盖到放置奖励还会多）
        expect(checkInvariants(r.state)).toEqual([]);

        me(s).reputation = 2;
        expect(err(s, sp("243", "hand", options[0].building))).toBe("condition-not-met");
        me(s).reputation = 3;
        expect(err(s, sp("243"))).toBe("wrong-building"); // 没写放哪
        putCard(s, seat, "build", 4, true);
        expect(err(s, { t: "build", x: 0, builds: [{ building: "unique243", hexes: options[0].building! }] })).toBe("wrong-building");
    });

    it("园区边门：2 格都要在地图边上，不用挨着别的建筑", () => {
        const s = sponsorsAt(3);
        const seat = s.turn!;
        give(s, seat, "257");
        const options = sponsorPlayOptions(s, seat, 3).filter((p) => p.card === "257");
        expect(options.length).toBeGreaterThan(0);
        for (const o of options) expect(o.building!.every((h) => isBorder(me(s), h))).toBe(true);
        // 有离开局建筑很远的放法（右边那一列）
        expect(options.some((o) => o.building!.some((h) => h.startsWith("8,")))).toBe(true);
    });

    it("同一个独特建筑一个动物园只能有一个（每张牌也只有一张）", () => {
        const s = sponsorsAt(3);
        const seat = s.turn!;
        give(s, seat, "255");
        const opts = sponsorPlayOptions(s, seat, 3).filter((p) => p.card === "255");
        me(s).buildings.push({ type: "unique255", hexes: opts[1].building! });
        expect(err(s, sp("255", "hand", opts[0].building))).toBe("unique-building");
    });
});

describe("手动结算", () => {
    it("基础版赞助商的'打出时'都自动了（M5-4）：打出公开专利不排手动结算，能直接结束回合", () => {
        const s = sponsorsAt(5);
        const seat = s.turn!;
        me(s).appeal = 0; // 公开专利的条件：吸引力不能太高
        give(s, seat, "222");
        const r = go(s, sp("222"));
        expect(decisions(r.state, "manual")).toEqual([]);
        expect(validateMove(r.state, seat, { t: "endTurn" })).toBeNull();
    });

    it("基础版动物的能力都自动了（M4-5）：打出鸭嘴兽不排手动结算", () => {
        const s = started(2, "manual");
        const seat = s.turn!;
        putCard(s, seat, "animals", 2);
        me(s).money = 100;
        give(s, seat, "449"); // 鸭嘴兽，毒液
        const r = go(s, { t: "animals", x: 0, play: { card: "449", from: "hand", at: "0,4" } });
        expect(decisions(r.state, "manual")).toEqual([]);
        expect(r.events).toContainEqual(expect.objectContaining({ type: "ability", card: "449", keyword: "VENOM" }));
    });

    it("工具箱：加减数值（不能减成负数、声望不出轨道、X 标记不超 5）", () => {
        const s = sponsorsAt(3);
        const seat = s.turn!;
        expect(go(s, manual({ op: "money", delta: 5 })).state.players[seat].money).toBe(105);
        expect(err(s, manual({ op: "money", delta: -101 }))).toBe("wrong-amount");
        expect(err(s, manual({ op: "appeal", delta: -1 }))).toBe(me(s).appeal === 0 ? "wrong-amount" : null);
        expect(go(s, manual({ op: "conservation", delta: 2 })).state.players[seat].conservation).toBe(2);
        expect(err(s, manual({ op: "reputation", delta: 9 }))).toBe("wrong-amount"); // 卡牌没升级，最多到 9
        expect(go(s, manual({ op: "reputation", delta: 8 })).state.players[seat].reputation).toBe(9);
        expect(err(s, manual({ op: "xTokens", delta: 6 }))).toBe("wrong-amount");
        expect(err(s, manual({ op: "money", delta: 0 }))).toBe("wrong-amount");
    });

    it("工具箱：抽牌（别人只看到张数）、从展示区拿、弃牌（别人看不到弃了哪张）", () => {
        const s = sponsorsAt(3);
        const seat = s.turn!;
        const other = (seat + 1) % 2;
        const top = s.board.deck.slice(0, 2);
        let r = go(s, manual({ op: "draw", count: 2 }));
        expect(r.state.players[seat].hand.slice(-2)).toEqual(top);
        expect(eventsForViewer(r.events, other).find((e) => e.type === "drewCards")).toMatchObject({ cards: [HIDDEN, HIDDEN] });
        const card = r.state.board.display[3]!;
        r = applyMove(r.state, seat, manual({ op: "takeDisplay", slot: 3 }));
        expect(r.state.players[seat].hand).toContain(card);
        expect(r.state.board.display[3]).toBeNull();
        r = applyMove(r.state, seat, manual({ op: "discard", card: top[0] }));
        expect(r.state.board.discard.at(-1)).toBe(top[0]);
        expect(eventsForViewer(r.events, other)[0]).toMatchObject({ type: "manual", op: { op: "discard", card: "?" } });
        expect(checkInvariants(r.state)).toEqual([]);
    });

    it("工具箱：推 / 退休息标记；放建筑（照常的规则、不要钱）；升级行动卡；唤醒工人", () => {
        const s = sponsorsAt(3);
        const seat = s.turn!;
        let r = go(s, manual({ op: "break", delta: 3 }));
        expect(r.state.board.breakRemaining).toBe(BREAK_TRACK_LENGTH[2] - 3);
        r = applyMove(r.state, seat, manual({ op: "break", delta: -2 }));
        expect(r.state.board.breakRemaining).toBe(BREAK_TRACK_LENGTH[2] - 1);
        expect(validateMove(r.state, seat, manual({ op: "break", delta: -2 }))).toBe("wrong-amount"); // 不能退过起点

        expect(err(s, manual({ op: "build", building: "enclosure1", hexes: ["8,0"] }))).toBe("not-adjacent");
        const b = go(s, manual({ op: "build", building: "enclosure1", hexes: ["1,3"] }));
        expect(b.state.players[seat].buildings.at(-1)).toMatchObject({ type: "enclosure1", hexes: ["1,3"] });
        expect(b.state.players[seat].money).toBeGreaterThanOrEqual(100);

        const u = go(s, manual({ op: "upgrade", card: "animals" }));
        expect(u.state.players[seat].actionSlots.find((c) => c.type === "animals")!.upgraded).toBe(true);
        expect(validateMove(u.state, seat, manual({ op: "upgrade", card: "animals" }))).toBe("already-upgraded");

        const w = go(s, manual({ op: "activateWorker" }));
        expect(w.state.players[seat].workers.active).toBe(2);
    });

    it("只能在自己回合用", () => {
        const s = sponsorsAt(3);
        const other = (s.turn! + 1) % 2;
        expect(validateMove(s, other, manual({ op: "money", delta: 1 }))).toBe("not-your-turn");
    });
});

describe("随机走（加上赞助商行动）", () => {
    it.each([2, 3, 4] as PlayerCount[])("%i 人局：随机电脑走 600 步，每步都过不变量，打出过赞助商", (n) => {
        let played = 0;
        for (const seed of walkSeeds([1, 2])) {
            const random = seeded(seed * 53 + n);
            let s = createGame({ playerCount: n }, `sponsor-walk-${n}-${seed}`);
            for (let step = 0; step < 600; step++) {
                if (s.phase === "ended") break; // 打完了（M1-8 起随机对局会打到终局）
                const seat = seatsToAct(s)[0];
                const moves = getLegalMoves(s, seat);
                expect(moves.length).toBeGreaterThan(0);
                const r = applyMove(s, seat, pickRandomMove(moves, random));
                played += r.events.filter((e) => e.type === "sponsorPlayed").length;
                s = r.state;
                const problems = checkInvariants(s);
                if (problems.length > 0) throw new Error(`第 ${step} 步：${problems.join("；")}`);
            }
        }
        expect(played).toBeGreaterThan(0);
    });
});


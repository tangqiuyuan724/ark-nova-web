// M4-5：催眠在桌面上照常做行动（强度、哪一面按对象的卡；指令带 hypnosis）；被偷的人在桌面上回答；
// 收入、能力的先后（12-17 22:46）点出来的指令带 order
import { animalEffectItems, ANIMALS, getLegalMoves, validateMove, type AssociationTask, type GameState, type Move, type Seat } from "@ark/engine";
import { beforeEach, describe, expect, it } from "vitest";

import { putCard, started } from "../../../packages/engine/test/helpers";
import { animalMove as engineAnimalMove, playAnimal } from "../../../packages/engine/test/abilities/play";
import { leaveGame, newGame, setStorage, useLocalGame } from "../src/local/localGame";
import {
    animalMove,
    animalOptions,
    animalsAllowed,
    cardsInfo,
    cardsMove,
    clearAct,
    modeForDecision,
    chooseEffect,
    effectItemsOf,
    placeAnimal,
    setPick,
    startAction,
    unstageAnimal,
    useAct,
    type ActMode,
} from "../src/local/table/actMode";
import { setTokenFirst, taskMove, type AssocAct } from "../src/local/table/assocMode";
import { buildMove, startBuild, usePlace } from "../src/local/table/placeMode";

const other = (s: GameState): Seat => ((s.turn! + 1) % s.players.length) as Seat;
const mode = () => useAct.getState().mode!;

beforeEach(() => clearAct());

/** 极北蝰（催眠 3）打出去以后：对象的卡牌卡在 3 号位、II 面 */
function hypnotized(): { s: GameState; me: Seat; v: Seat } {
    const s0 = started(2, "fe-hypnosis");
    const me = s0.turn!;
    const v = other(s0);
    s0.players[me].partnerZoos.push("europe");
    s0.players[v].appeal = 9;
    putCard(s0, v, "cards", 2, true);
    putCard(s0, v, "animals", 1, true);
    const s = playAnimal(s0, "485").state;
    expect(s.pending.some((d) => d.kind === "hypnosis" && d.seat === me)).toBe(true);
    return { s, me, v };
}

describe("催眠：桌面上照常做行动", () => {
    it("卡牌：强度、哪一面按对象的卡算，发出去的指令带 hypnosis，引擎认", () => {
        const { s, me } = hypnotized();
        startAction(me, "cards", true);
        const m = mode() as Extract<ActMode, { kind: "cards" }>;
        expect(m.hypnosis).toBe(true);
        const info = cardsInfo(s, m);
        expect(info).toMatchObject({ upgraded: true, strength: 3 });
        const move = cardsMove({ ...m, deck: info.draw }, { batch: true });
        expect(move).toMatchObject({ t: "cards", hypnosis: true });
        expect(validateMove(s, me, move)).toBeNull();
        // 不带 hypnosis 就是自己的卡：这回合已经做过行动了，不行
        expect(validateMove(s, me, { ...move, hypnosis: undefined } as Move)).not.toBeNull();
    });

    it("动物：能打几只按对象 2 号位的 II 面算；能打的每一条都带 hypnosis", () => {
        const { s, me } = hypnotized();
        startAction(me, "animals", true);
        const m = mode() as Extract<ActMode, { kind: "animals" }>;
        expect(animalsAllowed(s, m)).toBe(1); // 动物 II 强度 2：1 只
        for (const o of animalOptions(s, m)) expect(animalMove(m, o)).toMatchObject({ t: "animals", hypnosis: true });
    });

    it("建造：放建筑的整条指令带 hypnosis", () => {
        const { me } = hypnotized();
        startBuild(me, true);
        const p = usePlace.getState().mode!;
        expect(p.kind === "build" && buildMove(p)).toMatchObject({ t: "build", hypnosis: true });
    });

    it("面板上亮的卡就是引擎能做的（1~3 号位里能做的）", () => {
        const { s, me, v } = hypnotized();
        const legal = getLegalMoves(s, me);
        const usable = new Set(legal.flatMap((mv) => ("hypnosis" in mv && mv.hypnosis ? [mv.t] : [])));
        const first3 = s.players[v].actionSlots.slice(0, 3).map((c) => c.type);
        for (const t of usable) expect(first3).toContain(t);
        expect(usable.has("cards")).toBe(true);
    });
});

describe("被偷的人在桌面上回答", () => {
    it("偷窃的决定进 decide 模式（在别人的回合里）", () => {
        const s0 = started(2, "fe-pilfer");
        const me = s0.turn!;
        const v = other(s0);
        s0.players[me].partnerZoos.push("africa");
        s0.players[v].appeal = 9;
        s0.players[v].money = 20;
        // 巴巴利猕猴（偷窃 1）
        const s = playAnimal(s0, "456").state;
        const d = s.pending.find((x) => x.kind === "pilfer")!;
        expect(d.seat).toBe(v);
        expect(modeForDecision(s, v, d.id)).toMatchObject({ kind: "decide", dkind: "pilfer", seat: v });
        expect(me).not.toBe(v);
    });
});

describe("先后自己挑（12-17 22:46）", () => {
    it("动物（12-17 23:40 / 12-18 00:53）：点了住处先摆着不发；点一样效果马上打出去、先结算那一样（指令带 first）", () => {
        const s0 = started(2, "fe-order");
        s0.players[other(s0)].appeal = 9;
        const me = s0.turn!;
        engineAnimalMove(s0, "449"); // 鸭嘴兽（+4 吸引力、毒液 1）摆到能打
        setStorage(null);
        leaveGame();
        newGame({ playerCount: 2, names: ["甲", "乙"], seed: "x" });
        useLocalGame.setState({ state: s0, steps: [] });

        startAction(me, "animals");
        setPick({ card: "449", from: "hand" });
        const m0 = mode() as Extract<ActMode, { kind: "animals" }>;
        const play = animalOptions(s0, m0).find((o) => o.card === "449")!;
        expect(effectItemsOf(s0, me, "449")).toEqual(["appeal", "ability:0"]);
        // 点住处：摆着，不发
        expect(placeAnimal(m0, play)).toBe(true);
        expect((mode() as Extract<ActMode, { kind: "animals" }>).staged).toEqual(play);
        expect(useLocalGame.getState().steps).toHaveLength(0);
        // 换个地方：拿掉摆着的
        unstageAnimal();
        expect((mode() as Extract<ActMode, { kind: "animals" }>).staged).toBeNull();
        placeAnimal(mode() as Extract<ActMode, { kind: "animals" }>, play);
        // 点毒液：马上打出去，先毒液（只剩吸引力一样，引擎自动结算）
        expect(chooseEffect("ability:0")).toBe(true);
        const steps = useLocalGame.getState().steps;
        expect(steps).toHaveLength(1);
        expect(steps[0].move).toMatchObject({ t: "animals", play: { card: "449", first: "ability:0" } });
        expect(useAct.getState().mode).toBeNull();
    });

    it("动物：只有一样效果的点了住处直接打出去", () => {
        const one = ANIMALS.filter((a) => animalEffectItems(a).length === 1 && !a.requirements?.length).map((a) => a.id);
        for (const id of one.slice(0, 6)) {
            const s0 = started(2, `fe-one-${id}`);
            const me = s0.turn!;
            try {
                engineAnimalMove(s0, id);
            } catch {
                continue; // 测试搭不出场面的跳过
            }
            setStorage(null);
            leaveGame();
            newGame({ playerCount: 2, names: ["甲", "乙"], seed: "x" });
            useLocalGame.setState({ state: s0, steps: [] });
            startAction(me, "animals");
            setPick({ card: id, from: "hand" });
            const m0 = mode() as Extract<ActMode, { kind: "animals" }>;
            const play = animalOptions(s0, m0).find((o) => o.card === id);
            if (!play) continue;
            expect(placeAnimal(m0, play)).toBe(true);
            expect(useLocalGame.getState().steps).toHaveLength(1);
            expect(useAct.getState().mode).toBeNull();
            return;
        }
        throw new Error("没找到能测的只有一样效果的动物");
    });

    it("保护项目：标记奖励先拿，指令带 order: [token]", () => {
        const s = started(2, "fe-order-assoc");
        startAction(s.turn!, "association");
        setTokenFirst(true);
        const m = mode() as AssocAct;
        const t: AssociationTask = { task: "project", support: { card: "p", from: "hand", slot: 0, token: 0 } };
        expect(taskMove(m, t)).toMatchObject({ t: "association", tasks: [{ support: { order: ["token"] } }] });
        setTokenFirst(false);
        expect(taskMove(mode() as AssocAct, t)).not.toHaveProperty("tasks.0.support.order");
    });
});

describe("赞助商的触发放进先后（M5-2）", () => {
    it("打赞助商：牌上的数值和自己赞助商牌的触发好几样时先摆着，点到只剩一样才打出去，指令带 order", async () => {
        const { stageOrSend, chooseStaged, useEffectStage, clearStage } = await import("../src/local/table/effectStage");
        const { sponsorPlayItems, sponsorById } = await import("@ark/engine");
        const s0 = started(2, "fe-m52");
        const me = s0.turn!;
        putCard(s0, me, "sponsors", 4);
        s0.players[me].money = 50;
        // 有发言人（研究 → +1 声望）、科学博物馆（研究 → +1 保护点），再打科学研究所（2 个研究图标）
        for (const id of ["202", "204"]) {
            s0.board.deck.splice(s0.board.deck.indexOf(id), 1);
            s0.players[me].sponsors.push(id);
        }
        const hand = s0.players[me].hand;
        s0.board.deck.splice(s0.board.deck.indexOf("223"), 1);
        hand.push("223");
        const items = sponsorPlayItems(s0, me, sponsorById("223")!);
        expect(items).toEqual(["sponsor:202", "sponsor:204"]);
        clearStage();
        let sent: string | undefined | null = null;
        stageOrSend(me, "223", items, (first) => {
            sent = first;
            return true;
        });
        expect(useEffectStage.getState().stage?.items).toEqual(items);
        expect(sent).toBeNull();
        // 点一样马上发出去、先结算这一样（12-18 13:10）
        expect(chooseStaged("sponsor:204")).toBe(true);
        expect(sent).toBe("sponsor:204");
        expect(useEffectStage.getState().stage).toBeNull();
    });
});

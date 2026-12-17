// M4-5：催眠在桌面上照常做行动（强度、哪一面按对象的卡；指令带 hypnosis）；被偷的人在桌面上回答；
// 收入、能力的先后（12-17 22:46）点出来的指令带 order
import { getLegalMoves, validateMove, type AssociationTask, type GameState, type Move, type Seat } from "@ark/engine";
import { beforeEach, describe, expect, it } from "vitest";

import { putCard, started } from "../../../packages/engine/test/helpers";
import { playAnimal } from "../../../packages/engine/test/abilities/play";
import {
    animalMove,
    animalOptions,
    animalsAllowed,
    cardsInfo,
    cardsMove,
    clearAct,
    modeForDecision,
    setPick,
    startAction,
    toggleOrder,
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
    it("动物：点过的排在前面，指令带 order；换一张从头点", () => {
        const s = started(2, "fe-order");
        const me = s.turn!;
        startAction(me, "animals");
        setPick({ card: "449", from: "hand" });
        toggleOrder("ability:0");
        let m = mode() as Extract<ActMode, { kind: "animals" }>;
        expect(m.order).toEqual(["ability:0"]);
        const play = { card: "449", from: "hand" as const, at: "0,0" };
        expect(animalMove(m, play)).toMatchObject({ play: { order: ["ability:0"] } });
        // 再点一次拿掉
        toggleOrder("ability:0");
        m = mode() as Extract<ActMode, { kind: "animals" }>;
        expect(animalMove(m, play)).not.toHaveProperty("play.order");
        toggleOrder("appeal");
        setPick({ card: "450", from: "hand" });
        expect((mode() as Extract<ActMode, { kind: "animals" }>).order).toEqual([]);
        expect(s.turn).toBe(me);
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

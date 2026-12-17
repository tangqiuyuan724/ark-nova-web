// M2-2：在地图上放建筑——形状的方向、虚影的位置、能放的地方（和引擎的判断一致）、鼠标位置换成格子。
import { BUILDABLE_TYPES, BUILDINGS, candidatePlacements, createGame, isKeepDecision, applyMove, validateMove, zooMap, type GameState } from "@ark/engine";
import { beforeEach, describe, expect, it } from "vitest";

import { leaveGame, newGame, setStorage, useLocalGame } from "../src/local/localGame";

import { hexCenter } from "../src/local/table/geometry";
import { checkAt, clearPlace, confirmBuild, hexAtPixel, hexesAt, legalSpots, nextPlannedRot, pickType, placeableType, plan, rotate, rotatePlanned, shapesOf, startBuild, startFree, usePlace, workingRots } from "../src/local/table/placeMode";

function started(): GameState {
    let s = createGame({ playerCount: 2 }, "place");
    while (s.phase === "setup") {
        const d = s.pending.filter(isKeepDecision)[0];
        s = applyMove(s, d.seat, { t: "keepCards", keep: d.options.slice(0, 4) }).state;
    }
    return s;
}

beforeEach(clearPlace);

describe("形状和虚影", () => {
    it.each([...BUILDABLE_TYPES])("%s：每个方向的格子数对、锚点那一格在形状里；转一圈回到原样", (type) => {
        const shapes = shapesOf(type);
        expect(shapes.length).toBeGreaterThan(0);
        for (const s of shapes) {
            expect(s).toHaveLength(BUILDINGS[type].size);
            expect(s.some(([q, r]) => q === 0 && r === 0)).toBe(true); // 锚点（跟着鼠标的那一格）
        }
        const hexes = hexesAt(type, 0, "3,2");
        expect(hexes).toContain("3,2");
    });

    it("R 键转一下：换到下一个方向，转满一圈回来", () => {
        const s = started();
        startBuild(s.turn!);
        usePlace.setState({ mode: { ...usePlace.getState().mode!, type: "enclosure2" } as never });
        const n = shapesOf("enclosure2").length;
        expect(n).toBe(3);
        for (let i = 1; i <= n; i++) {
            rotate(1);
            expect(usePlace.getState().mode!.rot).toBe(i % n);
        }
        rotate(-1);
        expect(usePlace.getState().mode!.rot).toBe(n - 1);
    });
});

describe("能放的地方", () => {
    it("建造 I：能放的位置正好是引擎认的那些（所有方向合起来 = 引擎的候选里 validateMove 通过的）", () => {
        const s = started();
        const seat = s.turn!;
        s.players[seat].money = 50;
        for (const type of ["kiosk", "enclosure1", "enclosure3"] as const) {
            startBuild(seat);
            const m = usePlace.getState().mode!;
            const ours = new Set<string>();
            for (let rot = 0; rot < shapesOf(type).length; rot++) {
                const spots = legalSpots(s, { ...m, type, rot } as never);
                for (const hexes of spots) ours.add([...hexes].sort().join(" "));
            }
            // X 标记 0 时建造强度 = 建造卡的位置 + 1，大一点的建筑可能不够格，引擎同样会拒
            const engine = new Set(
                candidatePlacements(s.players[seat], type)
                    .filter((hexes) => validateMove(s, seat, { t: "build", x: 0, builds: [{ building: type, hexes }] }) === null)
                    .map((hexes) => [...hexes].sort().join(" ")),
            );
            expect(ours).toEqual(engine);
        }
    });

    it("建造 II：先放的那个算进去（后放的可以贴着它、不能压着它）；I 面再点一次是换掉", () => {
        const s = started();
        const seat = s.turn!;
        s.players[seat].money = 50;
        startBuild(seat);
        const first = legalSpots(s, { ...usePlace.getState().mode!, type: "enclosure1", rot: 0 } as never)[0];
        plan({ building: "enclosure1", hexes: first }, true, first[0], 0);
        const m = usePlace.getState().mode!;
        expect(m.kind === "build" && m.planned).toHaveLength(1);
        expect(m.type).toBeNull(); // II 面放完一个回到"选建筑"
        const next = legalSpots(s, { ...m, type: "kiosk", rot: 0 } as never);
        expect(next.every((h) => !h.includes(first[0]))).toBe(true);
        plan({ building: "kiosk", hexes: next[0] }, false, next[0]?.[0] ?? "0,0", 0); // I 面：换掉
        const m2 = usePlace.getState().mode!;
        expect(m2.kind === "build" && m2.planned.map((b) => b.building)).toEqual(["kiosk"]);
    });

    it("放好还没确定的建筑能转：锚点不动，换到下一个能放的方向（M2-6）", () => {
        const s = started();
        const seat = s.turn!;
        s.players[seat].money = 50;
        s.players[seat].actionSlots.find((c) => c.type === "build")!.upgraded = true;
        startBuild(seat);
        const m0 = { ...usePlace.getState().mode!, type: "enclosure2" as const, rot: 0 };
        // 找一个至少两个方向都能放的锚点
        const n = shapesOf("enclosure2").length;
        let at: string | null = null;
        for (const spot of legalSpots(s, m0 as never)) {
            const a = spot.find((h) => hexesAt("enclosure2", 0, h).join() === spot.join())!;
            const ok = Array.from({ length: n }, (_, r) => r).filter(
                (r) => validateMove(s, seat, { t: "build", x: 0, builds: [{ building: "enclosure2", hexes: hexesAt("enclosure2", r, a) }] }) === null,
            );
            if (ok.length >= 2 && ok[0] === 0) {
                at = a;
                break;
            }
        }
        expect(at).not.toBeNull();
        plan({ building: "enclosure2", hexes: hexesAt("enclosure2", 0, at!) }, true, at!, 0);
        expect(rotatePlanned(s, 0)).toBe(true);
        const m = usePlace.getState().mode!;
        if (m.kind !== "build") throw new Error();
        expect(m.anchors[0].rot).not.toBe(0);
        expect(m.planned[0].hexes).toContain(at);
        expect(validateMove(s, seat, { t: "build", x: 0, builds: m.planned })).toBeNull();
    });

    it("免费饲养区：建筑固定是那个格数的饲养区，指令是回答那个决定", () => {
        const s = started();
        startFree(s.turn!, "d99", 2);
        const m = usePlace.getState().mode!;
        expect(m.kind).toBe("free");
        expect(m.type).toBe("enclosure2");
    });
});

describe("12-17 18:07：最左上那格是锚点，只列放得下的", () => {
    it.each([...BUILDABLE_TYPES])("%s：每个方向的锚点都是最左边一列最上面那格（转的时候这格不动）", (type) => {
        for (const shape of shapesOf(type)) {
            const minQ = Math.min(...shape.map(([q]) => q));
            expect(minQ).toBe(0);
            const topInLeft = Math.min(...shape.filter(([q]) => q === 0).map(([, r]) => r));
            expect(topInLeft).toBe(0);
        }
    });

    it("选建筑时挑一个放得下的方向；转向跳过放不下的方向", () => {
        const s = started();
        const seat = s.turn!;
        s.players[seat].money = 50;
        startBuild(seat);
        for (const type of BUILDABLE_TYPES) {
            const m = usePlace.getState().mode!;
            if (!placeableType(s, m, type)) continue;
            pickType(type, s);
            const now = usePlace.getState().mode!;
            const rots = workingRots(s, now);
            expect(rots).toContain(now.rot);
            expect(legalSpots(s, now).length).toBeGreaterThan(0);
            rotate(1, s);
            expect(rots).toContain(usePlace.getState().mode!.rot);
        }
    });

    it("placeableType 和 legalSpots 对得上：放得下 = 某个方向有能放的位置", () => {
        const s = started();
        const seat = s.turn!;
        s.players[seat].money = 50;
        startBuild(seat);
        const m = usePlace.getState().mode!;
        for (const type of BUILDABLE_TYPES) {
            const any = shapesOf(type).some((_, rot) => legalSpots(s, { ...m, type, rot } as never).length > 0);
            expect(placeableType(s, m, type)).toBe(any);
        }
    });

    it("建造 I 面放好一个以后，别的位置还是能放（点了换掉），不会因为“只能造一个”全变红", () => {
        const s = started();
        const seat = s.turn!;
        s.players[seat].money = 50;
        startBuild(seat);
        pickType("enclosure1", s);
        const m0 = usePlace.getState().mode!;
        const spots = legalSpots(s, m0);
        expect(spots.length).toBeGreaterThan(1);
        plan({ building: "enclosure1", hexes: spots[0] }, false, spots[0][0], 0);
        const m1 = usePlace.getState().mode!;
        expect(checkAt(s, m1, spots[1])).toBeNull();
        expect(legalSpots(s, m1).length).toBe(spots.length);
    });

    it("放上去的建筑能不能转（地图上画不画转向图标）和 rotatePlanned 一致", () => {
        const s = started();
        const seat = s.turn!;
        s.players[seat].money = 50;
        s.players[seat].actionSlots.find((c) => c.type === "build")!.upgraded = true;
        startBuild(seat);
        const m0 = usePlace.getState().mode!;
        for (const hexes of legalSpots(s, { ...m0, type: "enclosure1" } as never).slice(0, 3)) {
            startBuild(seat);
            plan({ building: "enclosure1", hexes }, true, hexes[0], 0);
            const m = usePlace.getState().mode!;
            if (m.kind !== "build") throw new Error();
            expect(nextPlannedRot(s, m, 0)).toBeNull(); // 1 格的只有一个方向
            expect(rotatePlanned(s, 0)).toBe(false);
        }
    });
});

describe("地图上的对勾（12-17 18:21）", () => {
    it("放好以后点对勾：发出建造指令，退出放建筑；没放东西时点了什么都不做", () => {
        setStorage(null);
        leaveGame();
        newGame({ playerCount: 2, names: ["甲", "乙"], seed: "place-ok" });
        let st = useLocalGame.getState().state!;
        while (st.phase === "setup") {
            const d = st.pending.filter(isKeepDecision)[0];
            st = applyMove(st, d.seat, { t: "keepCards", keep: d.options.slice(0, 4) }).state;
        }
        const seat = st.turn!;
        st.players[seat].money = 50;
        useLocalGame.setState({ state: st, steps: [] });
        startBuild(seat);
        const empty = usePlace.getState().mode!;
        if (empty.kind !== "build") throw new Error();
        expect(confirmBuild(empty)).toBe(false);
        pickType("enclosure1", st);
        const spot = legalSpots(st, usePlace.getState().mode!)[0];
        plan({ building: "enclosure1", hexes: spot }, false, spot[0], 0);
        const m = usePlace.getState().mode!;
        if (m.kind !== "build") throw new Error();
        expect(confirmBuild(m)).toBe(true);
        expect(usePlace.getState().mode).toBeNull();
        const after = useLocalGame.getState().state!;
        expect(after.players[seat].buildings.some((b) => b.type === "enclosure1" && b.hexes.join() === spot.join())).toBe(true);
        leaveGame();
    });
});

describe("鼠标位置换成格子", () => {
    it("地图 A 每一格的中心点回去都是这一格；离中心不远的点也是", () => {
        const s = started();
        const map = zooMap("mA");
        for (const h of map.hexes) {
            const id = `${h.q},${h.r}`;
            const c = hexCenter(map, id);
            expect(hexAtPixel(s, 0, c.x, c.y)).toBe(id);
            expect(hexAtPixel(s, 0, c.x + 60, c.y - 50)).toBe(id);
        }
    });
});

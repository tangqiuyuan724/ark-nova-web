// M2-2：在地图上放建筑——形状的方向、虚影的位置、能放的地方（和引擎的判断一致）、鼠标位置换成格子。
import { BUILDABLE_TYPES, BUILDINGS, candidatePlacements, createGame, isKeepDecision, applyMove, validateMove, zooMap, type GameState } from "@ark/engine";
import { beforeEach, describe, expect, it } from "vitest";

import { leaveGame, newGame, setStorage, useLocalGame } from "../src/local/localGame";

import { hexCenter } from "../src/local/table/geometry";
import {
    checkAt,
    clearPlace,
    commitOne,
    confirmBuild,
    hexAtPixel,
    hexesAt,
    legalSpots,
    nextPlannedRot,
    onMap,
    plannedOk,
    nextSpotRot,
    pickType,
    placeableType,
    placeOne,
    plan,
    rotate,
    rotatePlanned,
    rotateSpot,
    shapesOf,
    spotHexes,
    startBuild,
    startFree,
    startManualPlace,
    unspot,
    usePlace,
    workingRots,
    type OnePlace,
} from "../src/local/table/placeMode";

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

    it("R 键转一下：换到下一个方向，一圈 6 个方向，转满一圈回来（12-17 21:17）", () => {
        const s = started();
        startBuild(s.turn!);
        usePlace.setState({ mode: { ...usePlace.getState().mode!, type: "enclosure2" } as never });
        const n = shapesOf("enclosure2").length;
        expect(n).toBe(6);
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
        // 12-17 23:25：放不下的方向也转过去（一次转 60°），放不下时不出确认；一直转能转回放得下的方向
        let m = usePlace.getState().mode!;
        for (let k = 1; k <= n; k++) {
            expect(rotatePlanned(s, 0)).toBe(true);
            m = usePlace.getState().mode!;
            if (m.kind !== "build") throw new Error();
            expect(m.anchors[0].rot).toBe(k % n);
            expect(m.planned[0].hexes).toContain(at);
            const ok = validateMove(s, seat, { t: "build", x: 0, builds: m.planned }) === null;
            expect(plannedOk(s, m, 0)).toBe(ok);
        }
        if (m.kind !== "build") throw new Error();
        expect(m.anchors[0].rot).toBe(0);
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

describe("12-17 18:07：最左上那格是锚点，只列放得下的（12-17 21:17：绕锚点转一圈 6 个方向）", () => {
    it.each([...BUILDABLE_TYPES])("%s：没转的时候锚点是最左边一列最上面那格；转的时候锚点那格不动；多格的一圈 6 个方向都不一样", (type) => {
        const shapes = shapesOf(type);
        const first = shapes[0];
        expect(Math.min(...first.map(([q]) => q))).toBe(0);
        expect(Math.min(...first.filter(([q]) => q === 0).map(([, r]) => r))).toBe(0);
        for (const shape of shapes) expect(shape.some(([q, r]) => q === 0 && r === 0)).toBe(true);
        expect(shapes.length).toBe(BUILDINGS[type].size === 1 ? 1 : 6);
        // 每个方向都是第 0 个绕锚点转过来的（不再挪到最左上）
        shapes.forEach((shape, k) => {
            let cur = first;
            for (let i = 0; i < k; i++) cur = cur.map(([q, r]) => [-r, q + r] as [number, number]);
            expect(shape).toEqual(cur);
        });
    });

    it("2 格饲养区放好以后转 6 次：锚点那格一直在，6 个位置各不一样", () => {
        const at = "3,3";
        const all = shapesOf("enclosure2").map((_, r) => hexesAt("enclosure2", r, at));
        for (const h of all) expect(h).toContain(at);
        expect(new Set(all.map((h) => h.join())).size).toBe(6);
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

describe("只放一个的多格建筑：先摆着，确认了才放（12-17 21:31）", () => {
    function localStarted(seed: string): GameState {
        setStorage(null);
        leaveGame();
        newGame({ playerCount: 2, names: ["甲", "乙"], seed });
        let st = useLocalGame.getState().state!;
        while (st.phase === "setup") {
            const d = st.pending.filter(isKeepDecision)[0];
            st = applyMove(st, d.seat, { t: "keepCards", keep: d.options.slice(0, 4) }).state;
        }
        useLocalGame.setState({ state: st, steps: [] });
        return st;
    }
    const one = () => usePlace.getState().mode as OnePlace;
    /** 这个方向能放下的一个锚点 */
    function anchorFor(st: GameState, m: OnePlace): string {
        const map = zooMap(st.players[m.seat].map);
        const h = map.hexes.find((x) => checkAt(st, m, hexesAt(m.type!, m.rot, `${x.q},${x.r}`)) === null)!;
        return `${h.q},${h.r}`;
    }

    it("2 格饲养区（工具箱放）：点下去先摆着、不发指令；能转（锚点不动）、能取消；点确认才放", () => {
        const st = localStarted("place-one");
        const seat = st.turn!;
        startManualPlace(seat);
        pickType("enclosure2", st);
        const at = anchorFor(st, one());
        expect(placeOne(one(), at, hexesAt("enclosure2", one().rot, at))).toBe(true);
        expect(one().spot).toEqual({ at, rot: one().rot });
        expect(useLocalGame.getState().state!.players[seat].buildings).toHaveLength(st.players[seat].buildings.length);

        // 转：锚点不动，一次转 60°，放不下的方向也转过去（12-17 23:25）；转一圈回到原来的方向
        const before = one().spot!.rot;
        const n = shapesOf("enclosure2").length;
        expect(nextSpotRot(st, one())).toBe((before + 1) % n);
        for (let k = 1; k <= n; k++) {
            expect(rotateSpot(st)).toBe(true);
            expect(one().spot!.at).toBe(at);
            expect(one().spot!.rot).toBe((before + k) % n);
            expect(spotHexes(one())!).toContain(at);
        }
        const hexes = spotHexes(one())!;
        expect(checkAt(st, one(), hexes)).toBeNull();

        // 取消：回到虚影；再摆上去、确认
        unspot();
        expect(one().spot).toBeNull();
        expect(commitOne(one())).toBe(false);
        placeOne(one(), at, hexesAt("enclosure2", one().rot, at));
        const placed = spotHexes(one())!;
        expect(commitOne(one())).toBe(true);
        expect(usePlace.getState().mode).toBeNull();
        expect(useLocalGame.getState().state!.players[seat].buildings.some((b) => b.type === "enclosure2" && [...b.hexes].sort().join() === [...placed].sort().join())).toBe(true);
        leaveGame();
    });

    it("1 格的转了都一样：点下去就放", () => {
        const st = localStarted("place-one-kiosk");
        const seat = st.turn!;
        startManualPlace(seat);
        pickType("enclosure1", st);
        const at = anchorFor(st, one());
        expect(placeOne(one(), at, [at])).toBe(true);
        expect(usePlace.getState().mode).toBeNull();
        expect(useLocalGame.getState().state!.players[seat].buildings.some((b) => b.type === "enclosure1" && b.hexes[0] === at)).toBe(true);
        leaveGame();
    });

    it("放不下的地方也能摆上去（12-17 23:48）：不发指令、不出确认；地图外面不行", () => {
        const st = localStarted("place-one-bad");
        const seat = st.turn!;
        startManualPlace(seat);
        pickType("enclosure1", st);
        // 已经有建筑的格子：在地图上，但放不下
        const taken = st.players[seat].buildings[0].hexes[0];
        expect(onMap(st, seat, [taken])).toBe(true);
        expect(checkAt(st, one(), [taken])).not.toBeNull();
        expect(placeOne(one(), taken, [taken], false)).toBe(true);
        expect(one().spot).toEqual({ at: taken, rot: one().rot });
        expect(useLocalGame.getState().steps).toHaveLength(0);
        expect(commitOne(one())).toBe(false); // 放不下的确认也发不出去
        expect(onMap(st, seat, ["99,99"])).toBe(false);
        leaveGame();
    });

    it("换一种建筑：摆着的那个去掉", () => {
        const st = localStarted("place-one-switch");
        startManualPlace(st.turn!);
        pickType("enclosure2", st);
        const at = anchorFor(st, one());
        placeOne(one(), at, hexesAt("enclosure2", one().rot, at));
        expect(one().spot).not.toBeNull();
        pickType("enclosure3", st);
        expect(one().spot).toBeNull();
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

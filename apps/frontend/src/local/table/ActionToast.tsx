// 行动播报（浮条）：每走一步（自己和对手都播）从最新事件里提炼一句简短提示，2.5 秒后淡出。
// 位置动态放到顶部行动栏下方，避免挡到行动栏。
import type { ActionType, GameEvent } from "@ark/engine";
import { useEffect, useRef, useState } from "react";

import { playerColor } from "../colors";
import type { Names } from "../describe";
import { ACTION_LABEL, buildingLabel, cardName, CONTINENT_LABEL, UNIVERSITY_LABEL } from "../labels";
import { useLocalGame, type Step } from "../localGame";
import { ACTION_ICON, Ico } from "./Icon";

interface ToastInfo {
    id: number;
    seat: number;
    name: string;
    color: string;
    action?: ActionType;
    verb: string;
    detail?: string;
    x?: number;
    top: number;
}

function toastTopOffset(): number {
    if (typeof document === "undefined") return 84;
    const bar = document.querySelector<HTMLElement>(".top-acts");
    if (!bar) return 14;
    const bottom = bar.getBoundingClientRect().bottom;
    return Math.max(14, Math.round(bottom + 10));
}

function summarizeStep(step: Step, names: Names): Omit<ToastInfo, "id" | "top"> | null {
    const who = names[step.seat] ?? `玩家${step.seat + 1}`;
    const color = playerColor(step.seat);
    const evs = step.events;

    const find = <T extends GameEvent["type"]>(t: T) => evs.find((e) => e.type === t) as Extract<GameEvent, { type: T }> | undefined;

    const endTrig = find("gameEndTriggered");
    if (endTrig) {
        return { seat: endTrig.seat, name: names[endTrig.seat] ?? who, color: playerColor(endTrig.seat), verb: "触发游戏结束" };
    }

    const xAct = find("xTokenAction");
    if (xAct) {
        return {
            seat: xAct.seat,
            name: names[xAct.seat] ?? who,
            color: playerColor(xAct.seat),
            action: xAct.card,
            verb: `X 行动 · ${ACTION_LABEL[xAct.card]} → 1`,
        };
    }

    const act = find("action");
    if (act) {
        const parts: string[] = [];
        for (const e of evs) {
            if (e.type === "animalPlayed") parts.push(cardName(e.card));
            else if (e.type === "sponsorPlayed") parts.push(cardName(e.card));
            else if (e.type === "built") parts.push(buildingLabel(e.building));
            else if (e.type === "projectPlayed") parts.push(cardName(e.card));
            else if (e.type === "projectSupported") parts.push(`支持 ${cardName(e.card)}`);
            else if (e.type === "released") parts.push(`放归 ${cardName(e.card)}`);
            else if (e.type === "partnerZoo") parts.push(`${CONTINENT_LABEL[e.continent]}伙伴园`);
            else if (e.type === "university") parts.push(UNIVERSITY_LABEL[e.university]);
            else if (e.type === "donated") parts.push("捐赠");
            else if (e.type === "sponsorBreak") parts.push(`推休息 +${e.steps}`);
            else if (e.type === "breakCalled") parts.push("触发休息");
        }
        return {
            seat: act.seat,
            name: names[act.seat] ?? who,
            color: playerColor(act.seat),
            action: act.card,
            verb: `${ACTION_LABEL[act.card]} · 强度 ${act.strength}`,
            detail: parts.slice(0, 2).join("、") || undefined,
            x: act.x > 0 ? act.x : undefined,
        };
    }

    const brk = find("breakCalled");
    if (brk) return { seat: brk.seat, name: names[brk.seat] ?? who, color: playerColor(brk.seat), verb: "触发了休息" };

    const up = find("upgraded");
    if (up) return { seat: up.seat, name: names[up.seat] ?? who, color: playerColor(up.seat), action: up.card, verb: `升级了 ${ACTION_LABEL[up.card]}` };

    const animal = find("animalPlayed");
    if (animal) return { seat: animal.seat, name: names[animal.seat] ?? who, color: playerColor(animal.seat), action: "animals", verb: `打出 ${cardName(animal.card)}` };

    const sponsor = find("sponsorPlayed");
    if (sponsor) return { seat: sponsor.seat, name: names[sponsor.seat] ?? who, color: playerColor(sponsor.seat), action: "sponsors", verb: `打出 ${cardName(sponsor.card)}` };

    const built = find("built");
    if (built) return { seat: built.seat, name: names[built.seat] ?? who, color: playerColor(built.seat), action: "build", verb: `建造 ${buildingLabel(built.building)}` };

    const took = find("tookFromDisplay");
    if (took) return { seat: took.seat, name: names[took.seat] ?? who, color: playerColor(took.seat), verb: `${took.snap ? "抢拿" : "拿取"} ${cardName(took.card)}` };

    const hyp = find("hypnotized");
    if (hyp) return { seat: hyp.seat, name: names[hyp.seat] ?? who, color: playerColor(hyp.seat), verb: `催眠了 ${names[hyp.target]} 的 ${ACTION_LABEL[hyp.card]}` };

    const pilf = find("pilfered");
    if (pilf) return { seat: pilf.to, name: names[pilf.to] ?? who, color: playerColor(pilf.to), verb: `从 ${names[pilf.from]} 偷窃` };

    const zoo = find("partnerZoo");
    if (zoo) return { seat: zoo.seat, name: names[zoo.seat] ?? who, color: playerColor(zoo.seat), verb: `拿到 ${CONTINENT_LABEL[zoo.continent]}伙伴园` };

    const uni = find("university");
    if (uni) return { seat: uni.seat, name: names[uni.seat] ?? who, color: playerColor(uni.seat), verb: `拿到 ${UNIVERSITY_LABEL[uni.university]}` };

    const tok = find("tokensPlaced");
    if (tok) {
        return {
            seat: tok.seat,
            name: names[tok.seat] ?? who,
            color: playerColor(tok.seat),
            verb: `被放了${tok.kind === "venom" ? "毒液" : "缠绕"}标记`,
        };
    }

    const tile = find("tileUsed");
    if (tile) return { seat: tile.seat, name: names[tile.seat] ?? who, color: playerColor(tile.seat), verb: tile.tile === "overtime" ? "使用了加班板块" : "使用了付钱打赞助商" };

    if (step.move.t === "boostAnimal") {
        return { seat: step.seat, name: who, color, action: "animals", verb: "动物 -2C II：付 2 元 +1 吸引力" };
    }

    return null;
}

export function ActionToast({ names }: { names: Names }) {
    const steps = useLocalGame((s) => s.steps);
    const prevLen = useRef(steps.length);
    const seq = useRef(0);
    const [toast, setToast] = useState<ToastInfo | null>(null);

    useEffect(() => {
        if (steps.length <= prevLen.current) {
            prevLen.current = steps.length;
            return;
        }
        const latest = steps[steps.length - 1];
        prevLen.current = steps.length;
        if (!latest) return;
        const info = summarizeStep(latest, names);
        if (!info) return;
        seq.current += 1;
        setToast({ ...info, id: seq.current, top: toastTopOffset() });
    }, [steps, names]);

    useEffect(() => {
        if (!toast) return;
        const t = window.setTimeout(() => setToast((cur) => (cur?.id === toast.id ? null : cur)), 2550);
        return () => window.clearTimeout(t);
    }, [toast]);

    if (!toast) return null;
    return (
        <div
            key={toast.id}
            className="an-toast"
            style={{ "--who": toast.color, top: `${toast.top}px` } as React.CSSProperties}
            role="status"
            aria-live="polite"
        >
            <span className="an-toast-dot" aria-hidden />
            <b>{toast.name}</b>
            {toast.action && <Ico name={ACTION_ICON[toast.action]} size={18} />}
            <span>{toast.verb}</span>
            {toast.x !== undefined && (
                <span className="an-toast-x">
                    <Ico name="xtoken" size={14} />+{toast.x}
                </span>
            )}
            {toast.detail && <span className="an-toast-sub">（{toast.detail}）</span>}
        </div>
    );
}

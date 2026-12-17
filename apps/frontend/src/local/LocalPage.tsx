// 本地试玩页（#/local）：还没开局时是开始页，开了局是桌面。
import { useLocalGame } from "./localGame";
import { GameScreen } from "./GameScreen";
import { StartScreen } from "./StartScreen";
import "./local.css";

export function LocalPage() {
    const started = useLocalGame((s) => s.state !== null);
    return <div className="lp">{started ? <GameScreen /> : <StartScreen />}</div>;
}

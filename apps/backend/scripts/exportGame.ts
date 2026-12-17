// 把服务器存档里打完的一局导出来，给整局回放测试用（照大创）：
//   npm run export-game -w apps/backend -- 房间码
// 写到 apps/backend/test/games/房间码.json。以后跑测试，就会用现在的引擎把这局从头重放一遍，
// 每一步都要合法，成绩要和打的时候一样（test/fullGame.test.ts）。
//   加 --stdout：不写文件，把 JSON 打到标准输出（线上那局用 Mac 上的 tools/deploy/export-game.sh 拿回来，M3-5）
//   再加 --unfinished：没打完的也导出（没有成绩），给 Claude 查问题用：照着重放到出问题的那一步。座位令牌不导出
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { recordGame, recordedGameJson } from "../src/rooms/replay.js";
import { store } from "../src/rooms/store.js";

const args = process.argv.slice(2);
const toStdout = args.includes("--stdout");
const unfinished = args.includes("--unfinished");
const code = args.find((a) => !a.startsWith("--"))?.toUpperCase();
if (code === undefined) {
    console.error("用法：npm run export-game -w apps/backend -- 房间码");
    process.exit(1);
}
const saved = store.load(code);
if (saved === null) {
    console.error(`存档里没有 ${code} 这一局`);
    process.exit(1);
}
if (unfinished && toStdout) {
    const { code: c, contractVersion, options, seed, moves } = saved; // 不带 seats：里面有座位令牌
    // 和打完的一样：每一步占一行，好数第几步
    const head = JSON.stringify({ code: c, contractVersion, options, seed }, null, 2).slice(0, -2);
    process.stdout.write(`${head},\n  "moves": [\n${moves.map((m) => `    ${JSON.stringify(m)}`).join(",\n")}\n  ]\n}\n`);
    process.exit(0);
}
const game = recordGame(saved); // 没打完会抛错
if (toStdout) {
    process.stdout.write(recordedGameJson(game));
    process.exit(0);
}
const dir = fileURLToPath(new URL("../test/games/", import.meta.url));
mkdirSync(dir, { recursive: true });
const file = `${dir}${code}.json`;
writeFileSync(file, recordedGameJson(game));
console.log(`导出了 ${code}：${game.moves.length} 步，胜利分 ${game.result.players.map((p) => `座位 ${p.seat + 1} ${p.victoryPoints}`).join(" / ")}`);
console.log(`写到了 ${file}`);

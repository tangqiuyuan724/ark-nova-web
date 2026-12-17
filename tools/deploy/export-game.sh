#!/usr/bin/env bash
# 在你的 Mac 上运行：把线上的一局拿回来（M3-5）。
#   ./tools/deploy/export-game.sh 房间码
#       打完的一局：写到 apps/backend/test/games/房间码.json，马上用现在的引擎重放一遍（test/fullGame.test.ts）。
#       重放过了就提交这个文件：以后每次跑测试都会把这局再打一遍，改规则改坏了会发现。
#   ./tools/deploy/export-game.sh 房间码 --unfinished
#       没打完的一局（打到一半出了问题）：写到 docs/对局-房间码.json，告诉 Claude，它照着重放到出问题的那一步。
# 文件里只有开局设置、种子、每一步的指令（打完的还有成绩），没有账户、邮箱、座位令牌。
source "$(dirname "$0")/common.sh"

code=$(printf '%s' "${1:-}" | tr '[:lower:]' '[:upper:]')
if ! [[ "$code" =~ ^[A-Z0-9]{4,8}$ ]]; then
    sed -n '2,8p' "$0" | sed 's/^# \{0,1\}//'
    exit 1
fi
mode="${2:-}"
if [ "$mode" = "--unfinished" ]; then
    out="$REPO_DIR/docs/对局-${code}.json"
else
    out="$REPO_DIR/apps/backend/test/games/${code}.json"
fi
mkdir -p "$(dirname "$out")"
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT

step "从服务器的存档里导出 ${code}"
if ! run_backend_script "scripts/exportGame.ts ${code} --stdout ${mode}" > "$tmp"; then
    echo "没导出来（上面是服务器说的原因：没有这一局，或者还没打完。没打完的加 --unfinished）"
    exit 1
fi
mv "$tmp" "$out"
trap - EXIT
echo "写到了 ${out#"$REPO_DIR"/}"

if [ "$mode" = "--unfinished" ]; then
    echo "告诉 Claude 房间码 ${code}、在第几步出的问题（日志里数），它会去读这个文件"
    exit 0
fi

step "用现在的引擎重放一遍"
cd "$REPO_DIR" || exit 1
npx vitest run --root apps/backend test/fullGame.test.ts
echo
echo "过了就提交：git add apps/backend/test/games/${code}.json"

#!/usr/bin/env bash
# 在你的 Mac 上运行（GitHub 上的部署也是跑这个）：把最新的代码和网页传到服务器上，重启方舟的游戏服务器。
#   ./tools/deploy/deploy.sh
# 传上去的是"最后一次提交"的代码（git archive），所以先把改动提交了再部署。
# 第一次部署前先跑一次 ./tools/deploy/setup-server.sh（建目录、查内存够不够）。
source "$(dirname "$0")/common.sh"
cd "$REPO_DIR"

commit=$(git rev-parse --short HEAD)
release="$(date +%Y%m%d-%H%M%S)-$commit"
echo "要部署的提交：$(git log -1 --format='%h %s')"

step "检查：服务器准备好了吗"
if ! remote "[ -d $ARK_ROOT/releases ] && [ -d $ARK_ROOT/data ]"; then
    echo "服务器上还没有 ${ARK_ROOT}。先在 Mac 上跑一次：./tools/deploy/setup-server.sh"
    exit 1
fi
echo "好了"

step "检查：大创的 Caddy 已经换成每个网站一个文件了吗"
# 没换的话，总的 /etc/caddy/Caddyfile 里还是大创整个网站的配置。方舟这边一换成只有一行 import，大创就打不开了。
# 所以要先部署一次大创（大创 main 上 ff38e5a 那次改的），再部署方舟
if ! remote "[ -f /etc/caddy/sites/aoi.caddy ] && grep -qxF 'import /etc/caddy/sites/*.caddy' /etc/caddy/Caddyfile"; then
    echo "还没换：服务器上没有 /etc/caddy/sites/aoi.caddy（或者总的 Caddyfile 不是只有一行 import）。"
    echo "先部署一次大创（大创仓库 main 上 ff38e5a 以后的任何一次部署都行），再部署方舟。什么都没动"
    exit 1
fi
echo "换好了"

step "检查：$DOMAIN 解析到这台服务器了吗"
# 没解析好的话 Caddy 申请不到 HTTPS 证书，网站打不开
# 先问本机的 DNS；问不到再问阿里云的公共 DNS 223.5.5.5（本机 DNS 可能还记着"没有这个名字"，要过一会儿才忘）
# 198.18.x.x、198.19.x.x 是代理软件（Clash 之类的"假 IP"模式）编出来的地址，不是真的解析结果，不算
lookup() { (dig +short "$DOMAIN" A "$@" 2>/dev/null || true) | grep -E '^[0-9.]+$' | grep -vE '^198\.1[89]\.' | head -1 || true; }
resolved=$(lookup)
[ -n "$resolved" ] || resolved=$(lookup @223.5.5.5)
[ -n "$resolved" ] || resolved=$( (getent hosts "$DOMAIN" 2>/dev/null || true) | awk '{print $1}' | head -1)
case "$DOMAIN" in
    *://*) echo "本地测试，不查" ;;
    *)
        if [ "$resolved" = "$SERVER_IP" ]; then
            echo "解析到了 $resolved"
        elif [ -z "$resolved" ]; then
            echo "$DOMAIN 还解析不到。先在阿里云 DNS 加一条：主机记录 ark-nova，类型 A，记录值 ${SERVER_IP}（几分钟生效），再部署"
            exit 1
        else
            echo "$DOMAIN 解析到了 ${resolved}，不是这台服务器 ${SERVER_IP}。先改 DNS，再部署"
            exit 1
        fi
        ;;
esac

step "打包网页"
npm run build -w apps/frontend

step "部署前先备份存档（服务器上留一份，再传到 OSS）"
backup_before_deploy

step "上传代码和网页 → $ARK_ROOT/releases/$release"
remote "mkdir -p $ARK_ROOT/releases/$release/web"
# 代码：贴图在网页里已经有一份（打包时从 public/ 拷进 dist/），代码这份里就不带了，少传 50MB
git archive --format=tar HEAD -- . ':(exclude)apps/frontend/public/img' | remote "tar -x -C $ARK_ROOT/releases/$release"
# COPYFILE_DISABLE=1：别让 Mac 的 tar 夹带 ._ 开头的隐藏文件
COPYFILE_DISABLE=1 tar -c -C apps/frontend/dist . | remote "tar -x --warning=no-unknown-keyword -C $ARK_ROOT/releases/$release/web"

step "在服务器上装依赖，切换到新版本，重启游戏服务器"
remote "set -e
    cd $ARK_ROOT/releases/$release
    ln -sfn $ARK_ROOT/data apps/backend/data          # 存档放在 releases 外面，换版本不会丢
    npm ci --workspace apps/backend --include-workspace-root --no-audit --no-fund --loglevel=error
    chmod -R a+rX $ARK_ROOT/releases/$release         # 跑游戏服务器的普通用户 ark、Caddy 都要能读
    ln -sfn $ARK_ROOT/releases/$release $ARK_ROOT/current
    pm2 startOrReload $ARK_ROOT/current/tools/deploy/ecosystem.config.cjs --update-env
    pm2 save >/dev/null
    # 只留最近 3 个版本
    cd $ARK_ROOT/releases && ls -1 | sort | head -n -3 | xargs -r rm -rf"

step "更新 Caddy 配置（只动 sites/ark.caddy，大创的不碰）"
render_caddy

step "检查游戏服务器起来了没有"
remote "for i in \$(seq 1 30); do
        if curl -fsS http://localhost:$ARK_PORT/hi >/dev/null 2>&1; then
            who=\$(ps -o user= -p \"\$(pm2 pid ark)\" 2>/dev/null | tr -d ' ' || true)
            echo \"游戏服务器在跑（账号：\${who:-不知道}）\"
            want=\$(cat $ARK_ROOT/service-user 2>/dev/null || true)
            if [ -n \"\$want\" ] && [ -n \"\$who\" ] && [ \"\$who\" != \"\$want\" ]; then
                echo \"注意：它应该用 \$want 跑，现在是 \${who}。把这段输出发给 Claude 看\"
            fi
            exit 0
        fi
        sleep 1
    done
    echo '30 秒还没起来，看看日志：'; pm2 logs ark --lines 40 --nostream; exit 1"

step "从外面打开网址看一眼"
for i in $(seq 1 20); do
    if curl -fsS -o /dev/null "$SITE_URL/" && curl -fsS -o /dev/null "$SITE_URL/api/account/register-info"; then
        echo "网页、接口都打得开"
        break
    fi
    # 第一次部署时 Caddy 要先申请证书，等一会儿
    [ "$i" = 20 ] && { echo "$SITE_URL 还打不开（证书可能还在申请）。过几分钟在浏览器里打开看看；一直不行把这段输出发给 Claude"; exit 1; }
    sleep 3
done

step "部署好了：$SITE_URL"

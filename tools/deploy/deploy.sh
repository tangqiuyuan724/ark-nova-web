#!/usr/bin/env bash
# 在你的 Mac 上运行（GitHub 上的部署也是跑这个）：把最新的代码和网页传到服务器上，重启方舟的游戏服务器。
#   ./tools/deploy/deploy.sh
# 传上去的是"最后一次提交"的代码（git archive），所以先把改动提交了再部署。
# 第一次部署前先跑一次 ./tools/deploy/setup-server.sh（建目录、查内存够不够）。
source "$(dirname "$0")/common.sh"
cd "$REPO_DIR"

commit=$(git rev-parse --short HEAD)
# 版本目录的名字用 UTC 时间：Mac 上是北京时间、GitHub 上是 UTC，以前混着用（12-17 19:27 出过错，见下面"只留最近 3 个版本"）
release="$(date -u +%Y%m%d-%H%M%S)-$commit"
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
# 在服务器上查（12-17 18:31）：你 Mac 上开着代理（Clash 之类）时，本机查到的常常是代理编的假地址（198.18.x.x）或者查不到，
# 服务器上查到的才和 Let's Encrypt 申请证书时看到的一样。服务器上查不到再在本机查
resolved=$(remote "getent ahostsv4 $DOMAIN 2>/dev/null | awk 'NR==1{print \$1}'" 2>/dev/null || true)
# 198.18.x.x、198.19.x.x 是代理软件"假 IP"模式编出来的地址，不算
lookup() { (dig +short "$DOMAIN" A 2>/dev/null || true) | grep -E '^[0-9.]+$' | grep -vE '^198\.1[89]\.' | head -1 || true; }
[ -n "$resolved" ] || resolved=$(lookup)
case "$DOMAIN" in
    *://*) echo "本地测试，不查" ;;
    *)
        if [ "$resolved" = "$SERVER_IP" ]; then
            echo "解析到了 $resolved"
        elif [ -z "$resolved" ]; then
            echo "服务器上、你 Mac 上都查不到 ${DOMAIN}。先在阿里云 DNS 加一条：主机记录 ark-nova，类型 A，记录值 ${SERVER_IP}（几分钟生效），再部署"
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

# 贴图（50MB）不跟着每次部署传（12-17 19:13：从 GitHub 往国内服务器传很慢，一次要 20 多分钟）。
# 放在服务器的 $ARK_ROOT/shared/img，每个版本的 web/img 指过去。贴图有变化（git 里那个文件夹的指纹变了）才传一次
step "贴图：和服务器上的一样就不传"
img_tree=$(git rev-parse HEAD:apps/frontend/public/img)
remote_tree=$(remote "cat $ARK_ROOT/shared/img/.tree 2>/dev/null" || true)
if [ "$img_tree" = "$remote_tree" ]; then
    echo "没变，不传"
else
    if [ -n "${GITHUB_ACTIONS:-}" ]; then
        echo "贴图变了，要传 50MB。从 GitHub 传到国内很慢（可能 20 多分钟）；下次贴图有变化时，先在 Mac 上跑一次 deploy.sh 会快很多"
    else
        echo "贴图变了，传一次（50MB）"
    fi
    # 先传到 img.new，传完再换上，换的那一下网页上的贴图不会缺
    git archive --format=tar HEAD:apps/frontend/public/img | remote "set -e
        mkdir -p $ARK_ROOT/shared
        rm -rf $ARK_ROOT/shared/img.new $ARK_ROOT/shared/img.old
        mkdir $ARK_ROOT/shared/img.new
        tar -x -C $ARK_ROOT/shared/img.new
        echo $img_tree > $ARK_ROOT/shared/img.new/.tree
        chmod -R a+rX $ARK_ROOT/shared
        if [ -d $ARK_ROOT/shared/img ]; then mv $ARK_ROOT/shared/img $ARK_ROOT/shared/img.old; fi
        mv $ARK_ROOT/shared/img.new $ARK_ROOT/shared/img
        rm -rf $ARK_ROOT/shared/img.old"
    echo "传好了"
fi

step "上传代码和网页 → $ARK_ROOT/releases/$release"
remote "mkdir -p $ARK_ROOT/releases/$release/web"
# 代码：服务器上只跑游戏服务器，只传它要的（后端、引擎、部署脚本、依赖清单）；网页的源码用不着（网页是这边打包好的），
# 再压缩一下。原来 4MB，现在 0.3MB 左右
git archive --format=tar HEAD -- package.json package-lock.json tsconfig.base.json apps/backend packages tools/deploy apps/frontend/package.json |
    gzip -9 | remote "tar -xz -C $ARK_ROOT/releases/$release"
# 网页：打包好的 dist，除了 img（上面单独传）；也压缩。0.35MB 左右
# COPYFILE_DISABLE=1：别让 Mac 的 tar 夹带 ._ 开头的隐藏文件
web_entries=()
while IFS= read -r f; do web_entries+=("${f##*/}"); done < <(find apps/frontend/dist -mindepth 1 -maxdepth 1 ! -name img)
COPYFILE_DISABLE=1 tar -c -C apps/frontend/dist "${web_entries[@]}" | gzip -9 |
    remote "tar -xz --warning=no-unknown-keyword -C $ARK_ROOT/releases/$release/web"

step "在服务器上装依赖，切换到新版本，重启游戏服务器"
remote "set -e
    cd $ARK_ROOT/releases/$release
    ln -sfn $ARK_ROOT/data apps/backend/data          # 存档放在 releases 外面，换版本不会丢
    ln -sfn $ARK_ROOT/shared/img web/img              # 贴图放在 releases 外面，只在有变化时传（上面那一步）
    install_deps() {
        # 服务器上 npm 用的是国内镜像（npmmirror），新版本的包镜像有时还没同步（12-17 18:35 就缺过 @colyseus/monitor 0.18.8）：
        # 装不上就改从 npm 官方源再装一次，慢一点但不会缺
        if ! npm ci --workspace apps/backend --include-workspace-root --no-audit --no-fund --loglevel=error; then
            echo '国内镜像上缺包，改从 npm 官方源装'
            npm ci --workspace apps/backend --include-workspace-root --no-audit --no-fund --loglevel=error --registry=https://registry.npmjs.org
        fi
    }
    # 依赖清单（package-lock.json）和正在跑的版本一样：直接沿用它装好的 node_modules（硬链接，几秒钟，不多占地方）
    old=$ARK_ROOT/current
    if [ -d \$old/node_modules ] && cmp -s \$old/package-lock.json package-lock.json; then
        if cp -al \$old/node_modules node_modules && { [ ! -d \$old/apps/backend/node_modules ] || cp -al \$old/apps/backend/node_modules apps/backend/node_modules; }; then
            echo '依赖没变，沿用上一个版本装好的'
        else
            rm -rf node_modules apps/backend/node_modules
            install_deps
        fi
    else
        install_deps
    fi
    chmod -R a+rX $ARK_ROOT/releases/$release         # 跑游戏服务器的普通用户 ark、Caddy 都要能读
    ln -sfn $ARK_ROOT/releases/$release $ARK_ROOT/current
    pm2 startOrReload $ARK_ROOT/current/tools/deploy/ecosystem.config.cjs --update-env
    pm2 save >/dev/null
    # 只留最近 3 个版本：正在用的这个一定留，别的按建好的先后（ls -t）再留 2 个。
    # 不能按名字排：12-17 19:27 GitHub 上的版本名是 UTC 时间（11 点多），排在 Mac 上北京时间的（19 点多）前面，
    # 刚部署好、正在用的那个被当成最旧的删掉了，游戏服务器起不来
    cd $ARK_ROOT/releases
    keep=\$(basename \"\$(readlink -f $ARK_ROOT/current)\")
    ls -1t | grep -vxF \"\$keep\" | tail -n +3 | xargs -r rm -rf"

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
CURL_RESOLVE=()
case "$DOMAIN" in *://*) ;; *) CURL_RESOLVE=(--resolve "$DOMAIN:443:$SERVER_IP") ;; esac
for i in $(seq 1 20); do
    # 直接连服务器的 IP（--resolve），不用你 Mac 上的 DNS：开着代理时本机查到的地址不可靠。
    # 数组写成 ${X[@]+"${X[@]}"}：Mac 自带的 bash 3.2 在 set -u 下展开空数组会报"unbound variable"
    if curl -fsS ${CURL_RESOLVE[@]+"${CURL_RESOLVE[@]}"} -o /dev/null "$SITE_URL/" && curl -fsS ${CURL_RESOLVE[@]+"${CURL_RESOLVE[@]}"} -o /dev/null "$SITE_URL/api/account/register-info"; then
        echo "网页、接口都打得开"
        break
    fi
    # 第一次部署时 Caddy 要先申请证书，等一会儿
    [ "$i" = 20 ] && { echo "$SITE_URL 还打不开（证书可能还在申请）。过几分钟在浏览器里打开看看；一直不行把这段输出发给 Claude"; exit 1; }
    sleep 3
done

step "部署好了：$SITE_URL"

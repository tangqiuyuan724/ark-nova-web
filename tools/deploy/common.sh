# shellcheck shell=bash
# 部署脚本共用的部分（被其他脚本 source 进来，不用单独运行）。照大创的 tools/deploy/common.sh。
# 读 server.env，算出网址，提供 remote（在服务器上执行命令）等几个小函数。
#
# 方舟和大创在同一台服务器上（阿里云上海，139.196.102.109），各管各的：
#   目录        /srv/ark（大创 /srv/aoi）
#   pm2 进程    ark（大创 aoi）
#   端口        2568，只听本机，Caddy 转过来（大创 2567）
#   网址        ark-nova.ayuana.top（大创 aoi.ayuana.top）
#   Caddy 配置  /etc/caddy/sites/ark.caddy（大创 sites/aoi.caddy），总的 Caddyfile 只有一行 import
#   存档备份    同一个 OSS 存储空间，文件夹 ark-backups/（大创 backups/）

set -euo pipefail

DEPLOY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "$DEPLOY_DIR/../.." && pwd)"

# 平时读 server.env。想对别的服务器做事，前面加 ARK_ENV=那个文件名
ENV_NAME="${ARK_ENV:-server.env}"
if [ ! -f "$DEPLOY_DIR/$ENV_NAME" ]; then
    echo "找不到 tools/deploy/${ENV_NAME}"
    echo "先复制一份：cp tools/deploy/server.env.example tools/deploy/server.env，再照里面的说明改"
    exit 1
fi
# shellcheck source=/dev/null
source "$DEPLOY_DIR/$ENV_NAME"

: "${SERVER_IP:?server.env 里要写 SERVER_IP}"
SSH_USER="${SSH_USER:-root}"
SSH_KEY="${SSH_KEY:-$HOME/.ssh/id_ed25519}"
SSH_KEY="${SSH_KEY/#\~/$HOME}"            # 把开头的 ~ 换成家目录
: "${DOMAIN:?server.env 里要写 DOMAIN（ark-nova.ayuana.top）}"
case "$DOMAIN" in
    *://*) SITE_URL="$DOMAIN" ;;           # 本地测试时会写成 http://localhost:8080
    *)     SITE_URL="https://$DOMAIN" ;;
esac

# 服务器上的目录（server-setup.sh 建好的）和游戏服务器的端口
ARK_ROOT=/srv/ark
ARK_PORT=2568

SSH_OPTS=(-i "$SSH_KEY" -o StrictHostKeyChecking=accept-new -o ServerAliveInterval=30)

# 在服务器上执行一条命令：remote "pm2 list"
remote() {
    ssh "${SSH_OPTS[@]}" "$SSH_USER@$SERVER_IP" "$@"
}

# 打印一个步骤标题
step() {
    printf '\n\033[1;34m==> %s\033[0m\n' "$*"
}

# 部署前先备份一次存档：服务器上留一份，再传到 OSS（server.env 里写了 OSS_BUCKET 才做）。
# 用的是 Mac 上这份 server-backup.sh（传上去跑）。OSS 没传成整个脚本停下来，不往下部署；
# 服务器上还没有存档（第一次部署）就跳过
backup_before_deploy() {
    if [ -z "${OSS_BUCKET:-}" ]; then
        echo "server.env 里没写 OSS_BUCKET，部署前不备份"
        return 0
    fi
    if ! remote "bash -s -- --require-oss" < "$DEPLOY_DIR/server-backup.sh"; then
        echo "备份没成功，先不部署"
        exit 1
    fi
}

# 用 Caddyfile.template 生成方舟这个网站的配置，装到服务器的 /etc/caddy/sites/ark.caddy，
# 先检查写得对不对，配置变了才让 Caddy 重新加载（重新加载会把正连着的网页断开一下，大创的也是，网页会自己重连；
# 配置没变就不加载，平常部署都是这样）。
# 真正干活的是 caddy-install.sh（和大创那份一样，传到服务器上用 root 跑）
render_caddy() {
    local site
    site=$(sed -e "s|__DOMAIN__|$DOMAIN|g" -e "s|__PORT__|$ARK_PORT|g" "$DEPLOY_DIR/Caddyfile.template" | base64 | tr -d '\n')
    remote "sudo env SITE_NAME=ark SITE_B64=$site bash -s" < "$DEPLOY_DIR/caddy-install.sh"
}

# 在服务器上用跑游戏服务器的那个用户执行 backend 里的脚本（账户、邀请码），存档文件的归属不会变
run_backend_script() {
    remote "set -e
        cd $ARK_ROOT/current/apps/backend
        as=''
        if [ -s $ARK_ROOT/service-user ]; then as=\"sudo runuser -u \$(cat $ARK_ROOT/service-user) --\"; fi
        \$as node --no-warnings=ExperimentalWarning --import tsx $*"
}

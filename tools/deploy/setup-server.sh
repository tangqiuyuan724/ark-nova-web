#!/usr/bin/env bash
# 在你的 Mac 上运行，只要跑一次：在服务器上给方舟准备好地方（大创已经在这台服务器上了）。
#   ./tools/deploy/setup-server.sh
# 先查内存、磁盘够不够，不够就停下来，什么都不动。之后上传游戏用 deploy.sh。
source "$(dirname "$0")/common.sh"

step "连接服务器 $SSH_USER@$SERVER_IP"
remote "echo 连上了：\$(hostname)，\$(lsb_release -ds 2>/dev/null || uname -sr)"

step "把准备脚本传上去，用 root 运行"
remote "sudo OSS_BUCKET='${OSS_BUCKET:-}' OSS_REGION='${OSS_REGION:-}' OSS_PREFIX='${OSS_PREFIX:-ark-backups}' \
    BACKUP_CRON='${BACKUP_CRON:-30 4 */3 * *}' bash -s -- $SSH_USER" < "$DEPLOY_DIR/server-setup.sh"

step "全部好了。下一步：./tools/deploy/deploy.sh 把游戏传上去，再用 ./tools/deploy/set-invite-code.sh 设注册的邀请码"

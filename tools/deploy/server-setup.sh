#!/usr/bin/env bash
# 在服务器上运行（setup-server.sh 会把它传上去，用 root 运行）。
# 这台服务器大创已经准备过了（Node、pm2、Caddy、sqlite3、ossutil 都装好了），这里只做方舟自己的：
#   1. 看看内存、磁盘、Node 版本够不够跑第二个游戏服务器（不够就停下来，什么都不动）
#   2. 建一个不能登录的普通用户 ark，方舟的游戏服务器用它跑（见 ecosystem.config.cjs）
#   3. 建目录 /srv/ark（releases、data、backups）
#   4. 存档备份传 OSS：同一个存储空间，文件夹 ark-backups/
#   5. 定时备份（默认每 3 天凌晨 4 点半，和大创错开半小时）
# 重复运行也没关系：已经做过的步骤会跳过。大创的东西一样都不碰。
set -euo pipefail
cd /

SSH_USER_NAME="${1:-root}"          # 平时登录的用户（setup-server.sh 传进来）
OSS_BUCKET="${OSS_BUCKET:-}"
OSS_REGION="${OSS_REGION:-}"
OSS_PREFIX="${OSS_PREFIX:-ark-backups}"
BACKUP_CRON="${BACKUP_CRON:-30 4 */3 * *}"
ARK_ROOT=/srv/ark
SVC=ark
SVC_HOME=/var/lib/ark
NODE_MAJOR=22
NEED_FREE_MB=300                    # 至少要这么多空闲内存（包括缓存能让出来的）
NEED_DISK_MB=2000                   # 至少要这么多空闲磁盘

step() { printf '\n\033[1;34m[服务器] %s\033[0m\n' "$*"; }

if [ "$(id -u)" != 0 ]; then
    echo "这个脚本要用 root 运行"
    exit 1
fi

step "1/5 看看够不够"
missing=""
for cmd in node npm pm2 caddy sqlite3 curl; do command -v "$cmd" >/dev/null || missing="$missing $cmd"; done
if [ -n "$missing" ]; then
    echo "缺这些：${missing}。这台服务器应该是大创准备过的，大创的 setup-server.sh 会装好它们。没动"
    exit 1
fi
node_major=$(node -p 'process.versions.node.split(".")[0]')
avail_mb=$(awk '/MemAvailable/ {print int($2/1024)}' /proc/meminfo)
total_mb=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)
swap_mb=$(awk '/SwapTotal/ {print int($2/1024)}' /proc/meminfo)
disk_mb=$(df -Pm /srv 2>/dev/null | awk 'NR==2 {print $4}' || df -Pm / | awk 'NR==2 {print $4}')
echo "Node：$(node -v)（要 ${NODE_MAJOR}）"
echo "内存：一共 ${total_mb}MB，现在能用 ${avail_mb}MB（要 ${NEED_FREE_MB}MB），交换空间 ${swap_mb}MB"
echo "磁盘：/srv 还剩 ${disk_mb}MB（要 ${NEED_DISK_MB}MB）"
echo "pm2 里现在跑着的："
pm2 jlist 2>/dev/null | node -e '
    let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
        for (const p of JSON.parse(s || "[]")) console.log(`  ${p.name}：${p.pm2_env.status}，内存 ${Math.round((p.monit?.memory ?? 0) / 1048576)}MB`);
    });' || true
problem=""
[ "$node_major" = "$NODE_MAJOR" ] || problem="Node 是 $(node -v)，要 $NODE_MAJOR"
[ "$avail_mb" -ge "$NEED_FREE_MB" ] || problem="${problem:+${problem}；}能用的内存只有 ${avail_mb}MB，不够再跑一个游戏服务器"
[ "$disk_mb" -ge "$NEED_DISK_MB" ] || problem="${problem:+${problem}；}磁盘只剩 ${disk_mb}MB"
if [ -n "$problem" ]; then
    echo
    echo "不够：$problem"
    echo "先停在这里，什么都没动。把上面这段发给 Claude"
    exit 1
fi
echo "够"

step "2/5 建普通用户 ${SVC}（跑方舟的游戏服务器，不能登录、没有 sudo）"
if id "$SVC" >/dev/null 2>&1; then
    echo "已经有了：$(id "$SVC")"
else
    useradd --system --user-group --create-home --home-dir "$SVC_HOME" --shell /usr/sbin/nologin "$SVC"
    echo "建好了：$(id "$SVC")"
fi
mkdir -p "$SVC_HOME"
chown "$SVC:" "$SVC_HOME"

step "3/5 建目录 $ARK_ROOT"
mkdir -p "$ARK_ROOT/releases" "$ARK_ROOT/data" "$ARK_ROOT/backups"
chown "$SSH_USER_NAME:" "$ARK_ROOT" "$ARK_ROOT/releases" "$ARK_ROOT/backups"
chown -R "$SVC:" "$ARK_ROOT/data"
chmod 755 "$ARK_ROOT" "$ARK_ROOT/releases"          # Caddy、ark 要能读到网页和代码
chmod 750 "$ARK_ROOT/data" "$ARK_ROOT/backups"      # 存档只有自己能看
# 只有用 root 跑 pm2 时，pm2 才能把游戏服务器降成 ark 跑（ecosystem.config.cjs 看这个文件）
if [ "$SSH_USER_NAME" = root ]; then
    echo "$SVC" > "$ARK_ROOT/service-user"
    chmod 644 "$ARK_ROOT/service-user"
    echo "游戏服务器会用 $SVC 跑"
else
    rm -f "$ARK_ROOT/service-user"
    chown -R "$SSH_USER_NAME:" "$ARK_ROOT/data"
    echo "登录用户不是 root：游戏服务器用 $SSH_USER_NAME 跑"
fi
ls -l "$ARK_ROOT"

step "4/5 存档备份传到 OSS"
if [ -z "$OSS_BUCKET" ]; then
    echo "server.env 里没写 OSS_BUCKET，跳过：备份只存在服务器上"
else
    : "${OSS_REGION:?server.env 里写了 OSS_BUCKET，也要写 OSS_REGION（cn-shanghai）}"
    if ! command -v ossutil >/dev/null; then
        echo "没有 ossutil。大创的 setup-server.sh 配 OSS 时会装它；先跑一次大创的，再跑这个"
        exit 1
    fi
    endpoint="https://oss-$OSS_REGION-internal.aliyuncs.com"    # 同一个地域走内网，不花流量费
    echo "$OSS_BUCKET" > "$ARK_ROOT/oss-bucket"
    echo "$OSS_PREFIX" > "$ARK_ROOT/oss-prefix"
    ok=""
    # 用这台服务器绑的 RAM 角色登录 OSS（和大创一样），服务器上不放 AccessKey
    for mode in EcsRamRole Ali-EcsRamRole; do
        printf '[default]\nmode = %s\nregion = %s\nendpoint = %s\n' "$mode" "$OSS_REGION" "$endpoint" > "$ARK_ROOT/ossutil.conf"
        chmod 600 "$ARK_ROOT/ossutil.conf"
        if ossutil -c "$ARK_ROOT/ossutil.conf" ls "oss://$OSS_BUCKET/$OSS_PREFIX/" >/dev/null 2>"$ARK_ROOT/ossutil.err"; then
            ok=$mode
            break
        fi
    done
    if [ -n "$ok" ]; then
        rm -f "$ARK_ROOT/ossutil.err"
        echo "连上 OSS 了：oss://$OSS_BUCKET/$OSS_PREFIX/（${ok}）"
    else
        echo "连不上 OSS，报错是："
        cat "$ARK_ROOT/ossutil.err"
        echo "大创用的是同一个存储空间、同一个 RAM 角色，大创能传这里一般也能。把上面这段发给 Claude"
        exit 1
    fi
fi

step "5/5 定时备份存档（${BACKUP_CRON}）"
line="$BACKUP_CRON bash $ARK_ROOT/current/tools/deploy/server-backup.sh >> $ARK_ROOT/backups/backup.log 2>&1"
( crontab -u "$SSH_USER_NAME" -l 2>/dev/null | grep -v "$ARK_ROOT/current/tools/deploy/server-backup.sh" || true
  echo "$line" ) | crontab -u "$SSH_USER_NAME" -
crontab -u "$SSH_USER_NAME" -l | grep -e server-backup.sh

step "服务器上方舟的部分准备好了"

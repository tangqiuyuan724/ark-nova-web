# shellcheck shell=bash
# 贴图同步（deploy.sh source 进来用，不用单独运行）。要先有 remote、ARK_ROOT、REPO_DIR（common.sh 里的）。
#
# 贴图放在服务器的 $ARK_ROOT/shared/img，每个版本的 web/img 指过去（12-17 19:13：贴图不跟着每次部署传）。
#   1. git 里贴图文件夹的指纹和服务器上记的（.tree）一样：什么都不传。
#   2. 不一样：服务器上用 node 算出每个文件的 git 指纹（和 git 算法一样：sha1("blob 大小\0" + 内容)），
#      和 git 里的比，只传新加的、改过的，删掉 git 里已经没有的（12-18 22:09）。
#      加 16 张建造卡图只传那 300KB，不再整个 50MB 重传。不靠 git 历史，GitHub 上浅克隆也能比。
#   3. 服务器上还没有 shared/img（第一次）：整个传一次。

# 服务器上算指纹的小脚本：每行"指纹 大小 相对路径"，不算 .tree
IMG_HASH_JS='
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const root = process.argv[process.argv.length - 1]; // node -e 的参数从 argv[1] 起
const out = [];
(function walk(dir, rel) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name), r = rel ? rel + "/" + e.name : e.name;
        if (e.isDirectory()) walk(p, r);
        else if (e.isFile() && r !== ".tree") {
            const b = fs.readFileSync(p);
            out.push(crypto.createHash("sha1").update("blob " + b.length + "\0").update(b).digest("hex") + " " + b.length + " " + r);
        }
    }
})(root, "");
process.stdout.write(out.map((l) => l + "\n").join(""));
'

sync_images() {
    local img_tree remote_tree tmp
    img_tree=$(git -C "$REPO_DIR" rev-parse HEAD:apps/frontend/public/img)
    remote_tree=$(remote "cat $ARK_ROOT/shared/img/.tree 2>/dev/null" || true)
    if [ "$img_tree" = "$remote_tree" ]; then
        echo "没变，不传"
        return
    fi

    if ! remote "[ -d $ARK_ROOT/shared/img ]"; then
        echo "服务器上还没有贴图，整个传一次（$(git -C "$REPO_DIR" ls-tree -r -l HEAD:apps/frontend/public/img | awk '{s+=$4} END {printf "%.0fMB", s/1048576}')）"
        if [ -n "${GITHUB_ACTIONS:-}" ]; then
            echo "从 GitHub 传到国内很慢（可能 20 多分钟）；可以先在 Mac 上跑一次 deploy.sh"
        fi
        # 先传到 img.new，传完再换上，换的那一下网页上的贴图不会缺
        git -C "$REPO_DIR" archive --format=tar HEAD:apps/frontend/public/img | remote "set -e
            mkdir -p $ARK_ROOT/shared
            rm -rf $ARK_ROOT/shared/img.new
            mkdir $ARK_ROOT/shared/img.new
            tar -x -C $ARK_ROOT/shared/img.new
            echo $img_tree > $ARK_ROOT/shared/img.new/.tree
            chmod -R a+rX $ARK_ROOT/shared
            mv $ARK_ROOT/shared/img.new $ARK_ROOT/shared/img"
        echo "传好了"
        return
    fi

    tmp=$(mktemp -d)
    # git 里的：指纹 大小 路径（路径里的中文、空格原样，不加引号）
    git -C "$REPO_DIR" -c core.quotepath=off ls-tree -r -l HEAD:apps/frontend/public/img |
        awk -F'\t' '{split($1, a, " "); print a[3] " " a[4] " " $2}' | LC_ALL=C sort >"$tmp/local"
    # 服务器上的
    remote "node -e '$IMG_HASH_JS' $ARK_ROOT/shared/img" | LC_ALL=C sort >"$tmp/remote"

    # 要传的：git 里有、服务器上没有一模一样的；要删的：服务器上有这个路径、git 里没有
    LC_ALL=C comm -23 "$tmp/local" "$tmp/remote" >"$tmp/up"
    cut -d' ' -f3- "$tmp/local" | LC_ALL=C sort >"$tmp/local-paths"
    cut -d' ' -f3- "$tmp/remote" | LC_ALL=C sort >"$tmp/remote-paths"
    LC_ALL=C comm -13 "$tmp/local-paths" "$tmp/remote-paths" >"$tmp/del"

    local n_up n_del bytes
    n_up=$(wc -l <"$tmp/up" | tr -d ' ')
    n_del=$(wc -l <"$tmp/del" | tr -d ' ')
    bytes=$(awk '{s+=$2} END {printf "%.0f", s}' "$tmp/up")
    echo "贴图变了：传 ${n_up} 个（$(awk -v b="$bytes" 'BEGIN {if (b < 1048576) printf "%.0fKB", b/1024; else printf "%.1fMB", b/1048576}')），删 ${n_del} 个"

    if [ "$n_up" -gt 0 ]; then
        # 路径一行一个交给 git archive（--literal-pathspecs：文件名里的 * ? [ 不当通配符）
        local paths=()
        while IFS= read -r p; do paths+=("$p"); done < <(cut -d' ' -f3- "$tmp/up")
        git -C "$REPO_DIR" --literal-pathspecs archive --format=tar HEAD:apps/frontend/public/img -- "${paths[@]}" |
            remote "set -e; tar -x -C $ARK_ROOT/shared/img; chmod -R a+rX $ARK_ROOT/shared/img"
    fi
    if [ "$n_del" -gt 0 ]; then
        tr '\n' '\0' <"$tmp/del" | remote "cd $ARK_ROOT/shared/img && xargs -0 rm -f --"
    fi
    remote "echo $img_tree > $ARK_ROOT/shared/img/.tree"
    rm -rf "$tmp"
    echo "传好了"
}

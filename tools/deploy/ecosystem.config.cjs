// pm2 的配置：让游戏服务器在服务器上一直跑着，崩了自动重启，服务器重启以后也自动起来。照大创。
// deploy.sh 用它：pm2 startOrReload /srv/ark/current/tools/deploy/ecosystem.config.cjs
const fs = require("fs");

/**
 * 游戏服务器用哪个账号跑：服务器上有 /srv/ark/service-user 这个文件（server-setup.sh 写的，里面是 ark），
 * 而且 pm2 是 root 在跑，就让 pm2 把游戏服务器这个进程降成那个普通用户（pm2 的 uid 功能）。
 * 为什么：游戏服务器直接处理玩家发来的东西，万一被人钻了漏洞，普通用户只碰得到方舟自己的存档。
 * 没有这个文件：照旧，pm2 是谁游戏服务器就是谁。
 */
function serviceUser() {
    try {
        if (typeof process.getuid !== "function" || process.getuid() !== 0) return null;
        const name = fs.readFileSync("/srv/ark/service-user", "utf8").trim();
        return /^[a-z_][a-z0-9_-]*$/.test(name) ? name : null;
    } catch {
        return null; // 没有这个文件
    }
}
const runAs = serviceUser();

module.exports = {
    apps: [
        {
            name: "ark",
            // current 总是指向最新上传的那个版本
            cwd: "/srv/ark/current/apps/backend",
            script: "src/index.ts",
            // 和开发时一样用 tsx 直接跑 TypeScript，不用先编译
            interpreter: "node",
            interpreter_args: "--import tsx",
            env: {
                NODE_ENV: "production",
                // 只听本机：Caddy 转过来（大创是 2567）
                PORT: "2568",
            },
            // 日志每行前面加上时间（服务器时区是北京时间）
            log_date_format: "YYYY-MM-DD HH:mm:ss",
            // 内存涨到 500MB 就重启一下（估计正常 200MB 以内）
            max_memory_restart: "500M",
            // 重启时给它 5 秒把房间收尾、存档
            kill_timeout: 5000,
            ...(runAs ? { uid: runAs } : {}),
        },
    ],
};

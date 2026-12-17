// 部署以后只认本机来的请求（服务器上的 Caddy 转过来的），照大创。万一 2568 端口被直接暴露到外面也不认。

/** 是不是本机来的请求 */
export function isLocalAddress(address: string | undefined): boolean {
    return address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1";
}

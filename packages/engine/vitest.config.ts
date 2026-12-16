// 引擎测试的设置。随机走的测试（几百步、每步都查不变量和所有合法走法）比较慢，超时放宽到 30 秒。
import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
        testTimeout: 30_000,
    },
});

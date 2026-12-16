import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const src = (p: string) => fileURLToPath(new URL(`./src/${p}`, import.meta.url));

export default defineConfig({
    plugins: [react()],
    resolve: {
        alias: [
            // 从 E神仓库搬来的卡面组件（src/ender）里，原来的 "@/..." 都改成了 "@ender/..."
            { find: /^@ender\//, replacement: src("ender/") },
            // 它们用到的两样 Next.js 专用的东西，换成我们自己的小替身（src/ender/shims）
            { find: /^next\/image$/, replacement: src("ender/shims/NextImage.tsx") },
            { find: /^next-i18next$/, replacement: src("ender/shims/nextI18next.ts") },
        ],
    },
    server: { port: 3000 },
});

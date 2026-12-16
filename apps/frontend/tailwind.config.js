// Tailwind：从 E神仓库搬来的卡面组件用它写了一部分样式（src/ender）。
// 颜色、圆角照抄 E神的 tailwind.config.js（见仓库 README 的“出处”），动画和插件用不上，没抄。
/** @type {import('tailwindcss').Config} */
export default {
    darkMode: ["class"],
    content: ["./index.html", "./src/**/*.{ts,tsx}"],
    theme: {
        extend: {
            colors: {
                border: "hsl(var(--border))",
                input: "hsl(var(--input))",
                ring: "hsl(var(--ring))",
                background: "hsl(var(--background))",
                foreground: "hsl(var(--foreground))",
                primary: {
                    DEFAULT: "hsl(var(--primary))",
                    foreground: "hsl(var(--primary-foreground))",
                },
                secondary: { DEFAULT: "hsl(var(--secondary))", foreground: "hsl(var(--secondary-foreground))" },
                muted: { DEFAULT: "hsl(var(--muted))", foreground: "hsl(var(--muted-foreground))" },
                accent: { DEFAULT: "hsl(var(--accent))", foreground: "hsl(var(--accent-foreground))" },
                card: { DEFAULT: "hsl(var(--card))", foreground: "hsl(var(--card-foreground))" },
                ark: {
                    animal: "#eb8a00",
                    animalDark: "#fcbd1a",
                    sponsor: "#006999",
                    sponsorDark: "#006999",
                    conversation: "#4c7d39",
                    conversationDark: "#1e541d",
                    endgame: "#a04d35",
                    endgameDark: "#a04d35",
                },
            },
            borderRadius: {
                lg: "var(--radius)",
                md: "calc(var(--radius) - 2px)",
                sm: "calc(var(--radius) - 4px)",
            },
        },
    },
    plugins: [],
};

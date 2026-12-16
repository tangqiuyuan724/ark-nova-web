// 替身：E神的卡面组件从 next-i18next 拿 useTranslation。next-i18next 是给 Next.js 用的，
// 这里换成 react-i18next（同一套 i18next，用法一样）。文案在 src/i18n.ts 里加载。
// vite.config.ts 和 tsconfig.json 里把 "next-i18next" 指到这个文件。
export { Trans, useTranslation } from "react-i18next";

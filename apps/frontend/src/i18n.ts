// 中文文案。现在只有一份：E神查卡站的 zh-CN（src/ender/locales/zh-CN.json），卡名、能力、赞助商效果、地图规则都在里面。
// 以后我们自己的界面文案另放，不往这份里加。
import i18next from "i18next";
import { initReactI18next } from "react-i18next";

import zhCN from "./ender/locales/zh-CN.json";

void i18next.use(initReactI18next).init({
    lng: "zh-CN",
    fallbackLng: "zh-CN",
    ns: ["common"],
    defaultNS: "common",
    resources: { "zh-CN": { common: zhCN } },
    interpolation: { escapeValue: false },
    // 文案里有 "maps.name1" 这样带点的键，按层级查
    keySeparator: ".",
    // 只有一个命名空间。文案里有 "Boost: Association" 这样带冒号的键，不关掉的话冒号前面会被当成命名空间，查不到
    nsSeparator: false,
    returnNull: false,
});

export default i18next;

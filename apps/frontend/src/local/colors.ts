// 玩家颜色：珊瑚、湖蓝、向日葵、紫藤。都要在白底上看得清，也要互相分得开。
export const PLAYER_COLORS = ["#E8604F", "#2D8FCB", "#D99A06", "#8A6FD8"] as const;

export const playerColor = (seat: number) => PLAYER_COLORS[seat % PLAYER_COLORS.length];

/** 开始页默认的名字（动物园里的动物，改不改都行） */
export const DEFAULT_NAMES = ["狐獴", "考拉", "水獭", "企鹅"] as const;

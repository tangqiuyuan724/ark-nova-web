// 房间里大家都看得到的几样（Colyseus 自动同步给每个人，照大创的 schema/RoomMeta.ts）。
// 局面本身不放这里：局面按座位发（GameRoom 的 sendViews），这里只放座位、轮到谁、版本号这些公开的。
import { schema, SchemaType, t } from "@colyseus/schema";

export const PlayerMeta = schema({
    nickname: t.string().default(""),
    seat: t.uint8().default(0),
    connected: t.boolean().default(true),
    bot: t.boolean().default(false), // 电脑玩家（房主加的，随机走）
});

export type PlayerMeta = SchemaType<typeof PlayerMeta>;

/** 旁观的人：不占座位，只能看 */
export const SpectatorMeta = schema({
    nickname: t.string().default(""),
});

export type SpectatorMeta = SchemaType<typeof SpectatorMeta>;

export const RoomMeta = schema({
    players: t.map(PlayerMeta), // key = sessionId（电脑是 bot-编号）
    phase: t.string().default("waiting"), // "waiting" | "playing" | "ended"
    hostSessionId: t.string().default(""),
    /** 现在该谁做事（大家同时做决定时有好几个）；没人是空的 */
    acting: t.array("uint8"),
    version: t.uint32().default(0),
    botSpeed: t.string().default("normal"), // 电脑走得多快："slow" | "normal" | "fast"（房主开局时选）
    allowSpectate: t.boolean().default(true), // 允许旁观：房主在开局设置里选，开局以后也能改。关了只有管理员能看
    spectators: t.map(SpectatorMeta), // 旁观的人，key = sessionId
});

export type RoomMeta = SchemaType<typeof RoomMeta>;

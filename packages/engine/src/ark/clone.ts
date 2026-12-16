// 深拷贝。局面全是普通的 JSON 数据（没有类、日期、Map），用 JSON 拷最简单，也不依赖运行环境
// （structuredClone 在浏览器和 Node 里都有，但类型声明不在 ES 标准库里）。
export function clone<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * 试走一步用的拷贝：深拷贝 seat 这个玩家，待决定队列复制一份，版图浅拷贝一层（版图上的标记、开关改了不会改到原来的），
 * 其余照用原来的。只给"只改自己、往待决定里加东西、改版图上的开关"的检查用（比如试造建筑），比整个局面深拷贝快得多。
 * 版图里的数组（牌库、展示区……）还是共用的，检查里不能去改它们
 */
export function scratchFor<S extends { players: P[]; pending: unknown[]; board: object }, P>(state: S, seat: number): S {
    return { ...state, board: { ...state.board }, players: state.players.map((p, i) => (i === seat ? clone(p) : p)), pending: [...state.pending] };
}

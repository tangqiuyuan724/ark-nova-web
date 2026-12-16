// 深拷贝。局面全是普通的 JSON 数据（没有类、日期、Map），用 JSON 拷最简单，也不依赖运行环境
// （structuredClone 在浏览器和 Node 里都有，但类型声明不在 ES 标准库里）。
export function clone<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * 试走一步用的拷贝：只深拷贝 seat 这个玩家，待决定队列复制一份，其余照用原来的（不能改）。
 * 只给"只改自己、只往待决定里加东西"的检查用（比如试造建筑），比整个局面深拷贝快得多
 */
export function scratchFor<S extends { players: P[]; pending: unknown[] }, P>(state: S, seat: number): S {
    return { ...state, players: state.players.map((p, i) => (i === seat ? clone(p) : p)), pending: [...state.pending] };
}

// 深拷贝。局面全是普通的 JSON 数据（没有类、日期、Map），用 JSON 拷最简单，也不依赖运行环境
// （structuredClone 在浏览器和 Node 里都有，但类型声明不在 ES 标准库里）。
export function clone<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

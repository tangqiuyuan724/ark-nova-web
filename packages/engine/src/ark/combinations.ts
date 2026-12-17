/** 从 items 里挑 k 个的所有组合（保持原来的顺序） */
export function combinations<T>(items: readonly T[], k: number): T[][] {
    if (k === 0) return [[]];
    if (items.length < k) return [];
    const [first, ...rest] = items;
    return [...combinations(rest, k - 1).map((c) => [first, ...c]), ...combinations(rest, k)];
}

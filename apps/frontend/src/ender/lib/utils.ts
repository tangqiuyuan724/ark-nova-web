// 来自 Ender-Wiggin2019/Next-Ark-Nova-Cards 的 src/lib/utils.ts（2026-03 的版本），见仓库 README 的“出处”。
import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function toCamelCase(str: string): string {
  return str
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join('');
}

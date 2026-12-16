// 来自 Ender-Wiggin2019/Next-Ark-Nova-Cards 的 src/types/EndangeredCategory.ts（2026-03 的版本），见仓库 README 的“出处”。
import { z } from 'zod';

export enum EndangeredCategory {
  ENDANGERED = 'Endangered',
  VULNERABLE = 'Vulnerable',
  NEAR_THREATENED = 'Near Threatened',
  CRITICALLY_ENDANGERED = 'Critically Endangered',
}

export const EndangeredCategorySchema = z.enum([
  EndangeredCategory.ENDANGERED,
  EndangeredCategory.VULNERABLE,
  EndangeredCategory.NEAR_THREATENED,
  EndangeredCategory.CRITICALLY_ENDANGERED,
]);

// 来自 Ender-Wiggin2019/Next-Ark-Nova-Cards 的 src/types/CardSource.ts（2026-03 的版本），见仓库 README 的“出处”。
import { z } from 'zod';

export enum CardSource {
  BASE = 'Base',
  MARINE_WORLD = 'Marine World',
  PROMO = 'Promo',
  FAN_MADE = 'Fan Made',
  ALTERNATIVE = 'Alternative',
  BEGINNER = 'Beginner',
}

export const CardSourceSchema = z.enum([
  CardSource.BASE,
  CardSource.MARINE_WORLD,
  CardSource.PROMO,
  CardSource.FAN_MADE,
]);

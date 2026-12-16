// 来自 Ender-Wiggin2019/Next-Ark-Nova-Cards 的 src/types/Bonus.ts（2026-03 的版本），见仓库 README 的“出处”。
import { Tag } from '@ender/types/Tags';

export enum BonusType {
  // Base Game
  CONSERVATION_POINT = 'Conservation Point',
  REPUTATION = 'Reputation',
}

export interface Bonus {
  bonusType: BonusType;
  bonusRequirement?: Tag | 'release';
  bonusDesc?: string;
  bonusValue: number;
}

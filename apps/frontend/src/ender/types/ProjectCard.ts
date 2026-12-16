// 来自 Ender-Wiggin2019/Next-Ark-Nova-Cards 的 src/types/ProjectCard.ts（2026-03 的版本），见仓库 README 的“出处”。
/*
 * @Author: Ender Wiggin
 * @Date: 2026-02-22 00:14:04
 * @LastEditors: Ender Wiggin
 * @LastEditTime: 2026-02-22 00:47:33
 * @Description:
 */
import { Bonus } from '@ender/types/Bonus';
import { CardSource } from '@ender/types/CardSource';
import { Effect } from '@ender/types/Effect';
import { Tag } from '@ender/types/Tags';

export type TProjectSlotPosition = 1 | 2 | 3;
export interface ProjectSlot {
  position: TProjectSlotPosition;
  bonuses: Bonus[];
  indicator?: number;
}
export enum ProjectCategory {
  BASE = 'Base',
  NORMAL = 'Normal',
  RELEASE = 'Release',
  BREED = 'Breed',
  MARINE = 'Marine',
  FAN_MADE = 'Fan Made',
}

export interface ProjectCard {
  id: string;
  name: string;
  type: ProjectCategory;
  image?: string;
  directUseImage?: boolean;
  tag: Tag;
  slots: ProjectSlot[];
  placeBonuses: Bonus[];
  description: Effect;
  // meta data
  source: CardSource;
}

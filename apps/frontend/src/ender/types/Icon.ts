// 来自 Ender-Wiggin2019/Next-Ark-Nova-Cards 的 src/types/Icon.ts（2026-03 的版本），见仓库 README 的“出处”。
import { IconName } from '@ender/types/IconName';

export type Icon = {
  iconName: IconName | string; // user customized icon can be string
  params?: { value: string; type?: string };
  notBadge?: boolean;
  slotCubeHolder?: boolean;
};

// 来自 Ender-Wiggin2019/Next-Ark-Nova-Cards 的 src/types/SponsorCard.ts（2026-03 的版本），见仓库 README 的“出处”。
/*
 * @Author: Ender-Wiggin
 * @Date: 2023-07-06 02:31:29
 * @LastEditors: Ender-Wiggin
 * @LastEditTime: 2024-10-06 23:54:26
 * @Description:
 */
import { CardSource } from '@ender/types/CardSource';
import { Effect } from '@ender/types/Effect';
import { Tag } from '@ender/types/Tags';

// export interface CardPosition {
//     src: string;
//     x: number;
//     y: number;
// }
export interface SponsorCard {
  id: string;
  name: string;
  image?: string;
  directUseImage?: boolean;

  // upper
  strength: number; // Size;
  rock?: number;
  water?: number;
  requirements?: Tag[];
  tags: Tag[];

  // middle
  effects?: Effect[];

  // bottom
  reputation?: number;
  appeal?: number;
  conservationPoint?: number;

  // meta data
  source: CardSource;
  type?: SponsorCardType; // add this for human sponsors
}

export enum SponsorCardType {
  HUMAN = 'HUMAN',
  NORMAL = 'NORMAL',
}

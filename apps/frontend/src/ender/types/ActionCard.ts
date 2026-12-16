// 来自 Ender-Wiggin2019/Next-Ark-Nova-Cards 的 src/types/ActionCard.ts（2026-03 的版本），见仓库 README 的“出处”。
import { CardSource } from '@ender/types/CardSource';
import { EndangeredCategory } from '@ender/types/EndangeredCategory';
import { Ability } from '@ender/types/KeyWords';
import { SpecialEnclosure } from '@ender/types/SpecialEnclosure';
import { OtherTag, Tag } from '@ender/types/Tags';

export enum ActionCardType {
  ANIMAL = 'Animal',
  ASSOCIATION = 'Association',
  BUILD = 'Build',
  CARDS = 'Cards',
  SPONSORS = 'Sponsor',
}

export interface ActionCard {
  id: string;
  actionType: ActionCardType;
  latinName?: string;
  endangeredCategory?: EndangeredCategory;
  image?: string;

  // upper
  size: number; // Size;
  rock?: number;
  water?: number;
  price: number;
  requirements?: Tag[];
  tags: Tag[];
  canBeInStandardEnclosure?: boolean;
  specialEnclosures?: SpecialEnclosure[];

  // middle
  abilities?: Ability[];
  description?: string;
  reefDwellerEffect?: Ability[];
  soloEffect?: Ability[];

  // bottom
  reputation?: number;
  appeal?: number;
  conservationPoint?: number;

  // meta data
  source: CardSource;
}

export const actionToTag = (action: ActionCardType) => {
  switch (action) {
    case ActionCardType.ANIMAL: {
      return OtherTag.AnimalsI;
    }
    case ActionCardType.ASSOCIATION: {
      return OtherTag.WorkerI;
    }
    case ActionCardType.BUILD: {
      return OtherTag.BuildI;
    }
    case ActionCardType.CARDS: {
      return OtherTag.CardsI;
    }
    case ActionCardType.SPONSORS: {
      return OtherTag.SponsorsI;
    }
  }
};

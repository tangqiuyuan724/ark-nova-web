// 来自 Ender-Wiggin2019/Next-Ark-Nova-Cards 的 src/components/cards/animal_cards/BaseAnimalCard.tsx（2026-03 的版本），见仓库 README 的“出处”。
// AnimalCard.tsx

import { Sparkle } from 'lucide-react';
import Image from 'next/image';
import { useTranslation } from 'next-i18next';
import React from 'react';
import AbilityComponent from '@ender/components/abilities/Ability';
import Constriction from '@ender/components/icons/abilities/Constriction';
import Hypnosis from '@ender/components/icons/abilities/Hypnosis';
import Venom from '@ender/components/icons/abilities/Venom';
import Enclosures from '@ender/components/icons/Enclosures';
import Pilfering from '@ender/components/icons/interaction/Pilfering';
import Money from '@ender/components/icons/Money';
import ReefEffect from '@ender/components/icons/marine_world/ReefEffect';
import WaveIcon from '@ender/components/icons/marine_world/WaveIcon';
import Tag from '@ender/components/icons/Tag';
import AnimalCardWrapper from '@ender/components/wrapper/AnimalWrapper';
import { cn } from '@ender/lib/utils';

import { AnimalCard as AnimalCardType } from '@ender/types/AnimalCard';
import { CardSource } from '@ender/types/CardSource';
import { KeyWord } from '@ender/types/KeyWords';

interface AnimalCardProps {
  animal: AnimalCardType;
  // showLink: boolean;
}

export const BaseAnimalCard: React.FC<AnimalCardProps> = ({ animal }) => {
  const { t } = useTranslation('common');

  if (animal.directUseImage && animal.image) {
    return (
      <AnimalCardWrapper id={animal.id}>
        <Image
          src={animal.image}
          alt={t(animal.name)}
          width={373}
          height={497}
          className='h-full w-full rounded-md object-cover'
        />
      </AnimalCardWrapper>
    );
  }

  let dataSize = 1;
  if (animal.reputation !== undefined) dataSize += 1;
  if (animal.conservationPoint !== undefined) dataSize += 1;

  return (
    <>
      <AnimalCardWrapper id={animal.id}>
        <div className='ark-card-top'>
          {animal.image && (
            <Image
              src={animal.image}
              alt='animal Image'
              width={373}
              height={497}
              className='absolute h-3/5 rounded-md object-cover'
            />
          )}
          {/*<div className='absolute bg-blue-500 w-full h-1/2 z-0'></div>*/}
          {animal.abilities?.map((ability, index) =>
            // TODO: refactor this to use Ability component
            ability.keyword === KeyWord.CONSTRICTION ? (
              <Constriction key={index} />
            ) : ability.keyword === KeyWord.HYPNOSIS ? (
              <Hypnosis key={index} />
            ) : ability.keyword === KeyWord.VENOM ? (
              <Venom key={index} />
            ) : ability.keyword === KeyWord.PILFERING_1 ||
              ability.keyword === KeyWord.PILFERING_2 ? (
              <Pilfering key={index} />
            ) : null,
          )}
          {animal.reefDwellerEffect !== undefined &&
            animal.reefDwellerEffect.length > 0 && (
              <ReefEffect>
                <AbilityComponent
                  ability={animal.reefDwellerEffect[0]}
                  style='icon'
                />
              </ReefEffect>
            )}
          <div className='ark-card-top-left'>
            <Enclosures
              size={animal.size}
              rock={animal.rock}
              water={animal.water}
              electrical={animal.electrical}
              specialEnclosures={animal.specialEnclosures}
              canBeInStandardEnclosure={animal.canBeInStandardEnclosure}
            />
            <div className='animal-card-cost'>
              <Money value={animal.price} />
            </div>

            <div className='zoo-card-prerequisites'>
              {animal.requirements &&
                animal.requirements.map((tag, index) => (
                  <div key={index} className='zoo-card-badge'>
                    <Tag type={tag} />
                  </div>
                ))}
            </div>
          </div>
          <div className='ark-card-top-right'>
            {animal.tags.map((tag, index) => (
              <div key={index} className='zoo-card-badge'>
                <Tag type={tag} />
              </div>
            ))}
          </div>
        </div>

        <div className='ark-card-middle'>
          <div className='ark-card-number'>{animal.id}</div>
          {animal.source === CardSource.PROMO && (
            <div className='ark-card-exp'>
              <Sparkle className='opacity-30' />
            </div>
          )}
          <div className='ark-card-title-wrapper'>
            <div
              className={cn('ark-card-title pt-1', {
                'scale-90 text-xs': t(animal.name).length > 28,
              })}
            >
              {t(animal.name)}
            </div>
            <div className='ark-card-subtitle sf-hidden -mt-2'>
              {animal.latinName}
            </div>
          </div>
        </div>
        <div className='ark-card-bottom'>
          {animal.wave !== undefined && animal.wave && <WaveIcon />}
          <div className='zoo-card-bonuses' data-size={dataSize.toString()}>
            {animal.reputation !== undefined && animal.reputation > 0 && (
              <div className='zoo-card-bonus reputation'>
                {animal.reputation}
              </div>
            )}
            {animal.conservationPoint !== undefined &&
              animal.conservationPoint > 0 && (
                <div className='zoo-card-bonus conservation'>
                  {animal.conservationPoint}
                </div>
              )}
            <div className='zoo-card-bonus appeal'>{animal.appeal}</div>
          </div>
          {animal.abilities && (
            <div className='animal-ability'>
              {animal.abilities.map((ability, index) => {
                const isReefDweller =
                  animal.reefDwellerEffect !== undefined &&
                  animal.reefDwellerEffect.some(
                    (reefDwellerAbility) =>
                      reefDwellerAbility.keyword === ability.keyword,
                  );
                return (
                  <AbilityComponent
                    key={index}
                    ability={ability}
                    isReefDweller={isReefDweller}
                    style='full'
                  />
                );
              })}
            </div>
          )}
        </div>
      </AnimalCardWrapper>
    </>
  );
};

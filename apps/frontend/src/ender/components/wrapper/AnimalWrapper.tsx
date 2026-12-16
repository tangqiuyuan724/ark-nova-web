// 来自 Ender-Wiggin2019/Next-Ark-Nova-Cards 的 src/components/wrapper/AnimalWrapper.tsx（2026-03 的版本），见仓库 README 的“出处”。
import React from 'react';

import { cardNames } from '@ender/data/CardNames'; // Assuming the json file is named animalData.json

interface AnimalCardWrapperProps {
  id: string;
  children: React.ReactNode;
}

const AnimalCardWrapper: React.FC<AnimalCardWrapperProps> = ({
  id,
  children,
}) => {
  const animalName = cardNames[id];

  return (
    <div
      id={`card-${animalName}`}
      data-id={animalName}
      className='ark-card zoo-card animal-card tooltipable'
      draggable={false}
    >
      <div className='ark-card-wrapper shadow-none'>{children}</div>
    </div>
  );
};

export default AnimalCardWrapper;

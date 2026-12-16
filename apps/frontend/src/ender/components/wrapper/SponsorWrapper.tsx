// 来自 Ender-Wiggin2019/Next-Ark-Nova-Cards 的 src/components/wrapper/SponsorWrapper.tsx（2026-03 的版本），见仓库 README 的“出处”。
import React from 'react';

import { cardNames } from '@ender/data/CardNames'; // Assuming the json file is named animalData.json

interface SponsorCardWrapperProps {
  id: string;
  children: React.ReactNode;
}

const SponsorCardWrapper: React.FC<SponsorCardWrapperProps> = ({
  id,
  children,
}) => {
  const sponsorName = cardNames[id];

  return (
    <div
      id={`card-${sponsorName}`}
      data-id={sponsorName}
      className='ark-card zoo-card sponsor-card tooltipable'
    >
      <div className='ark-card-wrapper'>{children}</div>
    </div>
  );
};

export default SponsorCardWrapper;

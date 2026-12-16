// 来自 Ender-Wiggin2019/Next-Ark-Nova-Cards 的 src/components/icons/Enclosures.tsx（2026-03 的版本），见仓库 README 的“出处”。
import React from 'react';
import SpecialEnclosureComponent from '@ender/components/icons/SpecialEnclosure';
import { cn } from '@ender/lib/utils';
import { SpecialEnclosure } from '@ender/types/SpecialEnclosure';
import StandardEnclosure from './StandardEnclosure';

interface EnclosuresProps {
  size: number;
  rock?: number;
  water?: number;
  electrical?: number;
  canBeInStandardEnclosure?: boolean;
  specialEnclosures?: SpecialEnclosure[];
}

const Enclosures: React.FC<EnclosuresProps> = ({
  size,
  rock,
  water,
  electrical,
  canBeInStandardEnclosure,
  specialEnclosures,
}) => {
  const hasSpecialEnclosures =
    specialEnclosures && specialEnclosures.length > 0;
  const needWide =
    hasSpecialEnclosures ||
    (rock && rock > 0) ||
    (water && water > 0) ||
    (electrical && electrical > 0);
  const enclosureClass = cn('animal-card-enclosure-cost', {
    wide: needWide,
  });

  return (
    <div className={enclosureClass}>
      <div
        className={
          canBeInStandardEnclosure !== undefined && !canBeInStandardEnclosure
            ? 'animal-card-enclosure-forbidden'
            : 'animal-card-enclosure'
        }
      >
        <StandardEnclosure
          size={size}
          rock={rock}
          water={water}
          electrical={electrical}
          forbidden={
            canBeInStandardEnclosure !== undefined && !canBeInStandardEnclosure
          }
        />
        {hasSpecialEnclosures && (
          <SpecialEnclosureComponent specialEnclosures={specialEnclosures} />
        )}
      </div>
    </div>
  );
};

export default Enclosures;

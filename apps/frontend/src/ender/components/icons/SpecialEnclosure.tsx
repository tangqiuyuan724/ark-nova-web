// 来自 Ender-Wiggin2019/Next-Ark-Nova-Cards 的 src/components/icons/SpecialEnclosure.tsx（2026-03 的版本），见仓库 README 的“出处”。
import React from 'react';

import {
  SpecialEnclosure,
  SpecialEnclosureType,
} from '@ender/types/SpecialEnclosure';

interface SpecialEnclosureProps {
  specialEnclosures: SpecialEnclosure[];
}

const formatClassName = (type: SpecialEnclosureType): string => {
  return type.toLowerCase().split(' ').join('-');
};

const SpecialEnclosureComponent: React.FC<SpecialEnclosureProps> = ({
  specialEnclosures,
}) => {
  return (
    <>
      {specialEnclosures.map((enclosure, index) => (
        <div
          key={index}
          className={`arknova-icon icon-enclosure-special-${formatClassName(
            enclosure.type,
          )}`}
        >
          {enclosure.size}
        </div>
      ))}
    </>
  );
};

export default SpecialEnclosureComponent;

// 来自 Ender-Wiggin2019/Next-Ark-Nova-Cards 的 src/components/icons/buildings/AnimalSizeIcon.tsx（2026-03 的版本），见仓库 README 的“出处”。
import React from 'react';

import { cn } from '@ender/lib/utils';

interface valueProps {
  value: string | number;
}

const AnimalSizeIcon: React.FC<valueProps> = ({ value }) => {
  const containerClass = cn('icon-container', `icon-animal-size-${value}`);
  const iconClass = cn('arknova-icon', `icon-animal-size-${value}`);
  return (
    <div className={containerClass}>
      <div className={iconClass}>{value}</div>
    </div>
  );
};

export default AnimalSizeIcon;

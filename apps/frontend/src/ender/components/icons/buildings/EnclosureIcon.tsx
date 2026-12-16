// 来自 Ender-Wiggin2019/Next-Ark-Nova-Cards 的 src/components/icons/buildings/EnclosureIcon.tsx（2026-03 的版本），见仓库 README 的“出处”。
import React from 'react';

import { cn } from '@ender/lib/utils';

interface valueProps {
  value: string | number;
}

const EnclosureIcon: React.FC<valueProps> = ({ value }) => {
  const containerClass = cn('icon-container', `icon-enclosure-size-${value}`);
  const iconClass = cn('arknova-icon', `icon-enclosure-size-${value}`);
  return (
    <div className={containerClass}>
      <div className={iconClass}></div>
    </div>
  );
};

export default EnclosureIcon;

// 来自 Ender-Wiggin2019/Next-Ark-Nova-Cards 的 src/components/icons/buildings/EmptySizeIcon.tsx（2026-03 的版本），见仓库 README 的“出处”。
import React from 'react';

interface valueProps {
  value: string | number;
}

/* FIXME: Style issue */
const EmptySizeIcon: React.FC<valueProps> = ({ value }) => {
  return (
    <div className='icon-container icon-enclosure-regular'>
      <div className='arknova-icon icon-enclosure-regular mb-2 text-xs'>
        {value}
      </div>
    </div>
  );
};

export default EmptySizeIcon;

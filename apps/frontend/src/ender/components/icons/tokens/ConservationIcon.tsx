// 来自 Ender-Wiggin2019/Next-Ark-Nova-Cards 的 src/components/icons/tokens/ConservationIcon.tsx（2026-03 的版本），见仓库 README 的“出处”。
import React from 'react';

interface valueProps {
  value: string | number;
}

const ConservationIcon: React.FC<valueProps> = ({ value }) => {
  return (
    <div className='icon-container icon-container-conservation'>
      <div className='arknova-icon icon-conservation'>{value}</div>
    </div>
  );
};

export default ConservationIcon;

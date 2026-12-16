// 来自 Ender-Wiggin2019/Next-Ark-Nova-Cards 的 src/components/icons/tokens/AppealIcon.tsx（2026-03 的版本），见仓库 README 的“出处”。
import React from 'react';

interface valueProps {
  value: string | number;
}

const AppealIcon: React.FC<valueProps> = ({ value }) => {
  return (
    <div className='icon-container icon-container-appeal'>
      <div className='arknova-icon icon-appeal'>{value}</div>
    </div>
  );
};

export default AppealIcon;

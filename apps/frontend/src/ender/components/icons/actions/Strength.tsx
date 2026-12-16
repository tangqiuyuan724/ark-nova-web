// 来自 Ender-Wiggin2019/Next-Ark-Nova-Cards 的 src/components/icons/actions/Strength.tsx（2026-03 的版本），见仓库 README 的“出处”。
import React from 'react';

interface valueProps {
  value: string | number;
}

const Strength: React.FC<valueProps> = ({ value }) => {
  return (
    <div className='icon-container icon-container-strength'>
      <div className='arknova-icon icon-strength'>{value.toString()}</div>
    </div>
  );
};

export default Strength;

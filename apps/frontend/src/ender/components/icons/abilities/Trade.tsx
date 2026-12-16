// 来自 Ender-Wiggin2019/Next-Ark-Nova-Cards 的 src/components/icons/abilities/Trade.tsx（2026-03 的版本），见仓库 README 的“出处”。
import React from 'react';

import MoneyIcon from '@ender/components/icons/tokens/MoneyIcon';
import XToken from '@ender/components/icons/tokens/XToken';

const Trade: React.FC = () => {
  return (
    <div className='flex scale-75'>
      <XToken /> : <MoneyIcon value={5} />
    </div>
  );
};

export default Trade;

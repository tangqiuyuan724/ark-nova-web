// 来自 Ender-Wiggin2019/Next-Ark-Nova-Cards 的 src/components/icons/abilities/Boost.tsx（2026-03 的版本），见仓库 README 的“出处”。
import { ChevronLeft, ChevronRight } from 'lucide-react';
import React from 'react';

import ActionCardIcon from '@ender/components/icons/actions/ActionCardIcon';
import Strength from '@ender/components/icons/actions/Strength';

import { ActionCardType } from '@ender/types/ActionCard';

interface actionTypeProps {
  actionType?: ActionCardType;
}

const Boost: React.FC<actionTypeProps> = ({ actionType }) => {
  return (
    <div className='flex scale-50 items-center'>
      <span className='scale-75'>
        <Strength value={1} />
      </span>
      <ChevronLeft className='z-20 -ml-2 -mr-1 h-12' />
      <ActionCardIcon actionType={actionType} />
      <ChevronRight className='z-20 -ml-1 -mr-2 h-12' />
      <span className='scale-75'>
        <Strength value={5} />
      </span>
    </div>
  );
};

export default Boost;

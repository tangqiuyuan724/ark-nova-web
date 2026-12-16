// 来自 Ender-Wiggin2019/Next-Ark-Nova-Cards 的 src/components/icons/actions/ActionCardIcon.tsx（2026-03 的版本），见仓库 README 的“出处”。
import React from 'react';

import { cn } from '@ender/lib/utils';

import { ActionCardType } from '@ender/types/ActionCard';

interface actionTypeProps {
  actionType?: ActionCardType;
}

const ActionCardIcon: React.FC<actionTypeProps> = ({ actionType }) => {
  const actionClass =
    actionType === undefined
      ? 'icon-action-card'
      : 'icon-action-card-' + actionType.toLowerCase();

  return (
    <div className={cn('icon-container', actionClass)}>
      <div className={cn('arknova-icon', actionClass)}></div>
    </div>
  );
};

export default ActionCardIcon;

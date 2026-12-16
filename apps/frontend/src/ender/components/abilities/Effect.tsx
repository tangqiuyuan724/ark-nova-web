// 来自 Ender-Wiggin2019/Next-Ark-Nova-Cards 的 src/components/abilities/Effect.tsx（2026-03 的版本），见仓库 README 的“出处”。
import React from 'react';
import ParseDescription from '@ender/components/abilities/ParseDescription';
import { cn } from '@ender/lib/utils';

import { Effect } from '@ender/types/Effect';

interface EffectProps {
  effect: Effect;
  style: 'full' | 'short' | 'icon';
}

const EffectComponent: React.FC<EffectProps> = ({ effect }) => {
  const effectClass = cn(`effect-${effect.effectType.toLowerCase()}`, {
    [`text-${effect.fontSize}`]: effect.fontSize !== undefined,
  });

  const startClass = effect.start !== undefined ? 'ml-' + effect.start : '';
  const endClass = effect.end !== undefined ? 'w-' + effect.end : '';
  return (
    <>
      <div className={cn('dijitTooltipContainer', startClass, endClass)}>
        <ul className='sponsor-effects-list'>
          <li className={effectClass}>
            <ParseDescription desc={effect} />
          </li>
        </ul>
      </div>
    </>
  );
};

export default EffectComponent;

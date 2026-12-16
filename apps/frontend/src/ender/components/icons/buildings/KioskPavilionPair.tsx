// 来自 Ender-Wiggin2019/Next-Ark-Nova-Cards 的 src/components/icons/buildings/KioskPavilionPair.tsx（2026-03 的版本），见仓库 README 的“出处”。
import React from 'react';

import Kiosk from '@ender/components/icons/buildings/Kiosk';
import Pavilion from '@ender/components/icons/buildings/Pavilion';

const KioskPavilionPair: React.FC = () => {
  return (
    <div className='flex items-start '>
      <div className='-ml-6 -mr-7 -mt-4 scale-[0.5]'>
        <Kiosk />
      </div>
      <div className='text-md flex items-center'>+</div>
      <div className='-ml-7 -mr-6 mt-4 scale-[0.5]'>
        <Pavilion />
      </div>
    </div>
  );
};

export default KioskPavilionPair;

// 来自 Ender-Wiggin2019/Next-Ark-Nova-Cards 的 src/components/icons/Money.tsx（2026-03 的版本），见仓库 README 的“出处”。
import React from 'react';

interface MoneyProps {
  value: number;
}

const Money: React.FC<MoneyProps> = ({ value }) => {
  return <div className='arknova-icon icon-money original-cost'>{value}</div>;
};

export default Money;

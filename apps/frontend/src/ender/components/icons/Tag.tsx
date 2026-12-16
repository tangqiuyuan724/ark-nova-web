// 来自 Ender-Wiggin2019/Next-Ark-Nova-Cards 的 src/components/icons/Tag.tsx（2026-03 的版本），见仓库 README 的“出处”。
import React from 'react';

import { AnimalTag, ContinentTag, OtherTag, Tag } from '@ender/types/Tags';

interface TagProps {
  type: Tag;
}

// key is the same as the css class name
// biome-ignore lint/suspicious/noExplicitAny: <>
const getKeyByValue = (enumObject: any, value: string): string => {
  for (const enumMember in enumObject) {
    if (enumObject[enumMember] === value) {
      return enumMember;
    }
  }
  return '';
};

const formatDataType = (tag: Tag): string => {
  // The keys are combined enum objects
  const keys = { ...AnimalTag, ...ContinentTag, ...OtherTag };

  return getKeyByValue(keys, tag);
};

const TagComponent: React.FC<TagProps> = ({ type }) => {
  const dataType = formatDataType(type);
  // special render rules
  if (dataType === 'Reputation_3') {
    return (
      <div className='badge-icon' data-type='Reputation'>
        3
      </div>
    );
  } else {
    return <div className='badge-icon' data-type={dataType}></div>;
  }
};

export default TagComponent;

// 来自 Ender-Wiggin2019/Next-Ark-Nova-Cards 的 src/components/icons/tokens/TagIcon.tsx（2026-03 的版本），见仓库 README 的“出处”。
import React from 'react';

import { cn } from '@ender/lib/utils';

import { AnimalTag, ContinentTag, OtherTag, Tag } from '@ender/types/Tags';

interface TagProps {
  type: Tag;
  notBadge?: boolean;
  slotCubeHolder?: boolean;
}

// biome-ignore lint/suspicious/noExplicitAny: <>
const getKeyByValue = (enumObject: any, value: string): string => {
  for (const enumMember in enumObject) {
    if (enumObject[enumMember] === value) {
      return enumMember;
    }
  }
  return '';
};

const notBadgeList: Tag[] = [
  OtherTag.ANIMAL_SIZE_4,
  OtherTag.ANIMAL_SIZE_2,
  OtherTag.ALL_ANIMALS,
  OtherTag.ALL_CONTINENTS,
];
const otherTagList: Tag[] = [OtherTag.ALL_ANIMALS, OtherTag.ALL_CONTINENTS];
const formatDataType = (tag: Tag): string => {
  // The keys are combined enum objects
  const keys = { ...AnimalTag, ...ContinentTag, ...OtherTag };

  return getKeyByValue(keys, tag);
};

/**
 * TagIcon component
 * @param type
 * @param notBadge
 * @param slotCubeHolder
 * @constructor
 */
const TagIcon: React.FC<TagProps> = ({ type, notBadge, slotCubeHolder }) => {
  if (!notBadge && notBadgeList.includes(type)) {
    notBadge = true;
  }
  const otherTag = otherTagList.includes(type);
  if (slotCubeHolder) {
    return (
      // <div className={`icon-container icon-container-${formatDataType(type)}`}>
      <div
        className={cn('project-card-slot-cube-holder badge-icon')}
        data-type={otherTag ? type : formatDataType(type)}
      ></div>
      // </div>
    );
  } else if (notBadge) {
    // not badge, can be a normal card
    // console.log('')
    return (
      <div className={`icon-container icon-container-${type}`}>
        <div className={`arknova-icon icon-${type}`}></div>
      </div>
    );
  } else {
    return (
      <div className={`icon-container icon-container-${formatDataType(type)}`}>
        <div
          className={cn('arknova-icon badge-icon')}
          data-type={formatDataType(type)}
        ></div>
      </div>
    );
  }
};

export default TagIcon;

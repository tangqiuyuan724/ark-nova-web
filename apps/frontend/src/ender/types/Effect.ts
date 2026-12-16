// 来自 Ender-Wiggin2019/Next-Ark-Nova-Cards 的 src/types/Effect.ts（2026-03 的版本），见仓库 README 的“出处”。
export enum EffectType {
  // Base Game
  PASSIVE = 'passive',
  IMMEDIATE = 'immediate',
  INCOME = 'income',
  ENDGAME = 'endgame',
  CONSERVATION = 'conservation', // use for project card
}

export interface Effect {
  effectType: EffectType;
  effectDesc: string;

  // front end logic
  display?: boolean;
  fontSize?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl' | '5xl';
  start?: number;
  end?: number;
}

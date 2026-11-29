import type { WarningKind } from '../api/types';

export type Effect = 'skull' | 'bang' | 'wilt' | 'ghost' | 'eyes';

const EFFECT_BY_KIND: Record<WarningKind, Effect> = {
  pet_toxic: 'skull',
  pet_unlisted: 'bang',
  scorch: 'wilt',
  sulk: 'ghost',
  possum: 'eyes',
  crowding: 'bang',
};

/** Maps a Warning_Kind to its Effect. Pure and total. */
export function warningToEffect(kind: WarningKind): Effect {
  return EFFECT_BY_KIND[kind];
}

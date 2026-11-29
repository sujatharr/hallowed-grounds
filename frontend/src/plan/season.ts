export type Season = 'summer' | 'winter';
export type SeasonAction = { type: 'toggle' } | { type: 'set'; season: Season } | { type: 'design_changed' };

export const INITIAL_SEASON: Season = 'summer';

/** Pure reducer: toggle flips, set forces a value, design_changed always resets to 'summer'. */
export function seasonReducer(current: Season, action: SeasonAction): Season {
  switch (action.type) {
    case 'toggle':
      return current === 'summer' ? 'winter' : 'summer';
    case 'set':
      return action.season === 'winter' ? 'winter' : 'summer';
    case 'design_changed':
      return INITIAL_SEASON;
    default:
      return current === 'winter' ? 'winter' : 'summer';
  }
}

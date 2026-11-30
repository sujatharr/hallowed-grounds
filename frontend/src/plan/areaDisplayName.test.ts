// Feature: designer-polish. **Validates: Requirements 8.2, 8.3, 8.4**
import { describe, expect, it } from 'vitest';
import { areaDisplayName } from './areaDisplayName';

describe('areaDisplayName', () => {
  it('shows the three examples exactly', () => {
    expect(areaDisplayName('front_yard')).toBe('Front yard');
    expect(areaDisplayName('side_south')).toBe('Side (south)');
    expect(areaDisplayName('backyard_west')).toBe('Backyard (west)');
  });

  it('puts a trailing compass word in brackets after at least one other word', () => {
    expect(areaDisplayName('side_north')).toBe('Side (north)');
    expect(areaDisplayName('garden_east')).toBe('Garden (east)');
    expect(areaDisplayName('side_north_east')).toBe('Side (north east)');
    expect(areaDisplayName('front_yard_south_west')).toBe('Front yard (south west)');
  });

  it('does not bracket a name that is only a compass word', () => {
    expect(areaDisplayName('north')).toBe('North');
    expect(areaDisplayName('north_east')).toBe('North east');
  });

  it('only replaces underscores and capitalises the first letter when there is no direction word', () => {
    expect(areaDisplayName('rear_lawn')).toBe('Rear lawn');
    expect(areaDisplayName('Rear lawn')).toBe('Rear lawn');
    expect(areaDisplayName('pool')).toBe('Pool');
    expect(areaDisplayName('side_path_area')).toBe('Side path area');
  });

  it('keeps the other letters as they are', () => {
    expect(areaDisplayName('BBQ_area')).toBe('BBQ area');
  });

  it('returns an empty string for an empty name and ignores stray underscores', () => {
    expect(areaDisplayName('')).toBe('');
    expect(areaDisplayName('_side__south_')).toBe('Side (south)');
  });
});

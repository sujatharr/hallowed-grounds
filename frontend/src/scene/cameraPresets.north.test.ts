// Feature: designer-polish, Property 3: Hero view stays north
// **Validates: Requirement 1.8**
import { describe, expect, it } from 'vitest';
import { heroView } from './cameraPresets';

const BOX = { minX: 0, minY: 0, maxX: 20, maxY: 32 };

describe('heroView puts the camera on the north side (Property 3)', () => {
  it('northAngle 90 (north is the page-right): camera at scene +x, z about 0', () => {
    const pose = heroView(BOX, 90);
    expect(pose.position.x).toBeGreaterThan(5);
    expect(Math.abs(pose.position.z)).toBeLessThan(1e-6);
    expect(pose.position.y).toBeGreaterThan(0);
  });

  it('northAngle 0 (north is the page-top): camera at scene -z, x about 0', () => {
    const pose = heroView(BOX, 0);
    expect(pose.position.z).toBeLessThan(-5);
    expect(Math.abs(pose.position.x)).toBeLessThan(1e-6);
  });

  it('northAngle 180 (north is the page-bottom): camera at scene +z', () => {
    expect(heroView(BOX, 180).position.z).toBeGreaterThan(5);
  });

  it('northAngle 270 (north is the page-left): camera at scene -x', () => {
    expect(heroView(BOX, 270).position.x).toBeLessThan(-5);
  });
});

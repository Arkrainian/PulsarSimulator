import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { computeMagneticAxis } from "../../src/simulation/MagneticField";
import { physicsToThreeJS } from "../../src/utils/constants";

/**
 * Verifies that the rigid-body transform hierarchy described in the
 * rendering spec (magneticFrameGroup.rotation.z = -alpha, nested inside
 * starSpinGroup.rotation.y = +phi) reproduces exactly the same world
 * vector as physicsToThreeJS(computeMagneticAxis(alpha, phi)), for the
 * magnetic axis direction (0, 1, 0) expressed in the magneticFrameGroup's
 * local frame.
 */
function worldMagneticAxisFromHierarchy(alphaRad: number, phiRad: number): THREE.Vector3 {
  const starSpinGroup = new THREE.Group();
  const magneticFrameGroup = new THREE.Group();
  starSpinGroup.add(magneticFrameGroup);

  starSpinGroup.rotation.y = phiRad;
  magneticFrameGroup.rotation.z = -alphaRad;

  starSpinGroup.updateMatrixWorld(true);

  const localAxis = new THREE.Vector3(0, 1, 0);
  return magneticFrameGroup.localToWorld(localAxis.clone());
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("rigid-body transform hierarchy matches physicsToThreeJS(computeMagneticAxis)", () => {
  it("matches exactly for a known case (alpha=45deg, phi=30deg)", () => {
    const alpha = Math.PI / 4;
    const phi = Math.PI / 6;

    const hierarchyResult = worldMagneticAxisFromHierarchy(alpha, phi);
    const [ex, ey, ez] = physicsToThreeJS(computeMagneticAxis(alpha, phi));

    expect(hierarchyResult.x).toBeCloseTo(ex, 12);
    expect(hierarchyResult.y).toBeCloseTo(ey, 12);
    expect(hierarchyResult.z).toBeCloseTo(ez, 12);
  });

  it("matches to within 1e-12 across random (alpha, phi) pairs", () => {
    const rng = mulberry32(42);
    for (let i = 0; i < 200; i++) {
      const alpha = rng() * Math.PI;
      const phi = rng() * 2 * Math.PI;

      const hierarchyResult = worldMagneticAxisFromHierarchy(alpha, phi);
      const [ex, ey, ez] = physicsToThreeJS(computeMagneticAxis(alpha, phi));

      expect(Math.abs(hierarchyResult.x - ex)).toBeLessThan(1e-12);
      expect(Math.abs(hierarchyResult.y - ey)).toBeLessThan(1e-12);
      expect(Math.abs(hierarchyResult.z - ez)).toBeLessThan(1e-12);
    }
  });
});

import { describe, expect, it } from "vitest";
import {
  C,
  DEG_TO_RAD,
  G,
  MU_0,
  RAD_TO_DEG,
  add,
  cross,
  dot,
  norm,
  normalize,
  physicsToThreeJS,
  scale,
  sub,
} from "../../src/utils/constants";

describe("physical constants", () => {
  it("has exact CODATA/SI values", () => {
    expect(G).toBeCloseTo(6.6743e-11, 15);
    expect(C).toBe(299792458);
    expect(MU_0).toBeCloseTo(4 * Math.PI * 1e-7, 15);
  });

  it("degree/radian conversions round-trip", () => {
    expect(90 * DEG_TO_RAD).toBeCloseTo(Math.PI / 2, 12);
    expect((Math.PI / 2) * RAD_TO_DEG).toBeCloseTo(90, 12);
  });
});

describe("Vec3 math helpers", () => {
  it("add/sub/scale/dot/cross are dimensionally consistent", () => {
    const a = { x: 1, y: 2, z: 3 };
    const b = { x: 4, y: 5, z: 6 };

    expect(add(a, b)).toEqual({ x: 5, y: 7, z: 9 });
    expect(sub(b, a)).toEqual({ x: 3, y: 3, z: 3 });
    expect(scale(a, 2)).toEqual({ x: 2, y: 4, z: 6 });
    expect(dot(a, b)).toBe(32);
    expect(cross(a, b)).toEqual({ x: -3, y: 6, z: -3 });
  });

  it("norm/normalize produce unit vectors", () => {
    const v = { x: 3, y: 4, z: 0 };
    expect(norm(v)).toBeCloseTo(5, 12);
    const n = normalize(v);
    expect(norm(n)).toBeCloseTo(1, 12);
  });
});

describe("physicsToThreeJS coordinate mapping", () => {
  it("maps +Z (physics spin axis) to +Y (three.js up)", () => {
    const [x, y, z] = physicsToThreeJS({ x: 0, y: 0, z: 1 });
    expect([x, y, z]).toEqual([0, 1, 0]);
  });

  it("is right-handed with determinant +1", () => {
    // Columns of the mapping matrix for basis vectors e_x, e_y, e_z.
    const mx = physicsToThreeJS({ x: 1, y: 0, z: 0 });
    const my = physicsToThreeJS({ x: 0, y: 1, z: 0 });
    const mz = physicsToThreeJS({ x: 0, y: 0, z: 1 });

    const det =
      mx[0] * (my[1] * mz[2] - my[2] * mz[1]) -
      mx[1] * (my[0] * mz[2] - my[2] * mz[0]) +
      mx[2] * (my[0] * mz[1] - my[1] * mz[0]);

    expect(det).toBeCloseTo(1, 12);
  });
});

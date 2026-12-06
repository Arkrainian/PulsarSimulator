/**
 * CODATA 2018/2022 & IAU 2015 SI physical constants used throughout the
 * physics engine. All values are exact to the precision shown by the
 * respective standard (G, h, k_B, sigma_SB are CODATA 2018; c, mu_0 are
 * exact by SI definition since the 2019 redefinition).
 */

/** Newtonian gravitational constant, m^3 kg^-1 s^-2 (CODATA 2018) */
export const G = 6.6743e-11;

/** Speed of light in vacuum, m/s (exact, SI definition) */
export const C = 299792458;

/** Vacuum magnetic permeability, N/A^2 (exact pre-2019 value, still standard reference) */
export const MU_0 = 4 * Math.PI * 1e-7;

/** Planck constant, J*s (exact, SI definition) */
export const H_PLANCK = 6.62607015e-34;

/** Boltzmann constant, J/K (exact, SI definition) */
export const K_BOLTZMANN = 1.380649e-23;

/** Stefan-Boltzmann constant, W m^-2 K^-4 (CODATA 2018) */
export const SIGMA_SB = 5.670374419e-8;

/** Wien's displacement law constant b, m*K (CODATA 2018) */
export const WIEN_B = 2.897771955e-3;

/** Solar mass, kg (IAU 2015 nominal value) */
export const M_SUN = 1.98847e30;

/** Nuclear saturation density, kg/m^3 */
export const RHO_NUCLEAR = 2.8e17;

/** Parsec, m (IAU exact definition) */
export const PARSEC = 3.085677581491367e16;

/** Julian light year, m */
export const LIGHT_YEAR = 9.4607304725808e15;

/** Tesla to Gauss conversion factor */
export const TESLA_TO_GAUSS = 1e4;

/** Degrees to radians conversion factor */
export const DEG_TO_RAD = Math.PI / 180;

/** Radians to degrees conversion factor */
export const RAD_TO_DEG = 180 / Math.PI;

/** Plain 3-component vector in SI physics coordinates (right-handed, +Z = spin axis by convention). */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export function vec3(x: number, y: number, z: number): Vec3 {
  return { x, y, z };
}

export function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scale(a: Vec3, s: number): Vec3 {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}

export function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function norm(a: Vec3): number {
  return Math.sqrt(dot(a, a));
}

export function normalize(a: Vec3): Vec3 {
  const n = norm(a);
  if (n === 0) return { x: 0, y: 0, z: 0 };
  return scale(a, 1 / n);
}

/**
 * Maps physics SI coordinates (right-handed, +Z = spin/rotation axis) to the
 * Three.js scene coordinate convention (right-handed, +Y = "up"). This
 * mapping (x, z, -y) has determinant +1, so it preserves handedness and
 * does not mirror the scene.
 */
export function physicsToThreeJS(v: Vec3): [number, number, number] {
  return [v.x, v.z, -v.y || 0];
}

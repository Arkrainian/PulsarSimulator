/**
 * Schwarzschild (non-rotating) spacetime baseline for gravitational light
 * bending around a neutron star. This module is an explicit approximation:
 * it ignores frame-dragging and quadrupole effects from stellar rotation
 * (see RotationModel.dimensionlessKerrSpin / oblatenessEstimate for
 * quantitative disclosure of how large those omitted corrections are).
 */

export interface Point2D {
  x: number;
  y: number;
}

/** Critical impact parameter for photon capture: b_crit = (3*sqrt(3)/2) * r_s. */
export function criticalImpactParameterM(rSchwarzschildM: number): number {
  return ((3 * Math.sqrt(3)) / 2) * rSchwarzschildM;
}

/** Impact parameter of a photon emitted from the stellar surface at local angle thetaEmit. */
export function surfaceImpactParameterM(
  radiusM: number,
  rSchwarzschildM: number,
  thetaEmitRad: number,
): number {
  return (radiusM / Math.sqrt(1 - rSchwarzschildM / radiusM)) * Math.sin(thetaEmitRad);
}

export interface BeloborodovResult {
  cosThetaEmit: number;
  visible: boolean;
}

/**
 * Beloborodov (2002, ApJ 566, L85) approximate light-bending relation,
 * mapping the observer's viewing angle psi (measured from the star's
 * center) to the local photon emission angle theta_emit at the surface:
 * 1 - cos(theta_emit) = (1 - cos(psi)) * (1 - C), where C is the stellar
 * compactness r_s/R.
 */
export function beloborodovEmissionCos(cosPsi: number, compactness: number): BeloborodovResult {
  const cosThetaEmit = 1 - (1 - cosPsi) * (1 - compactness);
  return { cosThetaEmit, visible: cosThetaEmit >= 0 };
}

/**
 * Maximum observer angle psi (from the star's center) at which any part of
 * the surface is still visible due to light bending. For C >= 0.5, light
 * bending is strong enough that more than half the star is visible and
 * the formula saturates at pi (the entire surface is visible).
 */
export function beloborodovMaxVisibleAngleRad(compactness: number): number {
  if (compactness >= 0.5) return Math.PI;
  return Math.acos(-compactness / (1 - compactness));
}

/** Flamm's paraboloid embedding height z(r) for the Schwarzschild spatial slice. */
export function flammParaboloidZ(r: number, rSchwarzschildM: number): number {
  if (r < rSchwarzschildM) return NaN;
  return 2 * Math.sqrt(rSchwarzschildM * (r - rSchwarzschildM));
}

type GeodesicState = [u: number, du: number];

function geodesicDerivative(state: GeodesicState, Mg: number): GeodesicState {
  const [u, du] = state;
  return [du, -u + 3 * Mg * u * u];
}

function rk4Step(state: GeodesicState, dphi: number, Mg: number): GeodesicState {
  const k1 = geodesicDerivative(state, Mg);
  const s2: GeodesicState = [state[0] + (dphi / 2) * k1[0], state[1] + (dphi / 2) * k1[1]];
  const k2 = geodesicDerivative(s2, Mg);
  const s3: GeodesicState = [state[0] + (dphi / 2) * k2[0], state[1] + (dphi / 2) * k2[1]];
  const k3 = geodesicDerivative(s3, Mg);
  const s4: GeodesicState = [state[0] + dphi * k3[0], state[1] + dphi * k3[1]];
  const k4 = geodesicDerivative(s4, Mg);
  return [
    state[0] + (dphi / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]),
    state[1] + (dphi / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]),
  ];
}

export interface SurfaceGeodesicResult {
  points: Point2D[];
  psiInfRad: number;
  deflectionAngleRad: number;
  escaped: boolean;
}

/**
 * RK4 integration of the Schwarzschild null-geodesic equation for a photon
 * emitted from the stellar surface (r=R, local angle thetaEmitRad from the
 * outward radial normal). Uses u=1/r and the equation
 * d^2u/dphi^2 + u = 3*M_g*u^2 with M_g = r_s/2.
 */
export function integrateSchwarzschildNullGeodesicSurface(
  radiusM: number,
  rSchwarzschildM: number,
  thetaEmitRad: number,
  maxR: number,
  stepPhi: number,
): SurfaceGeodesicResult {
  // Radial ray: no deflection, handled analytically to avoid tan(0) division.
  if (thetaEmitRad < 1e-4) {
    return {
      points: [
        { x: radiusM, y: 0 },
        { x: maxR, y: 0 },
      ],
      psiInfRad: 0,
      deflectionAngleRad: 0,
      escaped: true,
    };
  }

  const Mg = rSchwarzschildM / 2;
  const u0 = 1 / radiusM;
  const nearTangent = Math.abs(thetaEmitRad - Math.PI / 2) < 1e-6;
  const du0 = nearTangent
    ? 0
    : -Math.sqrt(1 - rSchwarzschildM / radiusM) / (radiusM * Math.tan(thetaEmitRad));

  let state: GeodesicState = [u0, du0];
  let phi = 0;
  const uEscape = 1 / maxR;
  const uCapture = 1 / rSchwarzschildM;
  const maxSteps = 2_000_000;

  const points: Point2D[] = [{ x: radiusM, y: 0 }];

  let escaped = false;
  for (let i = 0; i < maxSteps; i++) {
    state = rk4Step(state, stepPhi, Mg);
    phi += stepPhi;
    const [u] = state;

    if (!Number.isFinite(u) || u <= uEscape) {
      escaped = true;
      break;
    }
    if (u >= uCapture) {
      escaped = false;
      break;
    }

    const r = 1 / u;
    points.push({ x: r * Math.cos(phi), y: r * Math.sin(phi) });

    // Photon sphere capture guard: if it circles indefinitely without
    // escaping or plunging, bail out as captured rather than looping forever.
    if (phi > 100 * Math.PI) {
      escaped = false;
      break;
    }
  }

  return {
    points,
    psiInfRad: phi,
    deflectionAngleRad: phi - thetaEmitRad,
    escaped,
  };
}

export interface FlybyRayResult {
  points: Point2D[];
  deflectionAngleRad: number;
  escaped: boolean;
}

/**
 * RK4 integration of an incoming photon from far away (impact parameter
 * b > b_crit), returning the total gravitational deflection angle for
 * comparison against the Einstein weak-field formula 4GM/(b*c^2) = 2*r_s/b.
 */
export function integrateSchwarzschildFlybyRay(
  b: number,
  rSchwarzschildM: number,
  startR: number,
  maxSteps: number,
  stepPhi: number,
): FlybyRayResult {
  const Mg = rSchwarzschildM / 2;

  const u0 = 1 / startR;
  const phi0 = Math.asin(Math.min(1, b / startR));
  let state: GeodesicState = [Math.sin(phi0) / b, Math.cos(phi0) / b];
  let phi = phi0;

  const points: Point2D[] = [];
  const pushPoint = () => {
    const r = 1 / state[0];
    points.push({ x: r * Math.cos(phi), y: r * Math.sin(phi) });
  };
  pushPoint();

  let passedPeriapsis = false;
  let escaped = false;
  // Exact (interpolated) phi at which u returns to u0 after periapsis, used for the
  // deflection angle so the result is not biased by the discrete RK4 step size at exit.
  let exactExitPhi = phi;

  for (let i = 0; i < maxSteps; i++) {
    const uPrev = state[0];
    const phiPrev = phi;
    state = rk4Step(state, stepPhi, Mg);
    phi += stepPhi;
    const [u, du] = state;

    if (!Number.isFinite(u) || u <= 0) {
      escaped = true;
      exactExitPhi = phi;
      break;
    }
    if (u >= 1 / rSchwarzschildM) {
      escaped = false;
      exactExitPhi = phi;
      break;
    }

    pushPoint();

    if (!passedPeriapsis && du < 0) {
      passedPeriapsis = true;
    }
    if (passedPeriapsis && u <= u0) {
      // Linear interpolation between (uPrev, phiPrev) and (u, phi) for the exact
      // crossing point u = u0, avoiding O(stepPhi) bias from discrete step overshoot.
      const frac = (uPrev - u0) / (uPrev - u);
      exactExitPhi = phiPrev + frac * (phi - phiPrev);
      escaped = true;
      break;
    }
  }

  const deflectionAngleRad = exactExitPhi + phi0 - Math.PI;

  return { points, deflectionAngleRad, escaped };
}

export interface LensingRay {
  thetaEmitRad: number;
  result: SurfaceGeodesicResult;
}

/**
 * Generates a fan of bent photon trajectories from the stellar surface for
 * 3D rendering of gravitational lensing, spanning emission angles from a
 * radial ray out to the Beloborodov maximum visible angle.
 */
export function computeGravitationalLensingRays(
  radiusM: number,
  rSchwarzschildM: number,
  rayCount: number,
): LensingRay[] {
  const maxR = 30 * rSchwarzschildM;
  const stepPhi = 0.001;
  const maxTheta = Math.PI / 2 - 1e-3;

  const rays: LensingRay[] = [];
  for (let i = 0; i < rayCount; i++) {
    const thetaEmitRad = (maxTheta * i) / Math.max(1, rayCount - 1);
    const result = integrateSchwarzschildNullGeodesicSurface(
      radiusM,
      rSchwarzschildM,
      thetaEmitRad,
      maxR,
      stepPhi,
    );
    rays.push({ thetaEmitRad, result });
  }
  return rays;
}

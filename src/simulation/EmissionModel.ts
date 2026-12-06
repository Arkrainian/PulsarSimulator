export type WavelengthMode = "radio" | "xray" | "thermal" | "composite";
export type BeamProfileType = "gaussian" | "core-cone";

export interface BeamProfileParams {
  type: BeamProfileType;
  /** Half-width at half-maximum (HWHM) of the beam, in radians. */
  hwhmRad: number;
  /** Fraction of total intensity attributed to the core component (core-cone only). Default 0.6. */
  coreWeight?: number;
  /** Width of the conal ring relative to the core sigma (core-cone only). Default 0.3. */
  coneWidthFactor?: number;
}

function gaussianIntensity(psiRad: number, sigmaRad: number): number {
  return Math.exp(-(psiRad * psiRad) / (2 * sigmaRad * sigmaRad));
}

/**
 * Converts a Gaussian beam's HWHM (half-width at half-maximum) to the
 * standard deviation sigma, following I(psi) = exp(-psi^2 / (2 sigma^2)):
 * at psi = HWHM, I = 0.5, giving sigma = HWHM / sqrt(2 ln 2).
 */
export function hwhmToSigma(hwhmRad: number): number {
  return hwhmRad / Math.sqrt(2 * Math.LN2);
}

/**
 * Evaluates the normalized (peak = 1) beam intensity at angular offset
 * `psiRad` from the beam center. The 'gaussian' type is a single Gaussian
 * with the strict HWHM convention above. The 'core-cone' type blends a
 * core Gaussian with a conal ring at rho_cone = 0.85 * HWHM to model
 * double-peaked (interpulse-like) radio profiles.
 */
export function beamIntensity(psiRad: number, params: BeamProfileParams): number {
  const sigma = hwhmToSigma(params.hwhmRad);

  if (params.type === "gaussian") {
    return gaussianIntensity(psiRad, sigma);
  }

  const coreWeight = params.coreWeight ?? 0.6;
  const coneRho = 0.85 * params.hwhmRad;
  const coneSigma = sigma * (params.coneWidthFactor ?? 0.3);

  const core = gaussianIntensity(psiRad, sigma);
  const cone = gaussianIntensity(Math.abs(psiRad) - coneRho, coneSigma);

  return coreWeight * core + (1 - coreWeight) * cone;
}

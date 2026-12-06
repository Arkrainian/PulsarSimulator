import { C, LIGHT_YEAR, M_SUN, PARSEC, TESLA_TO_GAUSS } from "./constants";

export type UnitSystem = "SI" | "ASTRO" | "CGS";

export function solarMassesToKg(mSun: number): number {
  return mSun * M_SUN;
}

export function kgToSolarMasses(kg: number): number {
  return kg / M_SUN;
}

export function kmToMeters(km: number): number {
  return km * 1000;
}

export function metersToKm(m: number): number {
  return m / 1000;
}

export function gaussToTesla(gauss: number): number {
  return gauss / TESLA_TO_GAUSS;
}

export function teslaToGauss(tesla: number): number {
  return tesla * TESLA_TO_GAUSS;
}

export function parsecsToMeters(pc: number): number {
  return pc * PARSEC;
}

export function metersToParsecs(m: number): number {
  return m / PARSEC;
}

export function lightYearsToMeters(ly: number): number {
  return ly * LIGHT_YEAR;
}

export function metersToLightYears(m: number): number {
  return m / LIGHT_YEAR;
}

/** Formats a number in scientific notation with the given number of significant digits. */
export function formatScientific(value: number, sigFigs = 4): string {
  if (!Number.isFinite(value)) return String(value);
  if (value === 0) return "0";
  return value.toExponential(Math.max(0, sigFigs - 1));
}

export interface UnitFormatOptions {
  sigFigs?: number;
}

/**
 * Formats a physical quantity according to a chosen presentation unit
 * system. `kind` selects which quantity-specific astro/CGS unit applies;
 * SI values are always in base SI units (m, kg, T, s).
 */
export function formatWithUnitSystem(
  value: number,
  kind: "mass" | "length" | "magneticField" | "time",
  unitSystem: UnitSystem,
  options: UnitFormatOptions = {},
): string {
  const sigFigs = options.sigFigs ?? 4;

  if (unitSystem === "SI") {
    const unit = kind === "mass" ? "kg" : kind === "length" ? "m" : kind === "magneticField" ? "T" : "s";
    return `${formatScientific(value, sigFigs)} ${unit}`;
  }

  if (unitSystem === "ASTRO") {
    switch (kind) {
      case "mass":
        return `${formatScientific(kgToSolarMasses(value), sigFigs)} M_sun`;
      case "length":
        return `${formatScientific(metersToKm(value), sigFigs)} km`;
      case "magneticField":
        return `${formatScientific(teslaToGauss(value), sigFigs)} G`;
      case "time":
        return `${formatScientific(value, sigFigs)} s`;
    }
  }

  // CGS
  switch (kind) {
    case "mass":
      return `${formatScientific(value * 1000, sigFigs)} g`;
    case "length":
      return `${formatScientific(value * 100, sigFigs)} cm`;
    case "magneticField":
      return `${formatScientific(teslaToGauss(value), sigFigs)} G`;
    case "time":
      return `${formatScientific(value, sigFigs)} s`;
  }
}

/** Re-exported for convenience when formatting speeds as fractions of c. */
export function metersPerSecondToBeta(v: number): number {
  return v / C;
}

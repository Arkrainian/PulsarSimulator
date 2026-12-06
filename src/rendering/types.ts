import type { WavelengthMode } from "../simulation/EmissionModel";

export type CameraPresetId =
  | "overview"
  | "surface"
  | "polar"
  | "equatorial"
  | "observer"
  | "relativity"
  | "magnetosphere";

export interface VisualOptions {
  showMagneticField: boolean;
  showBeams: boolean;
  showRotationAxis: boolean;
  showMagneticAxis: boolean;
  showObserver: boolean;
  showCoordinateAxes: boolean;
  showDistanceRings: boolean;
  showSurfaceGrid: boolean;
  showSpacetimeGrid: boolean;
  showPhotonGeodesics: boolean;
  showLightCylinder: boolean;
  showAnnotations: boolean;
  /** When true (and relativity is enabled), tints the rendered surface temperature by the gravitational redshift. */
  showRedshiftTint: boolean;
  /** Density multiplier for dipole field-line shells/azimuths, 1..3. */
  fieldLineDensity: number;
  cameraPreset: CameraPresetId;
}

export const DEFAULT_VISUAL_OPTIONS: VisualOptions = {
  showMagneticField: true,
  showBeams: true,
  showRotationAxis: true,
  showMagneticAxis: true,
  showObserver: true,
  showCoordinateAxes: false,
  showDistanceRings: true,
  showSurfaceGrid: false,
  showSpacetimeGrid: false,
  showPhotonGeodesics: false,
  showLightCylinder: true,
  showAnnotations: true,
  showRedshiftTint: true,
  fieldLineDensity: 2,
  cameraPreset: "overview",
};

/** Visual scene scale: a 12 km neutron star renders with radius 1.0 scene unit. */
export const SCENE_RADIUS_REFERENCE_M = 12000;

export function sceneRadiusFromPhysicalRadius(radiusM: number): number {
  return radiusM / SCENE_RADIUS_REFERENCE_M;
}

export type { WavelengthMode };

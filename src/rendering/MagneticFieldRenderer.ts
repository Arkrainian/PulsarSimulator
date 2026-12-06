import * as THREE from "three";
import { SCENE_RADIUS_REFERENCE_M } from "./types";

/** Converts a meter-scale point in the dipole frame (+Z = magnetic pole) to
 * scene units in a local frame where +Y = magnetic pole. */
function toSceneSpace(x: number, y: number, z: number): THREE.Vector3 {
  const s = 1 / SCENE_RADIUS_REFERENCE_M;
  return new THREE.Vector3(x * s, z * s, y * s);
}

/** Exact dipole field-line curve r = r_max * sin^2(theta) from theta0 to pi - theta0, around +Z. */
function dipoleCurvePoints(rMaxM: number, azimuthRad: number, pointsPerLine = 64): THREE.Vector3[] {
  const theta0 = 0.02;
  const points: THREE.Vector3[] = [];
  for (let i = 0; i <= pointsPerLine; i++) {
    const theta = theta0 + ((Math.PI - 2 * theta0) * i) / pointsPerLine;
    const r = rMaxM * Math.sin(theta) ** 2;
    const sinTheta = Math.sin(theta);
    const cosTheta = Math.cos(theta);
    points.push(
      toSceneSpace(r * sinTheta * Math.cos(azimuthRad), r * sinTheta * Math.sin(azimuthRad), r * cosTheta),
    );
  }
  return points;
}

/** Open polar-cap dipole trajectory from the pole outward, clipped to a maximum display radius. */
function openFieldLinePoints(
  rMaxM: number,
  azimuthRad: number,
  clipRadiusM: number,
  sign: 1 | -1,
  pointsPerLine = 48,
): THREE.Vector3[] {
  const points: THREE.Vector3[] = [];
  for (let i = 0; i <= pointsPerLine; i++) {
    const theta = (Math.PI / 2) * (i / pointsPerLine);
    const r = rMaxM * Math.sin(theta) ** 2;
    if (r > clipRadiusM) break;
    const sinTheta = Math.sin(theta);
    const cosTheta = Math.cos(theta) * sign;
    points.push(
      toSceneSpace(r * sinTheta * Math.cos(azimuthRad), r * sinTheta * Math.sin(azimuthRad), r * cosTheta),
    );
  }
  return points;
}

const CLOSED_SHELL_RMAX_FACTORS = [1.9, 2.9, 4.2, 5.6];

export interface MagneticFieldRendererParams {
  radiusM: number;
  lightCylinderRadiusM: number;
  fieldLineDensity: number;
  showMagneticField: boolean;
  showMagneticAxis: boolean;
}

/**
 * Renders symmetric closed+open dipole field lines and the magnetic axis
 * shaft with N/S pole arrows. Lives inside magneticFrameGroup, where local
 * +Y is the magnetic axis. The light-cylinder indicator lives in
 * ReferenceGuidesRenderer, aligned with the rotation axis instead -- see
 * item 4 physics-accuracy fix.
 */
export class MagneticFieldRenderer {
  readonly group: THREE.Group;
  private fieldLinesGroup: THREE.Group;
  private axisShaft: THREE.Mesh;
  private poleConePlus: THREE.Mesh;
  private poleConeMinus: THREE.Mesh;

  private lastRadiusM = -1;
  private lastLightCylinderM = -1;
  private lastDensity = -1;

  constructor() {
    this.group = new THREE.Group();
    this.group.name = "MagneticFieldRenderer";

    this.fieldLinesGroup = new THREE.Group();
    this.fieldLinesGroup.name = "DipoleFieldLines";
    this.group.add(this.fieldLinesGroup);

    const shaftGeometry = new THREE.CylinderGeometry(0.015, 0.015, 1, 8);
    const shaftMaterial = new THREE.MeshBasicMaterial({ color: 0xffe9a8 });
    this.axisShaft = new THREE.Mesh(shaftGeometry, shaftMaterial);
    this.axisShaft.name = "MagneticAxisShaft";
    this.group.add(this.axisShaft);

    const coneGeometry = new THREE.ConeGeometry(0.045, 0.14, 12);
    this.poleConePlus = new THREE.Mesh(coneGeometry, new THREE.MeshBasicMaterial({ color: 0xffd36b }));
    this.poleConePlus.name = "MagneticPolePlus";
    this.group.add(this.poleConePlus);

    this.poleConeMinus = new THREE.Mesh(coneGeometry, new THREE.MeshBasicMaterial({ color: 0x6bb7ff }));
    this.poleConeMinus.name = "MagneticPoleMinus";
    this.poleConeMinus.rotation.x = Math.PI;
    this.group.add(this.poleConeMinus);
  }

  private rebuildFieldLines(radiusM: number, lightCylinderRadiusM: number, fieldLineDensity: number): void {
    this.disposeFieldLines();

    const closedMaterial = new THREE.LineBasicMaterial({
      color: 0x4ea8ff,
      transparent: true,
      opacity: 0.4,
    });
    const openMaterial = new THREE.LineBasicMaterial({
      color: 0x7ef3d4,
      transparent: true,
      opacity: 0.55,
    });

    // 3-4 symmetric closed dipole shells across 8 + 4*density evenly spaced
    // azimuths covering the full 0..2*pi, 100% symmetric north-south and
    // azimuthally.
    const azimuthCount = 8 + 4 * fieldLineDensity;
    for (const factor of CLOSED_SHELL_RMAX_FACTORS) {
      const rMax = radiusM * factor;
      for (let a = 0; a < azimuthCount; a++) {
        const azimuthRad = (2 * Math.PI * a) / azimuthCount;
        const points = dipoleCurvePoints(rMax, azimuthRad);
        const geometry = new THREE.BufferGeometry().setFromPoints(points);
        const mesh = new THREE.Line(geometry, closedMaterial);
        mesh.name = "ClosedFieldLine";
        this.fieldLinesGroup.add(mesh);
      }
    }

    // 10-16 open polar-cap field lines flaring from BOTH poles, clipped at
    // 5.2 * sceneRadius (expressed in meters here).
    const openLineCount = 12;
    const openRMax = Math.max(lightCylinderRadiusM, 18 * radiusM);
    const clipRadiusM = 5.2 * radiusM;
    for (let a = 0; a < openLineCount; a++) {
      const azimuthRad = (2 * Math.PI * a) / openLineCount;
      for (const sign of [1, -1] as const) {
        const points = openFieldLinePoints(openRMax, azimuthRad, clipRadiusM, sign);
        if (points.length < 2) continue;
        const geometry = new THREE.BufferGeometry().setFromPoints(points);
        const mesh = new THREE.Line(geometry, openMaterial);
        mesh.name = "OpenFieldLine";
        this.fieldLinesGroup.add(mesh);
      }
    }

    this.lastRadiusM = radiusM;
    this.lastLightCylinderM = lightCylinderRadiusM;
    this.lastDensity = fieldLineDensity;
  }

  private disposeFieldLines(): void {
    for (const child of this.fieldLinesGroup.children) {
      const line = child as THREE.Line;
      line.geometry.dispose();
      (line.material as THREE.Material).dispose();
    }
    this.fieldLinesGroup.clear();
  }

  update(params: MagneticFieldRendererParams): void {
    const scale = 1 / SCENE_RADIUS_REFERENCE_M;

    const geometryParamsChanged =
      params.radiusM !== this.lastRadiusM ||
      params.lightCylinderRadiusM !== this.lastLightCylinderM ||
      params.fieldLineDensity !== this.lastDensity;

    if (geometryParamsChanged) {
      this.rebuildFieldLines(params.radiusM, params.lightCylinderRadiusM, params.fieldLineDensity);
    }

    this.fieldLinesGroup.visible = params.showMagneticField;

    // Symmetric magnetic axis: shaft spans -shaftLength to +shaftLength,
    // gold N-pole arrow at +shaftLength, sapphire S-pole arrow at
    // -shaftLength. showMagneticAxis genuinely hides/shows the whole axis.
    const radiusScene = params.radiusM * scale;
    const shaftLength = radiusScene * 2.6;
    this.axisShaft.scale.set(1, shaftLength * 2, 1);
    this.axisShaft.position.set(0, 0, 0);
    this.poleConePlus.position.set(0, shaftLength, 0);
    this.poleConeMinus.position.set(0, -shaftLength, 0);

    this.axisShaft.visible = params.showMagneticAxis;
    this.poleConePlus.visible = params.showMagneticAxis;
    this.poleConeMinus.visible = params.showMagneticAxis;
  }

  dispose(): void {
    this.disposeFieldLines();
    this.axisShaft.geometry.dispose();
    (this.axisShaft.material as THREE.Material).dispose();
    this.poleConePlus.geometry.dispose();
    (this.poleConePlus.material as THREE.Material).dispose();
    (this.poleConeMinus.material as THREE.Material).dispose();
  }
}

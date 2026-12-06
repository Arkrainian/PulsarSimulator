import * as THREE from "three";
import { generateDipoleFieldLines, type DipoleFieldLine } from "../simulation/MagneticField";
import { SCENE_RADIUS_REFERENCE_M } from "./types";

/** Converts a meter-scale point in the dipole frame (+Z = magnetic pole) to
 * scene units in a local frame where +Y = magnetic pole. */
function toSceneSpace(x: number, y: number, z: number): THREE.Vector3 {
  const s = 1 / SCENE_RADIUS_REFERENCE_M;
  return new THREE.Vector3(x * s, z * s, y * s);
}

const MAX_DISPLAY_LIGHT_CYLINDER_UNITS = 12;

export interface MagneticFieldRendererParams {
  radiusM: number;
  lightCylinderRadiusM: number;
  fieldLineDensity: number;
  showMagneticField: boolean;
  showLightCylinder: boolean;
}

/**
 * Renders dipole field lines, open field-line flares, the light-cylinder
 * indicator, and the magnetic axis shaft. Lives inside magneticFrameGroup,
 * where local +Y is the magnetic axis.
 */
export class MagneticFieldRenderer {
  readonly group: THREE.Group;
  private fieldLinesGroup: THREE.Group;
  private lightCylinderRing: THREE.Line;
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

    const ringGeometry = new THREE.BufferGeometry();
    const ringMaterial = new THREE.LineBasicMaterial({
      color: 0x88ccff,
      transparent: true,
      opacity: 0.35,
    });
    this.lightCylinderRing = new THREE.Line(ringGeometry, ringMaterial);
    this.lightCylinderRing.name = "LightCylinderRing";
    this.group.add(this.lightCylinderRing);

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

    const shells = 2 + Math.round(fieldLineDensity * 1.5);
    const azimuthCount = 4 + Math.round(fieldLineDensity * 4);
    const lines: DipoleFieldLine[] = generateDipoleFieldLines(
      radiusM,
      Math.max(lightCylinderRadiusM, radiusM * 6),
      shells,
      azimuthCount,
    );

    const closedMaterial = new THREE.LineBasicMaterial({
      color: 0x6fb8ff,
      transparent: true,
      opacity: 0.45,
    });
    const openMaterial = new THREE.LineBasicMaterial({
      color: 0xd6ff8a,
      transparent: true,
      opacity: 0.75,
    });

    for (const line of lines) {
      const points = line.points.map((p) => toSceneSpace(p.x, p.y, p.z));
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      const material = line.classification === "closed" ? closedMaterial : openMaterial;
      const mesh = new THREE.Line(geometry, material);
      mesh.name = line.classification === "closed" ? "ClosedFieldLine" : "OpenFieldLine";
      this.fieldLinesGroup.add(mesh);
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

    const lightCylinderSceneUnits = params.lightCylinderRadiusM * scale;
    const displayRadius = Math.min(lightCylinderSceneUnits, MAX_DISPLAY_LIGHT_CYLINDER_UNITS);
    const ringPoints: THREE.Vector3[] = [];
    const segments = 96;
    for (let i = 0; i <= segments; i++) {
      const theta = (2 * Math.PI * i) / segments;
      ringPoints.push(new THREE.Vector3(displayRadius * Math.cos(theta), 0, displayRadius * Math.sin(theta)));
    }
    this.lightCylinderRing.geometry.dispose();
    this.lightCylinderRing.geometry = new THREE.BufferGeometry().setFromPoints(ringPoints);
    this.lightCylinderRing.visible = params.showLightCylinder;
    (this.lightCylinderRing.material as THREE.LineBasicMaterial).opacity =
      lightCylinderSceneUnits > MAX_DISPLAY_LIGHT_CYLINDER_UNITS ? 0.6 : 0.3;

    const radiusScene = params.radiusM * scale;
    const shaftLength = radiusScene * 2.6;
    this.axisShaft.scale.set(1, shaftLength, 1);
    this.axisShaft.position.set(0, shaftLength / 2, 0);
    this.poleConePlus.position.set(0, shaftLength, 0);
    this.poleConeMinus.position.set(0, -shaftLength * 0.02, 0);
  }

  dispose(): void {
    this.disposeFieldLines();
    this.lightCylinderRing.geometry.dispose();
    (this.lightCylinderRing.material as THREE.Material).dispose();
    this.axisShaft.geometry.dispose();
    (this.axisShaft.material as THREE.Material).dispose();
    this.poleConePlus.geometry.dispose();
    (this.poleConePlus.material as THREE.Material).dispose();
    (this.poleConeMinus.material as THREE.Material).dispose();
  }
}

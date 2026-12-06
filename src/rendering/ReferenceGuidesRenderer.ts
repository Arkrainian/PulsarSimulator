import * as THREE from "three";
import { SCENE_RADIUS_REFERENCE_M } from "./types";

const STARFIELD_COUNT = 3500;
const STARFIELD_RADIUS = 200;
const OBSERVER_DISTANCE_SCENE_UNITS = 7.2;
const MAX_DISPLAY_LIGHT_CYLINDER_UNITS = 12;

function buildArcPoints(a: THREE.Vector3, b: THREE.Vector3, radius: number, segments = 48): THREE.Vector3[] {
  const unitA = a.clone().normalize();
  const unitB = b.clone().normalize();
  const angle = unitA.angleTo(unitB);
  if (angle < 1e-6) return [unitA.clone().multiplyScalar(radius), unitB.clone().multiplyScalar(radius)];

  const axis = new THREE.Vector3().crossVectors(unitA, unitB).normalize();
  if (axis.lengthSq() < 1e-6) {
    axis.set(1, 0, 0);
  }

  const points: THREE.Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = (angle * i) / segments;
    const quat = new THREE.Quaternion().setFromAxisAngle(axis, t);
    points.push(unitA.clone().applyQuaternion(quat).multiplyScalar(radius));
  }
  return points;
}

function temperatureStarColor(rng: () => number): THREE.Color {
  // Rough blue-white-orange-red stellar color distribution weighted toward
  // cooler, more common stars.
  const r = rng();
  if (r < 0.1) return new THREE.Color(0.65, 0.75, 1.0);
  if (r < 0.35) return new THREE.Color(0.85, 0.9, 1.0);
  if (r < 0.65) return new THREE.Color(1.0, 0.98, 0.92);
  if (r < 0.85) return new THREE.Color(1.0, 0.82, 0.6);
  return new THREE.Color(1.0, 0.6, 0.45);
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

export interface ReferenceGuidesParams {
  sceneRadius: number;
  alphaRad: number;
  zetaRad: number;
  phiObsRad: number;
  observerDirection3D: THREE.Vector3;
  pulseIntensity: number;
  lightCylinderRadiusM: number;
  showRotationAxis: boolean;
  showMagneticAxis: boolean;
  showObserver: boolean;
  showCoordinateAxes: boolean;
  showDistanceRings: boolean;
  showLightCylinder: boolean;
}

/**
 * World-space scientific reference guides: spin-axis indicator, alpha/zeta
 * angle arcs, the virtual observer assembly, coordinate-axes triad,
 * distance rings, and the deep-space starfield backdrop.
 */
export class ReferenceGuidesRenderer {
  readonly group: THREE.Group;

  private spinAxisShaft: THREE.Mesh;
  private equatorialDisk: THREE.Mesh;
  private alphaArc: THREE.Line;
  private zetaArc: THREE.Line;
  private observerAssembly: THREE.Group;
  private observerDish: THREE.Mesh;
  private observerPulseRing: THREE.Mesh;
  private observerLineOfSight: THREE.Line;
  private axesTriad: THREE.Group;
  private distanceRingsGroup: THREE.Group;
  private lightCylinderRing: THREE.Line;
  private starfield: THREE.Points;

  private lastLightCylinderRadiusM = -1;

  constructor() {
    this.group = new THREE.Group();
    this.group.name = "ReferenceGuidesRenderer";

    const shaftGeometry = new THREE.CylinderGeometry(0.01, 0.01, 1, 6);
    this.spinAxisShaft = new THREE.Mesh(shaftGeometry, new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.spinAxisShaft.name = "SpinAxisShaft";
    this.group.add(this.spinAxisShaft);

    const diskGeometry = new THREE.RingGeometry(1, 1.01, 64);
    this.equatorialDisk = new THREE.Mesh(
      diskGeometry,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, side: THREE.DoubleSide }),
    );
    this.equatorialDisk.name = "EquatorialDisk";
    this.equatorialDisk.rotation.x = Math.PI / 2;
    this.group.add(this.equatorialDisk);

    this.alphaArc = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0xffd36b, transparent: true, opacity: 0.8 }),
    );
    this.alphaArc.name = "AlphaArc";
    this.group.add(this.alphaArc);

    this.zetaArc = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0x6bffb0, transparent: true, opacity: 0.8 }),
    );
    this.zetaArc.name = "ZetaArc";
    this.group.add(this.zetaArc);

    this.observerAssembly = new THREE.Group();
    this.observerAssembly.name = "ObserverAssembly";
    const dishGeometry = new THREE.ConeGeometry(0.22, 0.4, 16, 1, true);
    this.observerDish = new THREE.Mesh(
      dishGeometry,
      new THREE.MeshStandardMaterial({ color: 0xcfe8ff, metalness: 0.4, roughness: 0.35, side: THREE.DoubleSide }),
    );
    this.observerDish.name = "ObserverDish";
    this.observerDish.rotation.x = Math.PI / 2;
    this.observerAssembly.add(this.observerDish);

    const ringGeometry = new THREE.RingGeometry(0.24, 0.3, 32);
    this.observerPulseRing = new THREE.Mesh(
      ringGeometry,
      new THREE.MeshBasicMaterial({ color: 0x6bffe0, transparent: true, opacity: 0.5, side: THREE.DoubleSide }),
    );
    this.observerPulseRing.name = "ObserverPulseRing";
    this.observerAssembly.add(this.observerPulseRing);
    this.group.add(this.observerAssembly);

    this.observerLineOfSight = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineDashedMaterial({ color: 0x6bffe0, dashSize: 0.12, gapSize: 0.08, transparent: true, opacity: 0.5 }),
    );
    this.observerLineOfSight.name = "ObserverLineOfSight";
    this.group.add(this.observerLineOfSight);

    this.axesTriad = new THREE.Group();
    this.axesTriad.name = "CoordinateAxesTriad";
    const axisDefs: Array<[THREE.Vector3, number]> = [
      [new THREE.Vector3(1, 0, 0), 0xff5a5a],
      [new THREE.Vector3(0, 0, -1), 0x5aff6b],
      [new THREE.Vector3(0, 1, 0), 0x5a9fff],
    ];
    for (const [dir, color] of axisDefs) {
      const arrow = new THREE.ArrowHelper(dir, new THREE.Vector3(0, 0, 0), 3, color, 0.15, 0.08);
      this.axesTriad.add(arrow);
    }
    this.group.add(this.axesTriad);

    this.distanceRingsGroup = new THREE.Group();
    this.distanceRingsGroup.name = "DistanceRings";
    this.group.add(this.distanceRingsGroup);

    // Light cylinder R_LC = c/omega lives strictly on the rotation axis
    // (+Y here), never tilted by the magnetic inclination alpha.
    this.lightCylinderRing = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0x88ccff, transparent: true, opacity: 0.35 }),
    );
    this.lightCylinderRing.name = "LightCylinderRing";
    this.group.add(this.lightCylinderRing);

    this.starfield = this.buildStarfield();
    this.group.add(this.starfield);
  }

  private buildStarfield(): THREE.Points {
    const rng = mulberry32(1337);
    const positions = new Float32Array(STARFIELD_COUNT * 3);
    const colors = new Float32Array(STARFIELD_COUNT * 3);

    for (let i = 0; i < STARFIELD_COUNT; i++) {
      const u = rng();
      const v = rng();
      const theta = 2 * Math.PI * u;
      let phi = Math.acos(2 * v - 1);
      // Bias toward a thin galactic band for subtle structure.
      if (rng() < 0.55) {
        phi = Math.PI / 2 + (phi - Math.PI / 2) * 0.25;
      }
      const r = STARFIELD_RADIUS * (0.75 + 0.25 * rng());

      const x = r * Math.sin(phi) * Math.cos(theta);
      const y = r * Math.cos(phi);
      const z = r * Math.sin(phi) * Math.sin(theta);

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      const color = temperatureStarColor(rng);
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));

    const material = new THREE.PointsMaterial({
      size: 0.6,
      vertexColors: true,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.9,
    });

    const points = new THREE.Points(geometry, material);
    points.name = "Starfield";
    return points;
  }

  update(params: ReferenceGuidesParams): void {
    const R = params.sceneRadius;

    this.spinAxisShaft.visible = params.showRotationAxis;
    this.equatorialDisk.visible = params.showRotationAxis;
    const shaftLength = R * 3.2;
    this.spinAxisShaft.scale.set(R * 0.6, shaftLength, R * 0.6);
    this.spinAxisShaft.position.set(0, 0, 0);
    this.equatorialDisk.scale.setScalar(R * 1.4);

    this.alphaArc.visible = params.showMagneticAxis;
    const spinAxis = new THREE.Vector3(0, 1, 0);
    const magneticAxisRef = new THREE.Vector3(Math.sin(params.alphaRad), Math.cos(params.alphaRad), 0);
    const alphaArcPoints = buildArcPoints(spinAxis, magneticAxisRef, R * 1.8);
    this.alphaArc.geometry.dispose();
    this.alphaArc.geometry = new THREE.BufferGeometry().setFromPoints(alphaArcPoints);

    this.zetaArc.visible = params.showObserver;
    const observerDirNorm = params.observerDirection3D.clone().normalize();
    const zetaArcPoints = buildArcPoints(spinAxis, observerDirNorm, R * 2.1);
    this.zetaArc.geometry.dispose();
    this.zetaArc.geometry = new THREE.BufferGeometry().setFromPoints(zetaArcPoints);

    this.observerAssembly.visible = params.showObserver;
    this.observerLineOfSight.visible = params.showObserver;
    const observerPos = observerDirNorm.clone().multiplyScalar(OBSERVER_DISTANCE_SCENE_UNITS);
    this.observerAssembly.position.copy(observerPos);
    this.observerDish.lookAt(0, 0, 0);
    this.observerDish.rotateX(Math.PI / 2);

    const pulseScale = 1 + 0.6 * Math.max(0, Math.min(1, params.pulseIntensity));
    this.observerPulseRing.scale.setScalar(pulseScale);
    (this.observerPulseRing.material as THREE.MeshBasicMaterial).opacity =
      0.25 + 0.65 * Math.max(0, Math.min(1, params.pulseIntensity));

    this.observerLineOfSight.geometry.dispose();
    this.observerLineOfSight.geometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      observerPos,
    ]);
    this.observerLineOfSight.computeLineDistances();

    this.axesTriad.visible = params.showCoordinateAxes;

    // Rebuild the light cylinder geometry only when its radius changes --
    // never allocate/dispose every frame.
    if (params.lightCylinderRadiusM !== this.lastLightCylinderRadiusM) {
      const lightCylinderSceneUnits = params.lightCylinderRadiusM / SCENE_RADIUS_REFERENCE_M;
      const displayRadius = Math.min(lightCylinderSceneUnits, MAX_DISPLAY_LIGHT_CYLINDER_UNITS);
      const ringPoints: THREE.Vector3[] = [];
      const segments = 96;
      for (let i = 0; i <= segments; i++) {
        const theta = (2 * Math.PI * i) / segments;
        ringPoints.push(new THREE.Vector3(displayRadius * Math.cos(theta), 0, displayRadius * Math.sin(theta)));
      }
      this.lightCylinderRing.geometry.dispose();
      this.lightCylinderRing.geometry = new THREE.BufferGeometry().setFromPoints(ringPoints);
      (this.lightCylinderRing.material as THREE.LineBasicMaterial).opacity =
        lightCylinderSceneUnits > MAX_DISPLAY_LIGHT_CYLINDER_UNITS ? 0.6 : 0.3;
      this.lastLightCylinderRadiusM = params.lightCylinderRadiusM;
    }
    this.lightCylinderRing.visible = params.showLightCylinder;

    this.distanceRingsGroup.visible = params.showDistanceRings;
    if (this.distanceRingsGroup.children.length === 0) {
      const multiples = [2, 4, 6];
      for (const m of multiples) {
        const ring = new THREE.Line(
          new THREE.BufferGeometry(),
          new THREE.LineBasicMaterial({ color: 0x4a6b8a, transparent: true, opacity: 0.35 }),
        );
        ring.name = `DistanceRing_${m}R`;
        this.distanceRingsGroup.add(ring);
      }
    }
    const multiples = [2, 4, 6];
    this.distanceRingsGroup.children.forEach((child, idx) => {
      const ring = child as THREE.Line;
      const radius = R * (multiples[idx] ?? 2);
      const points: THREE.Vector3[] = [];
      const segments = 96;
      for (let i = 0; i <= segments; i++) {
        const theta = (2 * Math.PI * i) / segments;
        points.push(new THREE.Vector3(radius * Math.cos(theta), 0, radius * Math.sin(theta)));
      }
      ring.geometry.dispose();
      ring.geometry = new THREE.BufferGeometry().setFromPoints(points);
    });
  }

  dispose(): void {
    this.spinAxisShaft.geometry.dispose();
    (this.spinAxisShaft.material as THREE.Material).dispose();
    this.equatorialDisk.geometry.dispose();
    (this.equatorialDisk.material as THREE.Material).dispose();
    this.alphaArc.geometry.dispose();
    (this.alphaArc.material as THREE.Material).dispose();
    this.zetaArc.geometry.dispose();
    (this.zetaArc.material as THREE.Material).dispose();
    this.observerDish.geometry.dispose();
    (this.observerDish.material as THREE.Material).dispose();
    this.observerPulseRing.geometry.dispose();
    (this.observerPulseRing.material as THREE.Material).dispose();
    this.observerLineOfSight.geometry.dispose();
    (this.observerLineOfSight.material as THREE.Material).dispose();
    for (const child of this.distanceRingsGroup.children) {
      const line = child as THREE.Line;
      line.geometry.dispose();
      (line.material as THREE.Material).dispose();
    }
    this.starfield.geometry.dispose();
    (this.starfield.material as THREE.Material).dispose();
    this.lightCylinderRing.geometry.dispose();
    (this.lightCylinderRing.material as THREE.Material).dispose();
  }
}

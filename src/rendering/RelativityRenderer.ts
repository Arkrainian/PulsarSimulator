import * as THREE from "three";
import {
  flammParaboloidZ,
  computeGravitationalLensingRays,
  integrateSchwarzschildFlybyRay,
  criticalImpactParameterM,
} from "../simulation/Relativity";
import { SCENE_RADIUS_REFERENCE_M } from "./types";

const SCALE = 1 / SCENE_RADIUS_REFERENCE_M;

/** Warm amber-gold near the Schwarzschild well, through cool violet-indigo, to near-black/transparent at the rim. */
function paraboloidColorForRadiusNorm(radiusNorm: number): THREE.Color {
  const amberGold = new THREE.Color(0xffc24a);
  const violetIndigo = new THREE.Color(0x4a3a8a);
  const nearBlack = new THREE.Color(0x050814);
  const t = Math.min(1, Math.max(0, radiusNorm));
  if (t < 0.5) {
    return amberGold.clone().lerp(violetIndigo, t / 0.5);
  }
  return violetIndigo.clone().lerp(nearBlack, (t - 0.5) / 0.5);
}

export interface RelativityRendererParams {
  massKg: number;
  radiusM: number;
  schwarzschildRadiusM: number;
  observerDirection3D: THREE.Vector3;
  relativityEnabled: boolean;
  showSpacetimeGrid: boolean;
  showPhotonGeodesics: boolean;
}

/**
 * World-space relativistic visualizations: Flamm's paraboloid embedding
 * grid, RK4-integrated bent photon geodesics, and the Schwarzschild/photon
 * sphere reference surfaces. Recomputes geometry only when M, R, or
 * observer orientation change.
 */
export class RelativityRenderer {
  readonly group: THREE.Group;
  private paraboloidLines: THREE.LineSegments;
  private geodesicGroup: THREE.Group;
  private schwarzschildSphere: THREE.Mesh;
  private photonSphereRing: THREE.LineSegments;

  private lastRadiusM = -1;
  private lastSchwarzschildM = -1;
  private lastObserverDir = new THREE.Vector3(NaN, NaN, NaN);

  constructor() {
    this.group = new THREE.Group();
    this.group.name = "RelativityRenderer";

    const paraboloidMaterial = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
    });
    this.paraboloidLines = new THREE.LineSegments(new THREE.BufferGeometry(), paraboloidMaterial);
    this.paraboloidLines.name = "FlammParaboloid";
    this.group.add(this.paraboloidLines);

    this.geodesicGroup = new THREE.Group();
    this.geodesicGroup.name = "PhotonGeodesics";
    this.group.add(this.geodesicGroup);

    const sphereMaterial = new THREE.MeshBasicMaterial({
      color: 0x1a0a2e,
      transparent: true,
      opacity: 0.55,
    });
    this.schwarzschildSphere = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), sphereMaterial);
    this.schwarzschildSphere.name = "SchwarzschildSphere";
    this.group.add(this.schwarzschildSphere);

    const ringMaterial = new THREE.LineDashedMaterial({
      color: 0xbf7bff,
      dashSize: 0.05,
      gapSize: 0.04,
      transparent: true,
      opacity: 0.8,
    });
    this.photonSphereRing = new THREE.LineSegments(new THREE.BufferGeometry(), ringMaterial);
    this.photonSphereRing.name = "PhotonSphereRing";
    this.group.add(this.photonSphereRing);
  }

  /**
   * Clean non-triangulated Flamm's paraboloid: concentric radial rings plus
   * radial meridian spokes, built purely from THREE.LineSegments so no
   * diagonal triangle edges are ever visible.
   */
  private rebuildParaboloid(radiusM: number, rSchwarzschildM: number): void {
    const ringCount = 22;
    const spokeCount = 36;
    const outerR = radiusM * 9.5;

    const positions: number[] = [];
    const colors: number[] = [];

    const ringRadii: number[] = [];
    const ringHeights: number[] = [];
    for (let i = 0; i < ringCount; i++) {
      const r = radiusM + ((outerR - radiusM) * i) / (ringCount - 1);
      const z = flammParaboloidZ(Math.max(r, rSchwarzschildM), rSchwarzschildM);
      const height = Number.isFinite(z) ? -z * SCALE : 0;
      ringRadii.push(r);
      ringHeights.push(height);
    }

    const pointAt = (ringIdx: number, angularIdx: number, angularSteps: number): [number, number, number] => {
      const r = ringRadii[ringIdx]!;
      const theta = (2 * Math.PI * angularIdx) / angularSteps;
      return [r * SCALE * Math.cos(theta), ringHeights[ringIdx]!, r * SCALE * Math.sin(theta)];
    };

    const pushSegment = (a: [number, number, number], b: [number, number, number], radiusNorm: number): void => {
      const color = paraboloidColorForRadiusNorm(radiusNorm);
      positions.push(...a, ...b);
      colors.push(color.r, color.g, color.b, color.r, color.g, color.b);
    };

    const ringSegments = 72;
    for (let i = 0; i < ringCount; i++) {
      const radiusNorm = i / (ringCount - 1);
      for (let j = 0; j < ringSegments; j++) {
        const a = pointAt(i, j, ringSegments);
        const b = pointAt(i, j + 1, ringSegments);
        pushSegment(a, b, radiusNorm);
      }
    }

    for (let s = 0; s < spokeCount; s++) {
      for (let i = 0; i < ringCount - 1; i++) {
        const a = pointAt(i, s, spokeCount);
        const b = pointAt(i + 1, s, spokeCount);
        pushSegment(a, b, (i + 0.5) / (ringCount - 1));
      }
    }

    this.paraboloidLines.geometry.dispose();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    this.paraboloidLines.geometry = geometry;
  }

  private rebuildGeodesics(radiusM: number, rSchwarzschildM: number, observerDirection3D: THREE.Vector3): void {
    for (const child of this.geodesicGroup.children) {
      const line = child as THREE.Line;
      line.geometry.dispose();
      (line.material as THREE.Material).dispose();
    }
    this.geodesicGroup.clear();

    // Plane spanned by world +X and the observer's projected direction; a
    // simplified "star-observer plane" for the surface-emission ray fan.
    const basisA = new THREE.Vector3(1, 0, 0);
    const basisB = new THREE.Vector3(observerDirection3D.x, 0, observerDirection3D.z).normalize();
    if (!Number.isFinite(basisB.length()) || basisB.lengthSq() < 1e-6) {
      basisB.set(0, 0, 1);
    }

    // Elevated slightly above the Flamm grid so the crisp golden-amber
    // geodesics are unmistakable against it.
    const GEODESIC_LIFT = 0.015;
    const lift = (p: THREE.Vector3): THREE.Vector3 => p.clone().add(new THREE.Vector3(0, GEODESIC_LIFT, 0));

    const bentMaterial = new THREE.LineBasicMaterial({ color: 0xffc857, transparent: true, opacity: 0.95 });
    const flatMaterial = new THREE.LineDashedMaterial({
      color: 0x64748b,
      dashSize: 0.08,
      gapSize: 0.06,
      transparent: true,
      opacity: 0.35,
    });

    const lensingRays = computeGravitationalLensingRays(radiusM, rSchwarzschildM, 10);
    for (const ray of lensingRays) {
      const points = ray.result.points.map((p) =>
        lift(new THREE.Vector3().addScaledVector(basisA, p.x * SCALE).addScaledVector(basisB, p.y * SCALE)),
      );
      if (points.length < 2) continue;
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      const line = new THREE.Line(geometry, bentMaterial);
      line.name = "BentGeodesic";
      this.geodesicGroup.add(line);

      const flatGeometry = new THREE.BufferGeometry().setFromPoints([
        points[0] as THREE.Vector3,
        points[points.length - 1] as THREE.Vector3,
      ]);
      const flatLine = new THREE.Line(flatGeometry, flatMaterial);
      flatLine.computeLineDistances();
      flatLine.name = "FlatReferenceLine";
      this.geodesicGroup.add(flatLine);
    }

    const bCrit = criticalImpactParameterM(rSchwarzschildM);
    const flybyImpactParams = [1.2, 1.6, 2.2, 3.2].map((f) => f * bCrit);
    const startR = radiusM * 40;
    for (const b of flybyImpactParams) {
      const flyby = integrateSchwarzschildFlybyRay(b, rSchwarzschildM, startR, 200_000, 0.0005);
      if (flyby.points.length < 2) continue;
      const points = flyby.points.map((p) =>
        lift(new THREE.Vector3().addScaledVector(basisA, p.x * SCALE).addScaledVector(basisB, p.y * SCALE)),
      );
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      const line = new THREE.Line(geometry, bentMaterial);
      line.name = "FlybyGeodesic";
      this.geodesicGroup.add(line);
    }
  }

  update(params: RelativityRendererParams): void {
    this.group.visible = params.relativityEnabled;
    if (!params.relativityEnabled) return;

    const geometryChanged =
      params.radiusM !== this.lastRadiusM ||
      params.schwarzschildRadiusM !== this.lastSchwarzschildM ||
      !params.observerDirection3D.equals(this.lastObserverDir);

    if (geometryChanged) {
      this.rebuildParaboloid(params.radiusM, params.schwarzschildRadiusM);
      this.rebuildGeodesics(params.radiusM, params.schwarzschildRadiusM, params.observerDirection3D);

      const rsScene = params.schwarzschildRadiusM * SCALE;
      this.schwarzschildSphere.scale.setScalar(rsScene);

      const photonSphereScene = 1.5 * rsScene;
      const ringPoints: THREE.Vector3[] = [];
      const segments = 96;
      for (let i = 0; i <= segments; i++) {
        const theta = (2 * Math.PI * i) / segments;
        ringPoints.push(
          new THREE.Vector3(photonSphereScene * Math.cos(theta), 0, photonSphereScene * Math.sin(theta)),
        );
      }
      this.photonSphereRing.geometry.dispose();
      this.photonSphereRing.geometry = new THREE.BufferGeometry().setFromPoints(ringPoints);
      this.photonSphereRing.computeLineDistances();

      this.lastRadiusM = params.radiusM;
      this.lastSchwarzschildM = params.schwarzschildRadiusM;
      this.lastObserverDir.copy(params.observerDirection3D);
    }

    this.paraboloidLines.visible = params.showSpacetimeGrid;
    this.geodesicGroup.visible = params.showPhotonGeodesics;
  }

  dispose(): void {
    this.paraboloidLines.geometry.dispose();
    (this.paraboloidLines.material as THREE.Material).dispose();
    for (const child of this.geodesicGroup.children) {
      const line = child as THREE.Line;
      line.geometry.dispose();
      (line.material as THREE.Material).dispose();
    }
    this.schwarzschildSphere.geometry.dispose();
    (this.schwarzschildSphere.material as THREE.Material).dispose();
    this.photonSphereRing.geometry.dispose();
    (this.photonSphereRing.material as THREE.Material).dispose();
  }
}

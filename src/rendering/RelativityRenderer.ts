import * as THREE from "three";
import {
  flammParaboloidZ,
  computeGravitationalLensingRays,
  integrateSchwarzschildFlybyRay,
  criticalImpactParameterM,
} from "../simulation/Relativity";
import { SCENE_RADIUS_REFERENCE_M } from "./types";

const SCALE = 1 / SCENE_RADIUS_REFERENCE_M;

const PARABOLOID_VERTEX_SHADER = /* glsl */ `
  varying float vRadiusNorm;

  attribute float radiusNorm;

  void main() {
    vRadiusNorm = radiusNorm;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const PARABOLOID_FRAGMENT_SHADER = /* glsl */ `
  varying float vRadiusNorm;

  void main() {
    vec3 farColor = vec3(0.27, 0.32, 0.55);
    vec3 nearColor = vec3(1.0, 0.76, 0.32);
    vec3 color = mix(nearColor, farColor, clamp(vRadiusNorm, 0.0, 1.0));
    gl_FragColor = vec4(color, 0.55);
  }
`;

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
  private paraboloidMesh: THREE.Mesh;
  private geodesicGroup: THREE.Group;
  private schwarzschildSphere: THREE.Mesh;
  private photonSphereRing: THREE.LineSegments;

  private lastRadiusM = -1;
  private lastSchwarzschildM = -1;
  private lastObserverDir = new THREE.Vector3(NaN, NaN, NaN);

  constructor() {
    this.group = new THREE.Group();
    this.group.name = "RelativityRenderer";

    const paraboloidMaterial = new THREE.ShaderMaterial({
      vertexShader: PARABOLOID_VERTEX_SHADER,
      fragmentShader: PARABOLOID_FRAGMENT_SHADER,
      transparent: true,
      side: THREE.DoubleSide,
      wireframe: true,
    });
    this.paraboloidMesh = new THREE.Mesh(new THREE.BufferGeometry(), paraboloidMaterial);
    this.paraboloidMesh.name = "FlammParaboloid";
    this.group.add(this.paraboloidMesh);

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

  private rebuildParaboloid(radiusM: number, rSchwarzschildM: number): void {
    const radialSteps = 48;
    const angularSteps = 64;
    const outerR = radiusM * 10;

    const positions: number[] = [];
    const radiusNorms: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= radialSteps; i++) {
      const r = radiusM + ((outerR - radiusM) * i) / radialSteps;
      const z = flammParaboloidZ(Math.max(r, rSchwarzschildM), rSchwarzschildM);
      const height = Number.isFinite(z) ? -z * SCALE : 0;
      const radiusNorm = i / radialSteps;

      for (let j = 0; j <= angularSteps; j++) {
        const theta = (2 * Math.PI * j) / angularSteps;
        positions.push(r * SCALE * Math.cos(theta), height, r * SCALE * Math.sin(theta));
        radiusNorms.push(radiusNorm);
      }
    }

    const rowLength = angularSteps + 1;
    for (let i = 0; i < radialSteps; i++) {
      for (let j = 0; j < angularSteps; j++) {
        const a = i * rowLength + j;
        const b = a + rowLength;
        const c = a + 1;
        const d = b + 1;
        indices.push(a, b, c, b, d, c);
      }
    }

    this.paraboloidMesh.geometry.dispose();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("radiusNorm", new THREE.Float32BufferAttribute(radiusNorms, 1));
    geometry.setIndex(indices);
    this.paraboloidMesh.geometry = geometry;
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

    const bentMaterial = new THREE.LineBasicMaterial({ color: 0xffb648, transparent: true, opacity: 0.85 });
    const flatMaterial = new THREE.LineDashedMaterial({
      color: 0x888898,
      dashSize: 0.08,
      gapSize: 0.06,
      transparent: true,
      opacity: 0.4,
    });

    const lensingRays = computeGravitationalLensingRays(radiusM, rSchwarzschildM, 10);
    for (const ray of lensingRays) {
      const points = ray.result.points.map(
        (p) => new THREE.Vector3().addScaledVector(basisA, p.x * SCALE).addScaledVector(basisB, p.y * SCALE),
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
      const points = flyby.points.map(
        (p) => new THREE.Vector3().addScaledVector(basisA, p.x * SCALE).addScaledVector(basisB, p.y * SCALE),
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

    this.paraboloidMesh.visible = params.showSpacetimeGrid;
    this.geodesicGroup.visible = params.showPhotonGeodesics;
  }

  dispose(): void {
    this.paraboloidMesh.geometry.dispose();
    (this.paraboloidMesh.material as THREE.Material).dispose();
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

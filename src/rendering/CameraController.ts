import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { CameraPresetId } from "./types";

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

interface CameraTween {
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  startTarget: THREE.Vector3;
  endTarget: THREE.Vector3;
  startMs: number;
  durationMs: number;
}

/**
 * Wraps OrbitControls with damped interaction and smooth programmatic
 * camera transitions for documentary-style camera choreography. Any active
 * tween is cancelled immediately if the user drags the mouse or wheel.
 */
export class CameraController {
  readonly controls: OrbitControls;
  private camera: THREE.PerspectiveCamera;
  private tween: CameraTween | null = null;

  constructor(camera: THREE.PerspectiveCamera, domElement: HTMLElement) {
    this.camera = camera;
    this.controls = new OrbitControls(camera, domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 1.8;
    this.controls.maxDistance = 32;

    this.controls.addEventListener("start", () => {
      this.tween = null;
    });
  }

  flyTo(pos: THREE.Vector3, target: THREE.Vector3, durationMs: number): void {
    this.tween = {
      startPos: this.camera.position.clone(),
      endPos: pos.clone(),
      startTarget: this.controls.target.clone(),
      endTarget: target.clone(),
      startMs: performance.now(),
      durationMs: Math.max(1, durationMs),
    };
  }

  setPreset(presetId: CameraPresetId, observerDir3D: THREE.Vector3, durationMs: number): void {
    const { position, target } = this.resolvePreset(presetId, observerDir3D);
    this.flyTo(position, target, durationMs);
  }

  private resolvePreset(
    presetId: CameraPresetId,
    observerDir3D: THREE.Vector3,
  ): { position: THREE.Vector3; target: THREE.Vector3 } {
    const obs = observerDir3D.clone().normalize();
    switch (presetId) {
      case "surface":
        return { position: new THREE.Vector3(2.4, 1.2, 2.4), target: new THREE.Vector3(0, 0, 0) };
      case "polar":
        return { position: new THREE.Vector3(0.001, 7, 0.001), target: new THREE.Vector3(0, 0, 0) };
      case "equatorial":
        return { position: new THREE.Vector3(8, 0.2, 0), target: new THREE.Vector3(0, 0, 0) };
      case "observer":
        return { position: obs.clone().multiplyScalar(9), target: new THREE.Vector3(0, 0, 0) };
      case "relativity":
        return { position: new THREE.Vector3(5, 3, 5), target: new THREE.Vector3(0, 0, 0) };
      case "magnetosphere":
        return { position: new THREE.Vector3(10, 6, 10), target: new THREE.Vector3(0, 0, 0) };
      case "overview":
      default:
        return { position: new THREE.Vector3(6, 4, 8), target: new THREE.Vector3(0, 0, 0) };
    }
  }

  orbitStep(dAzimuth: number, dElevation: number): void {
    this.tween = null;
    this.controls.autoRotate = false;
    const offset = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
    const spherical = new THREE.Spherical().setFromVector3(offset);
    spherical.theta += dAzimuth;
    spherical.phi = Math.min(Math.max(spherical.phi + dElevation, 0.05), Math.PI - 0.05);
    offset.setFromSpherical(spherical);
    this.camera.position.copy(this.controls.target).add(offset);
  }

  update(): void {
    if (this.tween) {
      const now = performance.now();
      const t = Math.min(1, (now - this.tween.startMs) / this.tween.durationMs);
      const eased = easeInOutCubic(t);

      this.camera.position.lerpVectors(this.tween.startPos, this.tween.endPos, eased);
      this.controls.target.lerpVectors(this.tween.startTarget, this.tween.endTarget, eased);

      if (t >= 1) {
        this.tween = null;
      }
    }

    this.controls.update();
  }

  dispose(): void {
    this.controls.dispose();
  }
}

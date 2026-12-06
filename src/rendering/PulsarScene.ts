import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";

import type { Pulsar } from "../simulation/Pulsar";
import { observerDirectionVector } from "../simulation/ObserverModel";
import { physicsToThreeJS } from "../utils/constants";

import { StarRenderer } from "./StarRenderer";
import { MagneticFieldRenderer } from "./MagneticFieldRenderer";
import { BeamRenderer } from "./BeamRenderer";
import { RelativityRenderer } from "./RelativityRenderer";
import { ReferenceGuidesRenderer } from "./ReferenceGuidesRenderer";
import { CameraController } from "./CameraController";
import { sceneRadiusFromPhysicalRadius, type VisualOptions } from "./types";

const MAX_DISPLAY_LIGHT_CYLINDER_UNITS = 12;

export interface AnnotationScreenPosition {
  label: string;
  x: number;
  y: number;
  visible: boolean;
}

/**
 * Top-level Three.js WebGL2 scene orchestrator for the pulsar visualization.
 * Owns the renderer, camera, rigid-body transform hierarchy, and all
 * sub-renderers, and drives their per-frame updates.
 */
export class PulsarScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly cameraController: CameraController;

  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;

  private starSpinGroup: THREE.Group;
  private magneticFrameGroup: THREE.Group;

  private starRenderer: StarRenderer;
  private magneticFieldRenderer: MagneticFieldRenderer;
  private beamRenderer: BeamRenderer;
  private relativityRenderer: RelativityRenderer;
  private referenceGuidesRenderer: ReferenceGuidesRenderer;

  private container: HTMLElement;
  private lastPreset: VisualOptions["cameraPreset"] | null = null;

  private fpsAccumulatorS = 0;
  private fpsFrameCount = 0;
  fps = 0;

  constructor(container: HTMLElement) {
    this.container = container;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x02030a);

    this.camera = new THREE.PerspectiveCamera(
      45,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.05,
      500,
    );
    this.camera.position.set(6, 4, 8);

    this.cameraController = new CameraController(this.camera, this.renderer.domElement);
    this.cameraController.controls.target.set(0, 0, 0);

    const ambient = new THREE.AmbientLight(0x404a66, 0.5);
    this.scene.add(ambient);
    const starlight = new THREE.DirectionalLight(0xfff4e0, 0.6);
    starlight.position.set(10, 8, 6);
    this.scene.add(starlight);

    this.starSpinGroup = new THREE.Group();
    this.starSpinGroup.name = "starSpinGroup";
    this.scene.add(this.starSpinGroup);

    this.magneticFrameGroup = new THREE.Group();
    this.magneticFrameGroup.name = "magneticFrameGroup";
    this.starSpinGroup.add(this.magneticFrameGroup);

    this.starRenderer = new StarRenderer();
    this.starSpinGroup.add(this.starRenderer.group);

    this.magneticFieldRenderer = new MagneticFieldRenderer();
    this.magneticFrameGroup.add(this.magneticFieldRenderer.group);

    this.beamRenderer = new BeamRenderer();
    this.magneticFrameGroup.add(this.beamRenderer.group);

    this.relativityRenderer = new RelativityRenderer();
    this.scene.add(this.relativityRenderer.group);

    this.referenceGuidesRenderer = new ReferenceGuidesRenderer();
    this.scene.add(this.referenceGuidesRenderer.group);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(container.clientWidth, container.clientHeight),
      0.38,
      0.35,
      0.82,
    );
    this.composer.addPass(this.bloomPass);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.composer.setSize(width, height);
  }

  /** Advances all shaders, rigid-body rotations, observer glow, and the camera controller by one frame. */
  update(dtRealS: number, pulsar: Pulsar, visualOptions: VisualOptions): void {
    const { params, star, rotation, magnetic } = pulsar;
    const alphaRad = params.magneticInclinationRad;
    const phiRad = pulsar.phiRad;
    const sceneRadius = sceneRadiusFromPhysicalRadius(params.radiusM);

    this.starSpinGroup.rotation.y = phiRad;
    this.magneticFrameGroup.rotation.z = -alphaRad;

    const tempK =
      pulsar.relativityEnabled && visualOptions.showRedshiftTint ? star.surfaceTempInfinityK : star.surfaceTempK;
    this.starRenderer.update(dtRealS, {
      tempK,
      magneticPoleLocal: new THREE.Vector3(Math.sin(alphaRad), Math.cos(alphaRad), 0),
      polarCapHalfAngleRad: magnetic.polarCapHalfAngleRad,
      wavelengthMode: pulsar.wavelengthMode,
      showSurfaceGrid: visualOptions.showSurfaceGrid,
      sceneRadius,
    });

    this.magneticFieldRenderer.update({
      radiusM: params.radiusM,
      lightCylinderRadiusM: rotation.lightCylinderRadiusM,
      fieldLineDensity: visualOptions.fieldLineDensity,
      showMagneticField: visualOptions.showMagneticField,
      showMagneticAxis: visualOptions.showMagneticAxis,
    });

    this.beamRenderer.update(dtRealS, {
      radiusM: params.radiusM,
      halfOpeningAngleRad: params.beam.hwhmRad,
      profileType: params.beam.type,
      wavelengthMode: pulsar.wavelengthMode,
      showBeams: visualOptions.showBeams,
    });

    const observerDirPhys = observerDirectionVector(params.observerZetaRad, params.observerPhiObsRad);
    const observerDirection3D = new THREE.Vector3(...physicsToThreeJS(observerDirPhys));

    this.relativityRenderer.update({
      massKg: params.massKg,
      radiusM: params.radiusM,
      schwarzschildRadiusM: star.schwarzschildRadiusM,
      observerDirection3D,
      relativityEnabled: pulsar.relativityEnabled,
      showSpacetimeGrid: visualOptions.showSpacetimeGrid,
      showPhotonGeodesics: visualOptions.showPhotonGeodesics,
    });

    this.referenceGuidesRenderer.update({
      sceneRadius,
      alphaRad,
      zetaRad: params.observerZetaRad,
      phiObsRad: params.observerPhiObsRad,
      observerDirection3D,
      pulseIntensity: pulsar.intensityAtPhase(phiRad),
      lightCylinderRadiusM: rotation.lightCylinderRadiusM,
      showRotationAxis: visualOptions.showRotationAxis,
      showMagneticAxis: visualOptions.showMagneticAxis,
      showObserver: visualOptions.showObserver,
      showCoordinateAxes: visualOptions.showCoordinateAxes,
      showDistanceRings: visualOptions.showDistanceRings,
      showLightCylinder: visualOptions.showLightCylinder,
    });

    if (visualOptions.cameraPreset !== this.lastPreset) {
      this.cameraController.setPreset(visualOptions.cameraPreset, observerDirection3D, 1400);
      this.lastPreset = visualOptions.cameraPreset;
    }
    this.cameraController.update();

    this.fpsAccumulatorS += dtRealS;
    this.fpsFrameCount += 1;
    if (this.fpsAccumulatorS >= 0.5) {
      this.fps = this.fpsFrameCount / this.fpsAccumulatorS;
      this.fpsAccumulatorS = 0;
      this.fpsFrameCount = 0;
    }

    this.scene.updateMatrixWorld(true);
    this.composer.render();
  }

  /** Projects key 3D scientific anchor points into 2D screen coordinates for crisp UI callout labels. */
  getAnnotationScreenPositions(pulsar: Pulsar): AnnotationScreenPosition[] {
    this.scene.updateMatrixWorld(true);
    const { params, star, rotation } = pulsar;
    const sceneRadius = sceneRadiusFromPhysicalRadius(params.radiusM);
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;

    const project = (world: THREE.Vector3, label: string): AnnotationScreenPosition => {
      const ndc = world.clone().project(this.camera);
      return {
        label,
        x: ((ndc.x + 1) / 2) * width,
        y: ((1 - ndc.y) / 2) * height,
        visible: ndc.z > -1 && ndc.z < 1,
      };
    };

    const spinAxisTip = new THREE.Vector3(0, sceneRadius * 3.2, 0);
    const magneticAxisTip = this.magneticFrameGroup.localToWorld(new THREE.Vector3(0, sceneRadius * 2.6, 0));
    const polarCap = this.magneticFrameGroup.localToWorld(new THREE.Vector3(0, sceneRadius, 0));

    const observerDirPhys = observerDirectionVector(params.observerZetaRad, params.observerPhiObsRad);
    const observerDir3D = new THREE.Vector3(...physicsToThreeJS(observerDirPhys)).normalize();
    const observerPos = observerDir3D.clone().multiplyScalar(7.2);

    const lightCylinderSceneUnits = rotation.lightCylinderRadiusM / 12000;
    const displayRadius = Math.min(lightCylinderSceneUnits, MAX_DISPLAY_LIGHT_CYLINDER_UNITS);
    const lightCylinderPoint = this.magneticFrameGroup.localToWorld(new THREE.Vector3(displayRadius, 0, 0));

    const schwarzschildPoint = new THREE.Vector3((star.schwarzschildRadiusM / 12000) * 1.2, 0, 0);

    return [
      project(spinAxisTip, "Spin Axis"),
      project(magneticAxisTip, "Magnetic Axis"),
      project(polarCap, "Polar Cap"),
      project(observerPos, "Observer"),
      project(lightCylinderPoint, "Light Cylinder"),
      project(schwarzschildPoint, "Schwarzschild Radius"),
    ];
  }

  dispose(): void {
    this.starRenderer.dispose();
    this.magneticFieldRenderer.dispose();
    this.beamRenderer.dispose();
    this.relativityRenderer.dispose();
    this.referenceGuidesRenderer.dispose();
    this.cameraController.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

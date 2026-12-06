import * as THREE from "three";
import type { BeamProfileType } from "../simulation/EmissionModel";
import type { WavelengthMode } from "./types";

const WAVELENGTH_MODE_INDEX: Record<WavelengthMode, number> = {
  radio: 0,
  xray: 1,
  thermal: 2,
  composite: 3,
};

const PROFILE_TYPE_INDEX: Record<BeamProfileType, number> = {
  gaussian: 0,
  "core-cone": 1,
};

/** Bounding half-angle multiplier so the volumetric shell extends past the beam's HWHM edge. */
const BOUNDING_ANGLE_MULTIPLIER = 1.9;
const MIN_BOUNDING_ANGLE_RAD = 0.06;
const MAX_BOUNDING_ANGLE_RAD = Math.PI / 2 - 0.02;

const BEAM_VERTEX_SHADER = /* glsl */ `
  varying vec3 vLocalPos;

  void main() {
    vLocalPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BEAM_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vLocalPos;

  uniform float uTime;
  uniform float uHeight;
  uniform float uRhoRad;
  uniform int uProfileType;
  uniform int uWavelengthMode;
  uniform vec3 uColorCore;
  uniform vec3 uColorOuter;
  uniform float uIntensity;

  void main() {
    float y = max(vLocalPos.y, 1e-4);
    float radial = length(vLocalPos.xz);
    float theta = atan(radial, y);
    float t = clamp(y / uHeight, 0.0, 1.0);

    float angularFalloff;
    if (uProfileType == 1) {
      // core-cone: hollow ring peaked near the HWHM radius.
      float coreRho = uRhoRad * 0.85;
      float ringWidth = uRhoRad * 0.35;
      float core = exp(-(theta * theta) / (2.0 * uRhoRad * uRhoRad));
      float ring = exp(-pow(abs(theta - coreRho), 2.0) / (2.0 * ringWidth * ringWidth));
      angularFalloff = 0.5 * core + 0.5 * ring;
    } else {
      angularFalloff = exp(-(theta * theta) / (2.0 * uRhoRad * uRhoRad));
    }

    float axialFalloff = pow(1.0 - t, 0.4);
    float wavefront = 0.85 + 0.15 * sin(t * 22.0 - uTime * 3.5);

    float intensity = angularFalloff * axialFalloff * wavefront * uIntensity;

    vec3 color = mix(uColorOuter, uColorCore, clamp(1.0 - theta / max(uRhoRad, 1e-3), 0.0, 1.0));
    gl_FragColor = vec4(color, clamp(intensity, 0.0, 1.0));
  }
`;

interface WavelengthPalette {
  core: THREE.Color;
  outer: THREE.Color;
  intensity: number;
}

const WAVELENGTH_PALETTES: Record<WavelengthMode, WavelengthPalette> = {
  radio: { core: new THREE.Color(0x9fe8ff), outer: new THREE.Color(0x2f6fff), intensity: 0.85 },
  xray: { core: new THREE.Color(0xffffff), outer: new THREE.Color(0xb27bff), intensity: 1.0 },
  thermal: { core: new THREE.Color(0xffd9a0), outer: new THREE.Color(0xff8a5c), intensity: 0.35 },
  composite: { core: new THREE.Color(0x9fe8ff), outer: new THREE.Color(0xb27bff), intensity: 0.75 },
};

export interface BeamRendererParams {
  radiusM: number;
  halfOpeningAngleRad: number;
  profileType: BeamProfileType;
  wavelengthMode: WavelengthMode;
  showBeams: boolean;
}

/**
 * Renders the dual oppositely-directed volumetric emission cones anchored
 * at the magnetic poles. Lives inside magneticFrameGroup, where local +Y
 * and -Y are the magnetic poles.
 */
export class BeamRenderer {
  readonly group: THREE.Group;
  private conePlus: THREE.Mesh;
  private coneMinus: THREE.Mesh;
  private materialPlus: THREE.ShaderMaterial;
  private materialMinus: THREE.ShaderMaterial;

  private lastRadiusM = -1;
  private lastRho = -1;

  constructor() {
    this.group = new THREE.Group();
    this.group.name = "BeamRenderer";

    this.materialPlus = this.createMaterial();
    this.materialMinus = this.createMaterial();

    const placeholderGeometry = new THREE.BufferGeometry();
    this.conePlus = new THREE.Mesh(placeholderGeometry, this.materialPlus);
    this.conePlus.name = "BeamConePlus";
    this.coneMinus = new THREE.Mesh(placeholderGeometry.clone(), this.materialMinus);
    this.coneMinus.name = "BeamConeMinus";
    this.coneMinus.rotation.x = Math.PI;

    this.group.add(this.conePlus, this.coneMinus);
  }

  private createMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      vertexShader: BEAM_VERTEX_SHADER,
      fragmentShader: BEAM_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uHeight: { value: 1 },
        uRhoRad: { value: 0.2 },
        uProfileType: { value: 0 },
        uWavelengthMode: { value: 0 },
        uColorCore: { value: new THREE.Color(0xffffff) },
        uColorOuter: { value: new THREE.Color(0x2f6fff) },
        uIntensity: { value: 0.8 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }

  private rebuildGeometry(radiusM: number, rho: number): void {
    const SCENE_RADIUS_REFERENCE_M = 12000;
    const radiusScene = radiusM / SCENE_RADIUS_REFERENCE_M;
    const height = radiusScene * 5.5;
    const boundingAngle = Math.min(
      Math.max(rho * BOUNDING_ANGLE_MULTIPLIER, MIN_BOUNDING_ANGLE_RAD),
      MAX_BOUNDING_ANGLE_RAD,
    );
    const topRadius = height * Math.tan(boundingAngle);

    this.conePlus.geometry.dispose();
    this.coneMinus.geometry.dispose();

    const geometry = new THREE.CylinderGeometry(topRadius, 0, height, 32, 1, true);
    geometry.translate(0, height / 2, 0);

    this.conePlus.geometry = geometry;
    this.coneMinus.geometry = geometry.clone();

    // Anchor the cone apexes at the polar caps on the stellar surface
    // (radiusScene along the local +Y/-Y pole axes), not at the star's
    // center -- the geometry itself spans local y in [0, height] from its
    // own apex so the shader's axial falloff math stays origin-relative.
    this.conePlus.position.set(0, radiusScene, 0);
    this.coneMinus.position.set(0, -radiusScene, 0);

    this.materialPlus.uniforms.uHeight!.value = height;
    this.materialMinus.uniforms.uHeight!.value = height;

    this.lastRadiusM = radiusM;
    this.lastRho = rho;
  }

  update(dtRealS: number, params: BeamRendererParams): void {
    if (params.radiusM !== this.lastRadiusM || params.halfOpeningAngleRad !== this.lastRho) {
      this.rebuildGeometry(params.radiusM, params.halfOpeningAngleRad);
    }

    const palette = WAVELENGTH_PALETTES[params.wavelengthMode];
    const profileIdx = PROFILE_TYPE_INDEX[params.profileType];
    const modeIdx = WAVELENGTH_MODE_INDEX[params.wavelengthMode];

    for (const material of [this.materialPlus, this.materialMinus]) {
      material.uniforms.uTime!.value += dtRealS;
      material.uniforms.uRhoRad!.value = params.halfOpeningAngleRad;
      material.uniforms.uProfileType!.value = profileIdx;
      material.uniforms.uWavelengthMode!.value = modeIdx;
      (material.uniforms.uColorCore!.value as THREE.Color).copy(palette.core);
      (material.uniforms.uColorOuter!.value as THREE.Color).copy(palette.outer);
      material.uniforms.uIntensity!.value = palette.intensity;
    }

    this.group.visible = params.showBeams;
  }

  dispose(): void {
    this.conePlus.geometry.dispose();
    this.coneMinus.geometry.dispose();
    this.materialPlus.dispose();
    this.materialMinus.dispose();
  }
}

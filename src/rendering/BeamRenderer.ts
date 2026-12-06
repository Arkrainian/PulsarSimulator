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
  varying vec3 vNormalWorld;
  varying vec3 vViewDir;
  varying float vAxialT;

  uniform float uHeight;

  void main() {
    vLocalPos = position;
    vAxialT = clamp(position.y / uHeight, 0.0, 1.0);
    vNormalWorld = normalize(mat3(modelMatrix) * normal);
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vViewDir = normalize(cameraPosition - worldPos.xyz);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BEAM_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vLocalPos;
  varying vec3 vNormalWorld;
  varying vec3 vViewDir;
  varying float vAxialT;

  uniform float uTime;
  uniform float uHeight;
  uniform float uRhoRad;
  uniform int uProfileType;
  uniform int uWavelengthMode;
  uniform vec3 uColorCore;
  uniform vec3 uColorOuter;
  uniform float uIntensity;

  float hash1(float n) {
    return fract(sin(n) * 43758.5453123);
  }

  void main() {
    float y = max(vLocalPos.y, 1e-4);
    float radial = length(vLocalPos.xz);
    float theta = atan(radial, y);
    float azimuth = atan(vLocalPos.z, vLocalPos.x);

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

    // Nested narrower high-intensity core + broader translucent sheath.
    float coreMask = exp(-(theta * theta) / (2.0 * (uRhoRad * 0.45) * (uRhoRad * 0.45)));
    float sheathMask = angularFalloff;

    // Smooth view-angle edge softening: the cone sides always dissolve
    // softly with zero hard geometric silhouette.
    float edgeSoft = pow(abs(dot(normalize(vNormalWorld), normalize(vViewDir))), 1.6);

    // Smooth axial fade well before the geometry end -- zero hard end-cap.
    float axialFade = smoothstep(0.0, 0.07, vAxialT) * pow(smoothstep(1.0, 0.12, vAxialT), 1.6);

    float wavefront = 0.85 + 0.15 * sin(vAxialT * 22.0 - uTime * 3.5);

    // Smooth continuous outward-streaming relativistic plasma filaments
    // (no discrete floor() cells, avoiding blocky artifacts).
    float stream1 = 0.5 + 0.5 * sin(azimuth * 5.0 + vAxialT * 10.0 - uTime * 3.0);
    float stream2 = 0.5 + 0.5 * sin(azimuth * 9.0 - vAxialT * 14.0 + uTime * 4.2);
    float filaments = pow(stream1 * stream2, 1.5) * 0.35;

    float coreIntensity = coreMask * axialFade * wavefront * uIntensity * 2.1 * pow(edgeSoft, 0.55);
    float sheathIntensity = sheathMask * axialFade * (wavefront * 0.72 + filaments) * uIntensity * edgeSoft;

    vec3 color = mix(uColorOuter, uColorCore, clamp(coreMask * 1.15, 0.0, 1.0));
    float intensity = clamp(coreIntensity + sheathIntensity, 0.0, 1.0);

    gl_FragColor = vec4(color, intensity);
  }
`;

interface WavelengthPalette {
  core: THREE.Color;
  outer: THREE.Color;
  intensity: number;
}

const WAVELENGTH_PALETTES: Record<WavelengthMode, WavelengthPalette> = {
  radio: { core: new THREE.Color(0x38e8ff), outer: new THREE.Color(0x1d6eff), intensity: 0.85 },
  xray: { core: new THREE.Color(0xe6d4ff), outer: new THREE.Color(0x8b5cf6), intensity: 1.0 },
  thermal: { core: new THREE.Color(0xffdba0), outer: new THREE.Color(0x6f8fc9), intensity: 0.22 },
  composite: { core: new THREE.Color(0x38e8ff), outer: new THREE.Color(0x8b5cf6), intensity: 0.75 },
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

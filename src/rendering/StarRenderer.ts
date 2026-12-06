import * as THREE from "three";
import type { WavelengthMode } from "./types";

const WAVELENGTH_MODE_INDEX: Record<WavelengthMode, number> = {
  radio: 0,
  xray: 1,
  thermal: 2,
  composite: 3,
};

/** Minimum readable angular radius for the polar hotspots, radians. */
const MIN_HOTSPOT_ANGLE_RAD = 0.12;

const STAR_VERTEX_SHADER = /* glsl */ `
  varying vec3 vPositionLocal;
  varying vec3 vNormalWorld;
  varying vec3 vViewDir;

  void main() {
    vPositionLocal = normalize(position);
    vNormalWorld = normalize(mat3(modelMatrix) * normal);
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vViewDir = normalize(cameraPosition - worldPos.xyz);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const STAR_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vPositionLocal;
  varying vec3 vNormalWorld;
  varying vec3 vViewDir;

  uniform float uTime;
  uniform float uTempK;
  uniform vec3 uMagneticPoleLocal;
  uniform float uPolarCapHalfAngleRad;
  uniform int uWavelengthMode;
  uniform float uShowGrid;

  // Hash-based 3D value noise for subtle crust micro-texture.
  float hash3(vec3 p) {
    p = fract(p * vec3(443.897, 441.423, 437.195));
    p += dot(p, p.yzx + 19.19);
    return fract((p.x + p.y) * p.z);
  }

  float valueNoise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash3(i + vec3(0.0, 0.0, 0.0));
    float n100 = hash3(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash3(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash3(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash3(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash3(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash3(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash3(i + vec3(1.0, 1.0, 1.0));
    float nx00 = mix(n000, n100, f.x);
    float nx10 = mix(n010, n110, f.x);
    float nx01 = mix(n001, n101, f.x);
    float nx11 = mix(n011, n111, f.x);
    float nxy0 = mix(nx00, nx10, f.y);
    float nxy1 = mix(nx01, nx11, f.y);
    return mix(nxy0, nxy1, f.z);
  }

  float fbm(vec3 p) {
    float sum = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 4; i++) {
      sum += amp * valueNoise3(p);
      p *= 2.02;
      amp *= 0.5;
    }
    return sum;
  }

  // Approximate Planckian-locus blackbody color (Tanner Helland fit),
  // normalized for display rather than radiometrically exact.
  vec3 blackbodyColor(float tempK) {
    float t = clamp(tempK, 1000.0, 40000.0) / 100.0;
    float r, g, b;
    if (t <= 66.0) {
      r = 255.0;
      g = 99.4708025861 * log(t) - 161.1195681661;
    } else {
      r = 329.698727446 * pow(t - 60.0, -0.1332047592);
      g = 288.1221695283 * pow(t - 60.0, -0.0755148492);
    }
    if (t >= 66.0) {
      b = 255.0;
    } else if (t <= 19.0) {
      b = 0.0;
    } else {
      b = 138.5177312231 * log(t - 10.0) - 305.0447927307;
    }
    return clamp(vec3(r, g, b) / 255.0, 0.0, 1.0);
  }

  void main() {
    vec3 dirLocal = normalize(vPositionLocal);

    // Latitude/longitude crust wireframe grid.
    float lat = asin(clamp(dirLocal.y, -1.0, 1.0));
    float lon = atan(dirLocal.z, dirLocal.x);
    float latLines = abs(fract(lat / 3.14159265 * 12.0 + 0.5) - 0.5);
    float lonLines = abs(fract(lon / (2.0 * 3.14159265) * 24.0 + 0.5) - 0.5);
    float gridLine = 1.0 - smoothstep(0.0, 0.02, min(latLines, lonLines));
    float grid = gridLine * uShowGrid * 0.25;

    // Procedural crust micro-texture: subtle thermal anisotropy / magnetic stress striations.
    float crust = fbm(dirLocal * 6.0 + vec3(0.0, uTime * 0.01, 0.0));
    float stress = fbm(dirLocal * 14.0 - vec3(uTime * 0.005, 0.0, 0.0));
    float texture = 0.92 + 0.06 * crust + 0.025 * stress;

    // Dual magnetic polar-cap thermal hotspots.
    float capAngle = max(uPolarCapHalfAngleRad, ${MIN_HOTSPOT_ANGLE_RAD.toFixed(3)});
    float cosCap = cos(capAngle);
    float cosToPlus = dot(dirLocal, normalize(uMagneticPoleLocal));
    float cosToMinus = dot(dirLocal, -normalize(uMagneticPoleLocal));
    float edge = 0.08;
    float hotspotPlus = smoothstep(cosCap - edge, cosCap + edge, cosToPlus);
    float hotspotMinus = smoothstep(cosCap - edge, cosCap + edge, cosToMinus);
    float hotspot = max(hotspotPlus, hotspotMinus);

    float hotspotBoost = (uWavelengthMode == 1 || uWavelengthMode == 2) ? 2.2 : 1.0;
    vec3 hotspotColor = (uWavelengthMode == 1) ? vec3(0.75, 0.85, 1.0) : vec3(1.0, 0.92, 0.75);

    vec3 baseColor = blackbodyColor(uTempK) * texture;
    vec3 color = mix(baseColor, hotspotColor, clamp(hotspot * hotspotBoost, 0.0, 1.0));
    color += grid * vec3(0.6, 0.85, 1.0);

    // Limb darkening against the view direction.
    float ndotv = clamp(dot(normalize(vNormalWorld), normalize(vViewDir)), 0.0, 1.0);
    float limbDarkening = mix(0.55, 1.0, pow(ndotv, 0.65));
    color *= limbDarkening;

    gl_FragColor = vec4(color, 1.0);
  }
`;

const CORONA_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormalWorld;
  varying vec3 vViewDir;

  void main() {
    vNormalWorld = normalize(mat3(modelMatrix) * normal);
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vViewDir = normalize(cameraPosition - worldPos.xyz);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CORONA_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vNormalWorld;
  varying vec3 vViewDir;
  uniform vec3 uGlowColor;

  void main() {
    float fresnel = pow(1.0 - clamp(dot(normalize(vNormalWorld), normalize(vViewDir)), 0.0, 1.0), 3.0);
    gl_FragColor = vec4(uGlowColor, fresnel * 0.35);
  }
`;

export interface StarRendererUpdateParams {
  tempK: number;
  magneticPoleLocal: THREE.Vector3;
  polarCapHalfAngleRad: number;
  wavelengthMode: WavelengthMode;
  showSurfaceGrid: boolean;
  sceneRadius: number;
}

/**
 * Renders the neutron star surface sphere plus a Fresnel corona glow shell.
 * Lives inside starSpinGroup so it co-rotates with the star.
 */
export class StarRenderer {
  readonly group: THREE.Group;
  private readonly starMesh: THREE.Mesh;
  private readonly starMaterial: THREE.ShaderMaterial;
  private readonly coronaMesh: THREE.Mesh;
  private readonly coronaMaterial: THREE.ShaderMaterial;
  private readonly starGeometry: THREE.SphereGeometry;
  private readonly coronaGeometry: THREE.SphereGeometry;

  constructor() {
    this.group = new THREE.Group();
    this.group.name = "StarRenderer";

    this.starGeometry = new THREE.SphereGeometry(1, 96, 64);
    this.starMaterial = new THREE.ShaderMaterial({
      vertexShader: STAR_VERTEX_SHADER,
      fragmentShader: STAR_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uTempK: { value: 1e6 },
        uMagneticPoleLocal: { value: new THREE.Vector3(0, 1, 0) },
        uPolarCapHalfAngleRad: { value: 0.12 },
        uWavelengthMode: { value: 0 },
        uShowGrid: { value: 0 },
      },
    });
    this.starMesh = new THREE.Mesh(this.starGeometry, this.starMaterial);
    this.starMesh.name = "StarSurface";
    this.group.add(this.starMesh);

    this.coronaGeometry = new THREE.SphereGeometry(1.06, 48, 32);
    this.coronaMaterial = new THREE.ShaderMaterial({
      vertexShader: CORONA_VERTEX_SHADER,
      fragmentShader: CORONA_FRAGMENT_SHADER,
      uniforms: {
        uGlowColor: { value: new THREE.Color(0x6fd8ff) },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.BackSide,
    });
    this.coronaMesh = new THREE.Mesh(this.coronaGeometry, this.coronaMaterial);
    this.coronaMesh.name = "CoronaGlow";
    this.group.add(this.coronaMesh);
  }

  update(dtRealS: number, params: StarRendererUpdateParams): void {
    this.starMesh.scale.setScalar(params.sceneRadius);
    this.coronaMesh.scale.setScalar(params.sceneRadius);

    const u = this.starMaterial.uniforms;
    u.uTime!.value += dtRealS;
    u.uTempK!.value = params.tempK;
    (u.uMagneticPoleLocal!.value as THREE.Vector3).copy(params.magneticPoleLocal);
    u.uPolarCapHalfAngleRad!.value = params.polarCapHalfAngleRad;
    u.uWavelengthMode!.value = WAVELENGTH_MODE_INDEX[params.wavelengthMode];
    u.uShowGrid!.value = params.showSurfaceGrid ? 1 : 0;
  }

  dispose(): void {
    this.starGeometry.dispose();
    this.starMaterial.dispose();
    this.coronaGeometry.dispose();
    this.coronaMaterial.dispose();
  }
}

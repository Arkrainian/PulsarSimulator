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

  // Astrophysical hot-blue/sapphire-white neutron-star crust palette, mapped
  // from effective temperature. Deliberately NOT a literal blackbody fit --
  // real neutron star crust temperatures (1e5-1e7 K) all sit deep in the
  // UV/X-ray tail of Planck's law and render as flat white; this piecewise
  // ramp preserves dramatic hue separation for documentary readability.
  vec3 crustPalette(float tempK) {
    vec3 coolSteelViolet = vec3(0.16, 0.22, 0.46);
    vec3 sapphireCyanWhite = vec3(0.42, 0.72, 0.98);
    vec3 brilliantBlueWhite = vec3(0.82, 0.92, 1.0);
    float lowMid = smoothstep(1.0e5, 7.0e5, tempK);
    float midHigh = smoothstep(7.0e5, 2.0e6, tempK);
    vec3 color = mix(coolSteelViolet, sapphireCyanWhite, lowMid);
    color = mix(color, brilliantBlueWhite, midHigh);
    return color;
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

    // Multi-octave crust convection cells: darker iron-crust granulation.
    float crust = fbm(dirLocal * 6.0 + vec3(0.0, uTime * 0.01, 0.0));
    float fineCrust = fbm(dirLocal * 16.0 - vec3(uTime * 0.004, 0.0, 0.0));

    // Magnetic crustal stress striations, subtly aligned with polar latitude.
    vec3 poleAxis = normalize(uMagneticPoleLocal);
    float latFromPole = acos(clamp(dot(dirLocal, poleAxis), -1.0, 1.0));
    vec3 striationCoord = dirLocal * 10.0 + poleAxis * latFromPole * 2.5 + vec3(uTime * 0.006, 0.0, 0.0);
    float stress = fbm(striationCoord);

    // Balanced crust luminance (~0.45-0.85) so detail + limb darkening read
    // with dramatic dynamic range and never clip flat white under ACES.
    float texture = 0.65 + 0.2 * (crust - 0.5) + 0.08 * (fineCrust - 0.5) + 0.12 * (stress - 0.5);
    texture = clamp(texture, 0.45, 0.85);

    // Dual magnetic polar-cap thermal hotspots with soft Gaussian falloff.
    float capAngle = max(uPolarCapHalfAngleRad, ${MIN_HOTSPOT_ANGLE_RAD.toFixed(3)});
    float cosCap = cos(capAngle);
    float angleToPlus = acos(clamp(dot(dirLocal, poleAxis), -1.0, 1.0));
    float angleToMinus = acos(clamp(dot(dirLocal, -poleAxis), -1.0, 1.0));
    float capHalfWidth = acos(clamp(cosCap, -1.0, 1.0));
    float sigma = max(capHalfWidth * 0.55, 0.02);
    float hotspotPlus = exp(-(angleToPlus * angleToPlus) / (2.0 * sigma * sigma));
    float hotspotMinus = exp(-(angleToMinus * angleToMinus) / (2.0 * sigma * sigma));
    float hotspot = max(hotspotPlus, hotspotMinus);

    bool emphasizeHotspot = (uWavelengthMode == 1 || uWavelengthMode == 2);
    float hotspotBoost = emphasizeHotspot ? 2.6 : 1.3;
    vec3 hotspotColor = (uWavelengthMode == 1) ? vec3(0.78, 0.93, 1.0) : vec3(1.0, 0.95, 0.78);

    vec3 baseColor = crustPalette(uTempK) * texture;
    vec3 color = mix(baseColor, hotspotColor, clamp(pow(hotspot, 1.4) * hotspotBoost, 0.0, 1.0));
    color += grid * vec3(0.6, 0.85, 1.0);

    // Strong realistic limb darkening against the view direction.
    float ndotv = clamp(dot(normalize(vNormalWorld), normalize(vViewDir)), 0.0, 1.0);
    float limbDarkening = mix(0.35, 1.0, pow(ndotv, 0.65));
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
    float ndotv = dot(normalize(vNormalWorld), normalize(vViewDir));
    // Soft additive Fresnel glow, smooth on both faces of the backside
    // shell, fading cleanly to 0.0 alpha well before the silhouette edge --
    // zero hard ring boundary.
    float fresnel = pow(clamp(1.0 - abs(ndotv), 0.0, 1.0), 3.8);
    gl_FragColor = vec4(uGlowColor, fresnel * 0.42);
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
        uGlowColor: { value: new THREE.Color(0x8fc8ff) },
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

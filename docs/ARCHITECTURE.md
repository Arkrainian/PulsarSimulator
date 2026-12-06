# Architecture

Project PULSAR is split into four strictly separated layers. Each layer only
depends on the layers below it; the physics core never imports Three.js or
React.

```
┌─────────────────────────────────────────────────────────────┐
│  src/ui/*            React Observatory Dashboard             │
│  Dashboard, SimulationViewport, ParameterControls,           │
│  ObserverPanel, RelativityPanel, ScientificPanel,             │
│  PresetLibrary, PulseGraph, automationApi.ts                  │
└───────────────────────────┬───────────────────────────────────┘
                            │ reads Pulsar snapshot, calls recompute()/step()
┌───────────────────────────▼───────────────────────────────────┐
│  src/rendering/*     Three.js WebGL2 Rendering Engine         │
│  PulsarScene (orchestrator), StarRenderer, MagneticFieldRenderer,│
│  BeamRenderer, RelativityRenderer, ReferenceGuidesRenderer,    │
│  CameraController                                              │
└───────────────────────────┬───────────────────────────────────┘
                            │ reads Pulsar.star / .rotation / .magnetic / .profile
┌───────────────────────────▼───────────────────────────────────┐
│  src/simulation/*    Headless SI Physics Core                 │
│  NeutronStar, RotationModel, MagneticField, Relativity,        │
│  EmissionModel, ObserverModel, PulseProfile, Pulsar (orchestrator)│
│  (depends only on src/utils/*)                                 │
└───────────────────────────┬───────────────────────────────────┘
                            │
┌───────────────────────────▼───────────────────────────────────┐
│  src/utils/*          Constants & Units                        │
│  constants.ts (CODATA/IAU constants, Vec3 math,               │
│  physicsToThreeJS), units.ts (unit-system formatting)          │
└─────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│  src/data/pulsarPresets.ts   Separated Real Pulsar Data       │
│  6 presets, each with parameters, provenance tags, citations  │
│  (imported by both ui/ and, indirectly, PulsarInputParams)     │
└─────────────────────────────────────────────────────────────┘
```

## 1. Headless SI physics core (`src/simulation/*`, `src/utils/*`)

The `Pulsar` class (`src/simulation/Pulsar.ts`) is the single orchestrator.
It owns `PulsarInputParams` (mass, radius, temperature, period, field,
inclination, observer geometry, beam shape) and recomputes four derived
snapshots on demand via `recompute()`:

- `star: NeutronStarMetrics` — `computeNeutronStarMetrics()` in
  `NeutronStar.ts`.
- `rotation: RotationMetrics` — `computeRotationMetrics()` in
  `RotationModel.ts`.
- `magnetic: MagneticFieldMetrics` — `computeMagneticFieldMetrics()` in
  `MagneticField.ts`.
- `profile: PhaseFoldedProfile` / `pulseMetrics: PulseMetrics` —
  `computePhaseFoldedProfile()` / `computePulseMetrics()` in
  `PulseProfile.ts`.

`step(dtRealS)` advances rotational phase and pushes samples into
`timeSeries` (capacity 4096); it never touches a DOM or GPU object. This
means the entire physics engine can run (and is tested, see
`tests/physics/*`) in plain Node/Vitest with zero rendering dependency —
there is no `window`, `THREE`, or `document` reference anywhere under
`src/simulation/*` or `src/utils/*`.

`src/utils/constants.ts` holds the CODATA 2018/2022 and IAU 2015 constants
(`G`, `C`, `MU_0`, `H_PLANCK`, `K_BOLTZMANN`, `SIGMA_SB`, `WIEN_B`, `M_SUN`,
`RHO_NUCLEAR`, `PARSEC`, `LIGHT_YEAR`) plus a minimal `Vec3` struct and math
(`dot`, `cross`, `norm`, `normalize`, `scale`). `src/utils/units.ts` builds
on it for the SI/ASTRO/CGS unit-system formatting used throughout the UI.

## 2. Separated real pulsar data (`src/data/pulsarPresets.ts`)

The 6 real-pulsar presets are a pure data module with no logic: each
`PulsarPreset` carries `parameters: PulsarPresetParameters`,
`observedPeriodDerivative`, a `parameterProvenance` record tagging every
field `measured` / `derived` / `assumed` with an uncertainty string and
note, and a `citations: Citation[]` list. Keeping this as data (not code)
means the provenance/citation UI (`PresetLibrary.tsx`) and any future
automated fact-checking can walk it without touching simulation logic.

## 3. Three.js WebGL2 rendering engine (`src/rendering/*`)

`PulsarScene` (`PulsarScene.ts`) owns the `THREE.WebGLRenderer`, the
`EffectComposer` (`RenderPass` + `UnrealBloomPass`), the camera, and the
rigid-body group hierarchy described below. Its `update(dtRealS, pulsar,
visualOptions)` method is called once per animation frame from
`SimulationViewport.tsx` and fans out to five sub-renderers:

- `StarRenderer` — shader-driven neutron-star surface sphere + Fresnel
  corona shell.
- `MagneticFieldRenderer` — dipole field-line curves + magnetic-axis shaft.
- `BeamRenderer` — the two emission-beam volumetric cones.
- `RelativityRenderer` — Flamm's paraboloid, RK4 photon geodesics,
  Schwarzschild/photon-sphere reference surfaces.
- `ReferenceGuidesRenderer` — spin axis, α/ζ angle arcs, observer assembly,
  coordinate triad, distance rings, light-cylinder ring, starfield.

`CameraController` wraps Three.js `OrbitControls` with eased programmatic
tweens (`flyTo`/`setPreset`) for the 7 named camera presets (`overview`,
`surface`, `polar`, `equatorial`, `observer`, `relativity`,
`magnetosphere`) defined in `CameraController.resolvePreset()`.

### Coordinate transform: `physicsToThreeJS`

Physics state is computed in a right-handed SI frame with **+Z as the spin
axis**. Three.js uses a right-handed scene frame with **+Y as "up"**.
`src/utils/constants.ts` defines the exact mapping:

```ts
export function physicsToThreeJS(v: Vec3): [number, number, number] {
  return [v.x, v.z, -v.y || 0];
}
```

This is the permutation `(x, y, z) -> (x, z, -y)`. Its matrix is

```
| 1  0  0 |
| 0  0  1 |
| 0 -1  0 |
```

with determinant **+1**, so it is a pure rotation (no reflection): physics
+Z (spin axis) maps to scene +Y ("up"), and the scene is never mirrored.
This function is the *only* place physics vectors cross into Three.js
space — it is used for the observer direction in `PulsarScene.update()`,
`PulsarScene.getAnnotationScreenPositions()`, and `App.tsx`'s `flyCamera`
passthrough.

### Rigid-body transform hierarchy

The scene graph enforces the same two-stage rotation used by the physics
model (spin phase φ, then magnetic inclination α), so the beams and field
lines can never numerically decouple from the star's rotation:

```
scene
 └─ starSpinGroup          rotation.y = +phiRad   (spin phase φ about +Y)
     ├─ StarRenderer.group  (co-rotates with the crust)
     └─ magneticFrameGroup  rotation.z = -alphaRad (magnetic obliquity α)
         ├─ MagneticFieldRenderer.group  (dipole field lines + axis)
         └─ BeamRenderer.group           (dual emission cones)
```

`starSpinGroup.rotation.y` is driven directly by `pulsar.phiRad` every
frame; `magneticFrameGroup.rotation.z` is driven by
`params.magneticInclinationRad`. Because `magneticFrameGroup` is a *child*
of `starSpinGroup`, the magnetic axis, field lines, and beams inherit the
spin rotation automatically via Three.js's matrix hierarchy — there is no
separate "rotate the beams" step that could drift out of sync with the
star's spin. `RelativityRenderer` and `ReferenceGuidesRenderer` are scene
children (not spin-group children) because their content — the light
cylinder, the Flamm embedding, the observer line of sight — is defined in
the non-rotating (rotation-axis-aligned or inertial) frame.

### Light-cylinder spin-axis alignment

The light cylinder radius `R_LC = c/ω` (see
[MATHEMATICAL_MODELS.md](MATHEMATICAL_MODELS.md)) is a property of the
*rotation* axis, not the magnetic axis — it must never tilt with magnetic
inclination α. `ReferenceGuidesRenderer.lightCylinderRing` is built directly
under `ReferenceGuidesRenderer.group` (a scene child, outside
`magneticFrameGroup`), explicitly commented in `MagneticFieldRenderer.ts`
("The light-cylinder indicator lives in ReferenceGuidesRenderer, aligned
with the rotation axis instead"). Its display radius is clamped to
`MAX_DISPLAY_LIGHT_CYLINDER_UNITS = 12` scene units (`PulsarScene.ts`,
`ReferenceGuidesRenderer.ts`) so millisecond pulsars with light cylinders
hundreds of stellar radii away still render a legible ring (see
[ASSUMPTIONS_AND_LIMITATIONS.md](ASSUMPTIONS_AND_LIMITATIONS.md)).

### GPU memory disposal discipline

Every renderer implements `dispose()`, freeing every `BufferGeometry` and
`Material` it owns (`StarRenderer`, `MagneticFieldRenderer`, `BeamRenderer`,
`RelativityRenderer`, `ReferenceGuidesRenderer` all do this explicitly).
Geometry that depends on live parameters (field-line shells, beam cones,
Flamm's paraboloid, photon geodesics) is only rebuilt when its inputs
actually change — each renderer tracks `lastRadiusM` / `lastLightCylinderM`
/ `lastDensity` / `lastObserverDir` style guards and disposes the *old*
geometry before building the new one (e.g.
`MagneticFieldRenderer.rebuildFieldLines` calls `disposeFieldLines()`
first). `PulsarScene.dispose()` tears down all five sub-renderers, the
`CameraController`, the `EffectComposer`, and the `WebGLRenderer` itself,
and removes the canvas from the DOM — called from
`SimulationViewport.tsx`'s `useEffect` cleanup on unmount.

### 60 FPS ref-driven 3D annotations

`PulsarScene.getAnnotationScreenPositions()` projects six 3D anchor points
(Spin Axis, Magnetic Axis, Polar Cap, Observer, Light Cylinder,
Schwarzschild Radius) into 2D screen space every frame.
`SimulationViewport.tsx` writes the resulting `{x, y}` directly to each
annotation pill's `style.transform` via a `ref`, bypassing React's
`setState`/reconciliation entirely so the pills stay pixel-locked to the 3D
scene at full animation-frame rate. React `setState` (`setTelemetry`) is
only called every 3rd frame, for the much lower-frequency FPS/phase/time
readout.

## 4. React observatory dashboard (`src/ui/*`)

`Dashboard.tsx` lays out the viewport, a collapsible inspector drawer with
7 tabs (Parameters, Observer, Pulse, Relativity, Data, Presets, Layers), a
pulse-oscilloscope dock, and a bottom transport dock (play/pause, reset,
time-scale slider + speed pills, camera presets, fullscreen, HUD toggle,
unit-system selector). `App.tsx` owns the single `Pulsar` instance (in a
`useRef`, so it survives React re-renders without recreating simulation
state) and the `PulsarScene` reference.

### `window.__PULSAR_API__` automation interface

`src/ui/automationApi.ts` defines `PulsarApi` and
`attachPulsarApi()`/`detachPulsarApi()`, which `App.tsx` wires up in a
`useEffect`. This exposes a fully synchronous, typed surface
(`loadPreset`, `setParams`, `setVisualOptions`, `setRelativity`,
`setWavelengthMode`, `setStochastic`, `setTimeScale`, `setPaused`,
`setPhase`, `setActiveTab`, `setHudMode`, `setShowAnnotations`,
`setPulseDockVisible`, `setUnitSystem`, `flyCamera`, `setCameraPreset`,
`orbitCamera`, `getState`) at `window.__PULSAR_API__`, used by
`scripts/verify_browser.py` for deterministic Playwright-driven E2E
verification and documentary scene recording — every setter
synchronously side-effects the live React/Pulsar state, so a script can
`loadPreset('crab')` then immediately screenshot without waiting on React's
render cycle to "catch up."

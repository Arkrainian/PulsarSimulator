# PROJECT PULSAR

A scientifically rigorous, real-time 3D pulsar simulator. PULSAR models a
rotating, magnetized neutron star — its structure, magnetosphere, emission
geometry, and (optionally) Schwarzschild general-relativistic light bending —
entirely in SI units, and renders the result with a WebGL2 Three.js scene and
a live observatory-style React dashboard.

## Scientific philosophy

PULSAR is built on one rule: **physical accuracy over spectacle**. Every
numeric readout in the UI is computed by a headless physics core
(`src/simulation/*`) with no rendering dependency, using real SI constants
and peer-reviewed formulas (see [docs/SOURCES.md](docs/SOURCES.md)). Where
the simulator approximates — a vacuum dipole instead of a force-free plasma
magnetosphere, Schwarzschild instead of Kerr, a phenomenological pulse-jitter
model instead of first-principles plasma turbulence — that approximation is
disclosed in-app (provenance badges, a "Model Scope & Limitations" panel) and
documented exhaustively in
[docs/ASSUMPTIONS_AND_LIMITATIONS.md](docs/ASSUMPTIONS_AND_LIMITATIONS.md).
Visualized emission beams are explicit false-color scientific visualizations,
never implied to be true visible light (see
[docs/PHYSICS.md](docs/PHYSICS.md)).

## Key features

- **SI physics core** (`src/simulation/*`, `src/utils/*`) — headless,
  render-independent modules for neutron-star structure, rotation,
  magnetic-dipole spin-down, Schwarzschild relativity, emission-beam shape,
  observer geometry, and phase-folded pulse profiles.
- **3D WebGL2 visualization** (`src/rendering/*`) — a Three.js scene with a
  shader-driven neutron star surface, dual emission-beam cones, dipole field
  lines, Flamm's-paraboloid spacetime embedding, RK4-integrated bent photon
  geodesics, and a documentary-style camera system.
- **6 real pulsar presets** (`src/data/pulsarPresets.ts`) — PSR B1919+21
  (the first pulsar ever discovered), the Crab Pulsar, the Vela Pulsar, PSR
  J1748-2446ad (716 Hz, the fastest-spinning pulsar known), PSR J0740+6620
  (the most massive precisely measured neutron star), and PSR B1913+16 (the
  Hulse-Taylor binary) — each with literature citations and a per-parameter
  measured/derived/assumed provenance table.
- **Schwarzschild GR mode** — RK4-integrated null geodesics for both surface
  emission and flyby photons, the Beloborodov (2002) light-bending
  approximation, and Flamm's paraboloid spatial embedding.
- **Live pulse oscilloscope** — a real-time scrolling intensity trace and a
  phase-folded pulse-profile view with W50/W10 duty-cycle brackets.
- **Observatory dashboard** (`src/ui/*`) — 7 tabs (Parameters, Observer,
  Pulse Analysis, Relativity, Scientific Data, Preset Library, Visual
  Layers), SI/ASTRO/CGS unit switching, and a Playwright-automatable
  `window.__PULSAR_API__` surface.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full module
breakdown and rendering pipeline.

## Prerequisites

- Node.js 18+ and npm.
- A WebGL2-capable browser for the visualization (the physics core and UI
  dashboard remain fully functional even if WebGL2 is unavailable — see
  `src/ui/SimulationViewport.tsx`'s fallback).

## Installation, running, and testing

```bash
npm install          # install dependencies
npm run dev           # start the Vite dev server (hot reload)
npm run build         # tsc --noEmit type-check, then production build
npm run preview        # preview the production build
npm run test           # run the Vitest suite (92/92 tests, 10 test files)
npm run test:watch      # run Vitest in watch mode
npm run typecheck        # tsc --noEmit only
```

## Directory layout

```
/src
  /simulation   headless SI physics core (NeutronStar, RotationModel,
                MagneticField, Relativity, EmissionModel, ObserverModel,
                PulseProfile, Pulsar orchestrator)
  /rendering    Three.js WebGL2 scene and sub-renderers (StarRenderer,
                MagneticFieldRenderer, BeamRenderer, RelativityRenderer,
                ReferenceGuidesRenderer, CameraController, PulsarScene)
  /ui           React observatory dashboard (Dashboard, SimulationViewport,
                ParameterControls, ObserverPanel, RelativityPanel,
                ScientificPanel, PresetLibrary, PulseGraph, automationApi)
  /data         pulsarPresets.ts — 6 real pulsars with citations/provenance
  /utils        constants.ts (CODATA/IAU constants, Vec3 math), units.ts
/tests          Vitest suites: physics/, rendering/, ui/
/docs           11 authoritative documentation files (see docs/README.md)
  /reviews      NVIDIA Nemotron Ultra independent review audit trail
/scripts        verify_browser.py (Playwright live browser verification),
                nemotron_audit.py
/recordings     /verification — browser_verification.json + screenshots
/video          documentary video deliverables (if present)
```

## Documentation

Start at [docs/README.md](docs/README.md) for the full documentation index
and recommended reading paths for educators, astrophysicists/reviewers, and
software engineers. Direct links:

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/PHYSICS.md](docs/PHYSICS.md)
- [docs/MATHEMATICAL_MODELS.md](docs/MATHEMATICAL_MODELS.md)
- [docs/RELATIVITY.md](docs/RELATIVITY.md)
- [docs/NUMERICAL_METHODS.md](docs/NUMERICAL_METHODS.md)
- [docs/VALIDATION.md](docs/VALIDATION.md)
- [docs/USER_GUIDE.md](docs/USER_GUIDE.md)
- [docs/ASSUMPTIONS_AND_LIMITATIONS.md](docs/ASSUMPTIONS_AND_LIMITATIONS.md)
- [docs/SOURCES.md](docs/SOURCES.md)

Video documentary deliverables, if produced, live in `/video`.

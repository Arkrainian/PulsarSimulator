# Validation Report

## Automated test suite

Running `npm run test` (Vitest) executes **92/92 tests passing** across
**10 test files**:

| Test file | Tests | Covers |
|---|---|---|
| `tests/physics/constants.test.ts` | 6 | CODATA/IAU constant values, unit conversions |
| `tests/physics/neutronStar.test.ts` | 14 | Structure, compactness, redshift, Lattimer & Schutz moment of inertia, validation messages |
| `tests/physics/rotation.test.ts` | 11 | Light cylinder, Haensel Keplerian frequency, Kerr spin indicator, Morsink oblateness |
| `tests/physics/magneticField.test.ts` | 11 | Dipole field, polar cap, vacuum/force-free spin-down, Spitkovsky 1.5×/3.0× ratios |
| `tests/physics/relativity.test.ts` | 18 | Schwarzschild geodesics, Beloborodov relation, Flamm's paraboloid, Einstein weak-field limit |
| `tests/physics/observerPulse.test.ts` | 5 | Observer geometry, emission-angle mapping, pulse-profile geometry |
| `tests/physics/pulsarOrchestrator.test.ts` | 9 | `Pulsar` substepping, anti-aliasing cap, deterministic stochastic layer |
| `tests/physics/pulsarPresets.test.ts` | 7 | All 6 presets load, compute without error, and stay within validation bounds |
| `tests/rendering/coordinates.test.ts` | 2 | `physicsToThreeJS` handedness/determinant, rigid-body transform consistency |
| `tests/ui/Dashboard.test.tsx` | 9 | Dashboard tabs, parameter sliders, automation API, unit-system switching |
| **Total** | **92** | |

`npm run typecheck` (`tsc --noEmit`) passes with zero errors; `npm run
build` runs the same type-check before the Vite production build.

## Analytical & limiting-case verification table

| Check | Expected | Verified by |
|---|---|---|
| Einstein weak-field deflection `Δφ = 4GM/(bc²) = 2r_s/b` | Flyby-ray RK4 deflection converges to this for `b ≫ r_s` | `tests/physics/relativity.test.ts` |
| Beloborodov (2002) vs. RK4 surface-geodesic agreement | Closed-form emission-angle map agrees with full geodesic integration for the surface-visibility boundary | `tests/physics/relativity.test.ts` |
| Spitkovsky (2006) force-free/vacuum spin-down ratios | `L_FF(α=0)/L_vac(α=90°) = 1.5`, `L_FF(α=90°)/L_vac(α=90°) = 3.0` | `tests/physics/magneticField.test.ts` |
| Haensel et al. (2009) Keplerian break-up benchmark | `f_K(1.4 M_sun, 10 km) ≈ 1080 Hz`; PSR J1748-2446ad's 716 Hz stays safely below its own `f_K` | `tests/physics/rotation.test.ts` |
| Rigid-body 3D coordinate alignment | `physicsToThreeJS` is a determinant-+1 permutation; star/magnetic-frame rigid-body hierarchy stays consistent to `1e-12` | `tests/rendering/coordinates.test.ts` |
| Pulse frequency identity | `rotation.frequencyHz === 1/periodS` exactly | `tests/physics/rotation.test.ts` |

## Independent NVIDIA Nemotron Ultra review audit trail

Model: `nvidia/nemotron-3-ultra-550b-a55b`. Nemotron is used as an
**independent, read-only second opinion**; every finding was re-verified
against the actual TypeScript source and, where accepted, remediated and
regression-tested before being closed — per the project's Nemotron review
workflow, no finding is trusted or acted on without that verification step.

### Phase 2 — Pre-Implementation Review

Before physics code was written, the full scientific specification was
reviewed by Nemotron (`docs/reviews/phase2_scientific_spec.md`,
`phase2_spec_prompt.md`) and Antigravity's disposition of each point was
logged in `docs/reviews/phase2_resolution.md`, catching spec-level issues
before any implementation cost was sunk.

### Phase 4 — Physics Code Audit

Full audit of the headless SI physics modules
(`docs/reviews/phase4_physics_code_audit.md`), with Antigravity's
independent first-principles verification and remediation plan in
`docs/reviews/phase4_physics_resolution.md`. Verdict: solid foundation
(consistent SI units, mathematically sound Schwarzschild geodesic
integrators, correctly implemented Beloborodov relation, correct
dual-pole pulse summation), but **three Critical and several Major**
issues required fixing:

| # | Finding | Severity | Resolution |
|---|---|---|---|
| 1 | **Haensel mass-shedding frequency off by ~31,623×** — `RotationModel.ts` divided `10000` (meant to be in meters) by `radiusKm` (in km) instead of `10/radiusKm`, inflating the Keplerian break-up limit by a factor of `1000^1.5 ≈ 31,623` | Critical | Fixed to `1080·√(M_sun)·(10/radiusKm)^1.5`; this is the real bug this review caught, confirmed independently by Antigravity against Haensel, Zdunik, Bejger & Lattimer (2009) Eq. (12)/(3.13) before being accepted |
| 2 | Flyby-ray initial derivative used a flat-space expression at finite `startR`, biasing the deflection angle even for large `startR` | Critical | Replaced with the exact Schwarzschild first integral `du/dφ = +√(1/b² − u₀²(1−r_s u₀))` (Antigravity corrected a sign-convention slip in Nemotron's own suggested snippet before applying it) |
| 3 | Surface-geodesic `φ > 100π` termination guard could misclassify strongly bent but still-escaping rays as captured | Critical | Removed the angle cap; replaced with exact `u→0` asymptote interpolation plus a `maxSteps`-exhaustion fallback that conservatively classifies indeterminate winding orbits as captured |
| 4 | Moment-of-inertia GR fit lacked a literature citation | Major | Citation to Lattimer & Schutz (2005, ApJ 629, 979) added, with the ~3–5% realistic-EOS scatter documented |
| 5 | Polar cap radius used the small-angle approximation `R·θ_pc` instead of the exact `R·sinθ_pc` | Major | Fixed to `R·sin(polarCapHalfAngleRad)` |
| 6 | Oblateness estimate used bare `β_eq²`, missing the compactness factor | Major | Replaced with the Morsink et al. (2007) leading-order estimate `0.65·ω²R³/(GM)` |
| 7 | Substepping/`stochasticEnabled` wiring needed tightening | Minor | `maxSubstepS` tightened to `periodS/48`; `stochasticEnabled` wired into `Pulsar.step()` with deterministic per-rotation modulation |

Antigravity additionally performed independent **first-principles
literature verification of false positives** Nemotron did not flag as
issues but which were checked anyway — e.g. confirming the `MU_0` exact
pre-2019 reference value remains standard practice and introduces
negligible numerical impact, and that the dual-pole pulse-profile
summation correctly produces interpulses from geometry alone.

### Phase 4 — Post-Fix Verification

A second, independent Nemotron pass over the corrected code
(`docs/reviews/phase4_postfix_verification.md`). **Verdict: PASS WITH
MINOR NOTES.** All five Critical/Major findings were confirmed properly
fixed, matching the cited literature with no regressions. Two
non-blocking documentation-only notes were raised (an oblateness
comment's phrasing, and a substepping-cap edge case at extreme
`timeScale` values that was subsequently addressed by the `periodS/48`
tightening and the `MAX_SUBSTEPS_PER_FRAME = 512` cap described in
[NUMERICAL_METHODS.md](NUMERICAL_METHODS.md)) — **zero critical or major
issues remained open** after this pass.

## Live browser WebGL2 and performance verification

`scripts/verify_browser.py` drives a real headless Chromium instance
(via Playwright, with `--use-gl=angle --use-angle=d3d11 --enable-webgl
--ignore-gpu-blocklist` for genuine GPU-accelerated WebGL2) against a
production `vite preview` build, exercising the live
`window.__PULSAR_API__` automation surface. Recorded results
(`recordings/verification/browser_verification.json`):

- WebGL2 canvas confirmed present and sized correctly (`1560×1080`
  device-pixel canvas for a 1920×1080 viewport, reflecting devicePixelRatio
  scaling capped at 2).
- **Zero console errors, zero page errors.**
- Rotation phase confirmed to actually advance over a 1-second wall-clock
  interval (`rotation_advances: true`), proving the simulation loop is
  genuinely running, not frozen.
- Measured frame rate: **59.96 FPS** at 1920×1080 on Chromium WebGL2
  (`measured_fps: 59.96402158707008`).
- Preset switching verified live: loads the Crab Pulsar with the
  Relativity tab/camera preset active (Flamm's paraboloid + photon
  geodesics visible), the Vela Pulsar in X-ray wavelength mode with a
  clean-HUD surface close-up, and PSR J1748-2446ad with the Pulse
  Analysis tab active, confirming its spin frequency reads back as
  **716.36 Hz** (`msp716_freq_hz: 716.36`) — matching the catalogued
  716.355 Hz to within display rounding.
- Five diagnostic screenshots captured to `recordings/verification/`
  (`01_dashboard_overview.png` through `05_presets_overview.png`) for
  visual inspection of the dashboard overview, Crab relativity view, Vela
  X-ray surface close-up, MSP716 pulse-analysis view, and the preset
  library.

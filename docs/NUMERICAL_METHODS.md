# Numerical Methods

## RK4 integration of Schwarzschild null geodesics (`src/simulation/Relativity.ts`)

Both geodesic integrators advance the Binet-form ODE
`d²u/dφ² + u = 3 M_g u²` (state `[u, du/dφ]`) with classical 4th-order
Runge-Kutta (`rk4Step()`), stepping in the azimuthal angle φ rather than
an affine parameter — a natural choice since φ is monotonic along an
unbound or orbiting photon trajectory in the equatorial plane.

### Surface rays (`integrateSchwarzschildNullGeodesicSurface`)

- **Step size**: caller-supplied `stepPhi` (`computeGravitationalLensingRays`
  uses `stepPhi = 0.001` rad).
- **Initial conditions**: `u₀ = 1/R`; `du/dφ|₀` from the exact surface
  first integral (see [RELATIVITY.md](RELATIVITY.md)).
- **Analytic radial-ray limit**: for `θ_emit < 1e-4` rad, the ray is
  returned immediately as an undeflected straight line `{(R,0), (maxR,0)}`
  with `deflectionAngleRad = 0`, avoiding a `tan(0)` division in the
  initial-slope formula.
- **Tangent-emission handling**: for `|θ_emit − π/2| < 1e-6`, `du/dφ|₀` is
  set to exactly `0` (the tangent case), since `1/tan(π/2) = 0` and the
  general formula would otherwise suffer floating-point noise near the
  singularity.
- **Termination guards**:
  - **Capture**: `u ≥ u_capture = 1/r_s` → `escaped = false`.
  - **Escape (asymptotic infinity)**: rather than treating a finite
    display radius as "escaped," the integrator defines escape as
    `u → 0` exactly, and **linearly interpolates** between the last two
    steps (`u_prev > 0`, `u ≤ 0`) to find the precise φ at which `u`
    crosses zero (`psiInfRad`), avoiding truncation bias from the
    discrete step size. (`maxR` only controls which intermediate points
    are *recorded* for the visual point list — integration continues past
    it to the true asymptote.)
  - **Indeterminate orbits**: if `maxSteps` (2,000,000) is exhausted
    without a clean capture or escape — which happens for rays winding
    indefinitely near the photon sphere — the ray is conservatively
    classified as captured (`escaped = false`) rather than silently
    reporting a truncated, biased `psiInfRad` as if it were a real
    escape angle.

This replaced an earlier `φ > 100π` angle-cap termination rule, which the
Phase 4 Nemotron audit flagged as capable of misclassifying strongly bent
*but still escaping* rays (which can wind many times near the photon
sphere before escaping) as captured — see
[VALIDATION.md](VALIDATION.md).

### Flyby rays (`integrateSchwarzschildFlybyRay`)

- **Initial conditions**: at `r = startR`, `u₀ = 1/startR`,
  `φ₀ = arcsin(min(1, b/startR))`, and `du/dφ|₀` from the **exact**
  Schwarzschild first integral (see [RELATIVITY.md](RELATIVITY.md)), not
  the flat-space approximation.
- **Exit-angle interpolation**: after periapsis, once `u` falls back to
  `u₀` (the same radius it started at — confirming the ray has receded
  back out to `startR`), the code linearly interpolates between the
  surrounding two steps to find the exact crossing φ
  (`exactExitPhi`), rather than using the step at which the discrete
  threshold was first crossed. The total deflection angle is then
  `exactExitPhi + φ₀ − π`.
- Termination: capture (`u ≥ 1/r_s`) or escape (`u ≤ 0` / non-finite),
  each similarly interpolated for sub-step precision.
- `RelativityRenderer.rebuildGeodesics()` drives this with impact
  parameters at `1.2×`, `1.6×`, `2.2×`, `3.2×` the critical impact
  parameter `b_crit`, from `startR = 40R`, with `maxSteps = 200,000` and
  `stepPhi = 0.0005`.

## Anti-aliasing substepping (`Pulsar.step()`)

A single `requestAnimationFrame` callback can correspond to a large
simulated time interval when `timeScale` is high (fast-forward) or the
spin period is very short (millisecond pulsars). Advancing phase in one
large jump would alias the waveform — sampling the pulse profile too
coarsely to catch narrow pulses. `Pulsar.step(dtRealS)` instead:

1. Computes `dtSim = dtRealS * timeScale`.
2. Computes a sub-step cap `maxSubstepS = params.periodS / 48` — i.e. no
   single integration step may advance phase by more than `360°/48 =
   7.5°`.
3. Computes `steps = min(MAX_SUBSTEPS_PER_FRAME, max(1,
   ceil(|dtSim| / maxSubstepS)))`, with `MAX_SUBSTEPS_PER_FRAME = 512`.
4. Divides `dtSim` evenly into `steps` sub-steps, advancing `phiRad` and
   pushing one `timeSeries` sample per sub-step.

This guarantees ≥48 phase samples per rotation for any frame as long as
the implied sub-step count stays under the 512/frame cap (i.e. as long as
`dtRealS·timeScale ≲ 10.7 P`); beyond that bound the 512-substep ceiling
takes priority to bound per-frame CPU cost, which is the documented
trade-off this scheme makes between guaranteed anti-aliasing and worst-case
frame time at extreme fast-forward settings.

## Deterministic seeded PRNG (mulberry32-style)

Two independent implementations of the same mulberry32-style integer hash
mix exist in the codebase, both documented as such:

- `Pulsar.ts`'s private `seededRandom(seed)` — a single-shot hash (no
  internal state carried between calls): `t = (seed + 0x6d2b79f5)|0`, then
  the standard mulberry32 xorshift-multiply mixing steps, returned as a
  `[0,1)` float. `Pulsar.stochasticFactorForRotation(rotationIndex)` calls
  it with `2·rotationIndex+1` (the null-pulse draw) and `2·rotationIndex+2`
  (the jitter draw), so a given rotation index always produces the same
  pair of draws **regardless of frame rate or how `step()` happens to be
  chunked into sub-steps** — determinism is keyed purely on the integer
  rotation index, not on wall-clock timing.
- `PulseProfile.ts`'s exported `createSeededRng(seed)` — the same
  mulberry32 algorithm, but returning a stateful generator closure (`a` is
  mutated across calls) for use by `generatePulseTimeSeries()`'s
  per-pulse jitter/nulling and `randNormal()`'s Box-Muller transform.
- `ReferenceGuidesRenderer.ts` also defines its own local `mulberry32()`
  (seed `1337`) purely for the decorative background starfield's star
  positions/colors — not part of the physics PRNG, included here only for
  completeness.

Disabling stochasticity (`stochasticEnabled = false`) makes
`stochasticFactorForRotation()` return exactly `1.0` unconditionally, so
the waveform is bit-identical, perfectly periodic pulse-to-pulse with zero
stochastic layer — this exact-1.0 fallback is itself covered by
`tests/physics/pulsarOrchestrator.test.ts`.

## Phase-folded waveform sampling

`computePhaseFoldedProfile()` samples the pulse profile at `binCount`
(default 360) evenly spaced phase bins over `[0, 2π)`. The live
oscilloscope's folded view and `computePulseMetrics()`'s W50/W10
measurement both operate on this fixed 360-bin array.

`PulseProfile`'s `generatePulseTimeSeries()` additionally supports a
512-bin-equivalent continuous resampling via `intensityAtPhase()`
(`Pulsar.ts`), which **linearly interpolates** between the two nearest of
the profile's 360 phase bins for any arbitrary continuous phase — this is
what lets the live oscilloscope and the 3D scene's observer pulse-ring
glow read a smooth intensity value at exactly the current simulated phase,
rather than being limited to 360 discrete steps.

`computePulseMetrics()`'s `circularWidthAtFraction()` implements the W50/
W10 measurement as a **circular walk**: starting at the profile's peak
bin, it walks outward (right, then left) bin-by-bin until intensity drops
below the target fraction of peak, then **linearly interpolates** between
the last bin above threshold and the first bin below it to get a
sub-bin-precision crossing phase. Because the walk wraps modulo `n` (the
bin count), this works correctly even when the half-maximum crossing
wraps past phase `0`/`2π`.

## Scene unit normalization

`SCENE_RADIUS_REFERENCE_M = 12000` (`src/rendering/types.ts`): **1 scene
unit = 12 km**, so a canonical 12 km neutron star renders with
`sceneRadiusFromPhysicalRadius(12000) = 1.0`. All renderers
(`StarRenderer`, `BeamRenderer`, `MagneticFieldRenderer`,
`RelativityRenderer`, `ReferenceGuidesRenderer`) divide physical meters by
this same reference before constructing WebGL geometry. This keeps every
on-screen quantity — from the 12 km stellar surface up to light-cylinder
radii that can be hundreds of kilometers for slow pulsars, or display-
clamped at `MAX_DISPLAY_LIGHT_CYLINDER_UNITS = 12` scene units for
millisecond pulsars — within a numeric range that stays well inside
32-bit WebGL floating-point precision (roughly 7 significant decimal
digits), rather than working in raw meters where a light-cylinder radius
of `10⁷`–`10⁸` m next to a 12,000 m stellar radius would otherwise strain
single-precision GPU buffers and vertex-shader math.

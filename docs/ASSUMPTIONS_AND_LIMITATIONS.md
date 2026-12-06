# Assumptions and Limitations

An honest accounting of what in PULSAR is exact physics within its stated
model scope, what is a validated but simplified approximation, and what is
purely illustrative. This document exists so no reader mistakes a visual
flourish for a scientific claim.

## Scientifically grounded / exact within model scope

These are implemented as exact closed-form physics (not fits or
approximations), each correct by construction given its inputs:

- Mass-radius-temperature structural relations: Schwarzschild radius,
  compactness, Buchdahl limit, photon sphere, Newtonian and GR surface
  gravity, escape velocity, gravitational redshift (`NeutronStar.ts`).
- The point-dipole magnetic field equation `B(r)` and all dipole-geometry
  consequences derived from it (polar cap angle/radius, field-line
  shapes) (`MagneticField.ts`).
- Stefan-Boltzmann thermal luminosity and Wien's displacement law
  (`NeutronStar.ts`).
- The Schwarzschild null-geodesic equation and its RK4 integration,
  including the exact first-integral initial conditions for both surface
  and flyby rays (`Relativity.ts`) — see
  [NUMERICAL_METHODS.md](NUMERICAL_METHODS.md).
- Rotating-vector-model observer geometry: pole vectors, viewing angles,
  impact parameters β/β_inter (`ObserverModel.ts`).
- Phase-folded dual-pole pulse-profile summation and its W50/W10/duty-cycle
  measurement (`PulseProfile.ts`).
- The `physicsToThreeJS` coordinate transform and rigid-body transform
  hierarchy (determinant +1, exact — see
  [ARCHITECTURE.md](ARCHITECTURE.md)).

## Validated approximations

Each of these is a deliberate, named simplification of the true physics,
chosen because the exact treatment is either an open research problem,
computationally impractical for a real-time simulator, or simply outside
this project's declared scope — and each has been checked against its
cited source or against limiting-case agreement with a more exact model:

- **Centered vacuum dipole vs. force-free plasma magnetosphere.** Real
  pulsar magnetospheres are filled with corotating plasma that modifies
  the field geometry and spin-down torque away from the vacuum-dipole
  prediction. PULSAR implements both the vacuum (`vacuumSpinDownLuminosityW`)
  and Spitkovsky (2006) force-free (`forceFreeSpinDownLuminosityW`)
  spin-down luminosities side by side specifically so the size of this
  approximation is visible, rather than silently picking one.
- **Schwarzschild vs. Kerr/Hartle-Thorne spacetime.** The relativistic
  baseline is non-rotating. See [RELATIVITY.md](RELATIVITY.md) for the
  quantitative disclosure (`dimensionlessKerrSpin`, `oblatenessEstimate`)
  of how large the omitted rotating-spacetime terms are for any given
  configuration — these grow significant specifically for the fastest
  millisecond pulsars.
- **Beloborodov (2002) light-bending approximation.** Used in place of a
  full per-pixel geodesic integration for the pulse-profile emission-angle
  map, because it is a closed-form, well-validated approximation to the
  exact Schwarzschild light-bending relation suitable for real-time
  evaluation at 360 phase bins per frame; the full RK4 geodesic integrator
  is still used directly for the 3D-rendered photon-geodesic fans.
- **Lattimer & Schutz (2005) EOS-averaged moment-of-inertia fit.** The
  true moment of inertia of a neutron star depends on its (currently
  unknown) equation of state. The universal fit used here is accurate to
  roughly 3–5% across realistic EOS choices, not exact for any specific
  one.
- **Haensel et al. (2009) Keplerian break-up frequency fit.** An empirical
  GR fit to numerical mass-shedding calculations, not a closed-form exact
  result; it replaces a far simpler (and far less accurate) Newtonian
  estimate also exposed for comparison (`keplerianFreqNewtonianHz`).
- **Morsink et al. (2007) leading-order oblateness estimate.** PULSAR uses
  only the leading-order term `0.65·ω²R³/(GM)` of the full Morsink fit,
  which also includes a compactness correction term; this is a deliberate
  order-of-magnitude indicator, not a precision oblateness calculation —
  stated explicitly in the live UI's "Model Scope & Limitations" box.

## Illustrative / phenomenological visualizations

These exist purely to make the simulation legible and are explicitly
**not** claims about measured or derived physical quantities:

- **False-color radio/X-ray/thermal/composite emission beams and surface
  hotspots.** No pulsar glows visibly; every wavelength mode is labeled
  on-screen as a false-color stand-in for invisible radiation (see
  [PHYSICS.md](PHYSICS.md)).
- **Procedural crust micro-texture and the `crustPalette()` color ramp**
  (`StarRenderer.ts`'s shader). The fragment shader's own comment states
  this is "deliberately NOT a literal blackbody fit" — real neutron-star
  crust temperatures (10⁵–10⁷ K) all sit deep in the UV/X-ray tail of
  Planck's law and would render as flat white; the piecewise color ramp
  trades spectral literalism for dramatic, readable hue separation.
- **Uncalibrated intrinsic radio luminosity flux scale.** `distanceScaledFlux()`
  applies correct inverse-square (`1/D²`) distance falloff, but its
  absolute normalization is not calibrated to real flux-density (Jy)
  units — only *relative* comparisons across distance or geometry changes
  are physically meaningful, not absolute flux values.
  `ObserverModel.ts` documents this explicitly as "not calibrated to real
  Jy flux units."
- **Stochastic pulse-to-pulse jitter and nulling.** The optional
  stochastic amplitude/timing variation layer
  (`Pulsar.stochasticFactorForRotation()`, `PulseProfile.
  generatePulseTimeSeries()`) is a deterministic-but-arbitrary seeded
  random modulation, not a first-principles plasma-turbulence or
  magnetospheric-instability model — the Observer tab labels it "a
  phenomenological stochastic approximation (not a first-principles
  magnetospheric plasma simulation)" verbatim.
- **Clamped visual light-cylinder display radius.** When `R_LC ≫ 12·R`
  (true for most non-millisecond pulsars — e.g. PSR B1919+21's ~1.3 s
  period gives a light cylinder many thousands of kilometers out), the
  rendered light-cylinder ring is clamped to
  `MAX_DISPLAY_LIGHT_CYLINDER_UNITS = 12` scene units
  (`PulsarScene.ts`, `ReferenceGuidesRenderer.ts`) so it stays on-screen
  and legible; its rendered position is therefore a *display convenience*
  for slow pulsars, not the true-to-scale light-cylinder distance (the
  true value is always available as the exact `R_LC = c/ω` readout in the
  Scientific Data / Relativity tabs).
- **Minimum readable polar-cap visual floor.** `StarRenderer.ts`'s shader
  clamps the rendered polar hotspot's angular radius to
  `MIN_HOTSPOT_ANGLE_RAD = 0.12` rad so the true (often much smaller)
  polar cap stays visible on screen at typical camera distances; the
  exact `polarCapRadiusM`/`polarCapHalfAngleRad` values are unaffected and
  remain available as precise readouts.

## Real pulsar parameter provenance

Every one of the 6 presets in `src/data/pulsarPresets.ts` tags each
parameter `measured` / `derived` / `assumed` with an uncertainty string
and note (surfaced in the Preset Library tab's provenance table). Summary
by object:

| Preset | Measured | Derived | Assumed |
|---|---|---|---|
| **PSR B1919+21** | spin period (pulsar timing, <1e-10 s) | equatorial B-field (from spin-down formula) | mass, radius, surface temperature (canonical values), magnetic inclination, distance (DM-based, ~factor of 2) |
| **Crab Pulsar** | spin period, distance (~2 kpc, expansion parallax) | equatorial B-field | mass, radius, surface temperature, magnetic inclination (model-dependent) |
| **Vela Pulsar** | spin period, distance (VLBI parallax, ±18 pc) | equatorial B-field, magnetic inclination (X-ray torus/jet fits — "indicative, not a precision measurement") | mass, radius, surface temperature |
| **PSR J1748-2446ad** | spin period/frequency (716.355 Hz, radio timing), distance (Terzan 5, ~10%) | — | mass, radius, surface temperature, equatorial B-field (**Ṗ is unmeasured** — contaminated by the globular cluster's gravitational acceleration, so the field cannot be spin-down-derived; a typical recycled-MSP value is assumed instead), magnetic inclination |
| **PSR J0740+6620** | mass (±0.07 M_sun, Shapiro delay), radius (NICER pulse-profile modeling, +1.30/−0.98 km), spin period, distance (~4%, radio timing parallax) | — | surface temperature, equatorial B-field (Ṗ not included here), magnetic inclination |
| **PSR B1913+16 (Hulse-Taylor)** | mass (±0.001 M_sun, relativistic binary timing), spin period (<1e-10 s), distance (~10%) | equatorial B-field | radius, surface temperature, magnetic inclination |

Across all 6 presets, **`timeScale` is always `assumed`** — it is a
visualization convenience chosen for smooth on-screen rotation, never a
physical quantity, and every preset's provenance entry says so explicitly.

Full literature citations for every preset are in
[SOURCES.md](SOURCES.md).

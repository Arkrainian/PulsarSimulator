# Relativity: The Schwarzschild Model

All relativistic visualization in PULSAR (`src/simulation/Relativity.ts`)
uses the **Schwarzschild** metric — the exact vacuum solution for a
non-rotating, spherically symmetric mass — as its baseline. This document
derives every formula used, and then quantifies exactly where that
baseline breaks down for a real, rotating pulsar.

## Schwarzschild spacetime and exterior geometry baseline

The Schwarzschild metric describes the vacuum spacetime outside a static,
spherically symmetric mass `M`. Its defining length scale is the
**Schwarzschild radius** `r_s = 2GM/c²` (`NeutronStar.schwarzschildRadiusM`).
PULSAR models the neutron star as the *interior* boundary of this exterior
solution: all geodesics and redshift formulas below apply only in the
vacuum region `r ≥ R` outside the stellar surface.

- **Compactness**: `C = r_s/R = 2GM/(Rc²)`.
- **Buchdahl limit**: `C < 8/9` for any static, physical fluid star
  (`BUCHDAHL_COMPACTNESS_LIMIT`); at or above this, no equation of state
  can support the star against collapse.
- **Photon sphere**: `r_photon = 1.5 r_s` — the radius at which a photon
  moving tangentially would, in principle, orbit the mass indefinitely.
- **Critical impact parameter**: a photon from infinity with impact
  parameter below
  `b_crit = (3√3/2) r_s`
  (`criticalImpactParameterM()`) is captured; above it, it is deflected but
  escapes.

## Gravitational redshift and the two distinct factors

The gravitational redshift factor is
`1+z = (1 − C)^(−1/2)` (`gravitationalRedshiftOnePlusZ`).

This single factor is applied to **two physically different quantities**,
and PULSAR keeps them conceptually (if not numerically) distinct:

1. **Photon energy / wavelength (an energy redshift)**: each photon loses
   energy climbing out of the potential well, so a locally emitted
   wavelength λ is observed at infinity as `λ_∞ = λ·(1+z)` — this is why
   `wienPeakInfinityM = wienPeakLocalM · (1+z)` (longer, i.e. redder,
   wavelength at infinity).
2. **Proper time vs. coordinate time (a time-dilation redshift)**: the same
   factor `(1+z)` relates the *rate* at which local proper time elapses to
   coordinate time at infinity — an observer at infinity sees local clocks
   (and therefore local temperature-dependent processes) run slow by the
   same factor, which combines with Lorentz-invariant surface brightness
   conservation to produce the temperature and luminosity relations below.

From these:
- **Surface-to-infinity temperature**: `T_∞ = T_surf √(1 − C)` — note this
  uses `√(1−C)`, the *inverse* of `(1+z)`, because temperature (∝ photon
  energy / proper-time rate) redshifts *down* by the same factor photon
  energy redshifts down.
- **Bolometric luminosity**: `L_∞ = L_surf (1 − C)` — luminosity picks up
  **two** factors of `(1−C)`: one from each individual photon's energy
  redshift, and one from gravitational time dilation stretching the
  *rate* at which photons arrive (fewer photons arrive per unit
  coordinate time than were emitted per unit proper time). This is why
  `thermalLuminosityInfinityW = thermalLuminosityLocalW · (1 − C)` uses a
  single power of `(1−C)` multiplying `L_local` which itself already is
  `4πR²σT_surf⁴` — the full accounting is
  `L_∞ = 4πR²σ_SB T_surf⁴ (1−C) = L_local(1−C)`, consistent with combining
  one energy-redshift factor and one time-dilation factor applied to the
  *rate*.

## Exact null geodesic equation (the Binet equation)

Using the standard substitution `u = 1/r`, the Schwarzschild null-geodesic
equation in the orbital plane reduces to the Binet form implemented in
`geodesicDerivative()`:

```
d²u/dφ² + u = 3 M_g u²,     M_g = r_s/2
```

This has a conserved first integral (energy/angular-momentum ratio fixed
along the geodesic):

```
(du/dφ)² = 1/b² − u²(1 − r_s u)
```

where `b` is the photon's impact parameter. PULSAR integrates this
equation with RK4 (`rk4Step()`); see
[NUMERICAL_METHODS.md](NUMERICAL_METHODS.md) for the stepping scheme.

### Surface emission rays

For a photon leaving the stellar surface (`r = R`) at local angle
`θ_emit` from the outward radial normal
(`integrateSchwarzschildNullGeodesicSurface()`):

- Initial `u₀ = 1/R`.
- Initial slope: `du/dφ|₀ = −√(1 − r_s/R) / (R tanθ_emit)` — derived from
  the first integral evaluated at the surface, using the local proper
  radial/tangential photon-momentum split implied by `θ_emit`. The
  radial case `θ_emit → 0` is handled analytically (`du/dφ = 0`, a purely
  radial, undeflected ray) to avoid a `tan(0)` division.
- Weak-field limit: for `C ≪ 1` and large `maxR`, the total deflection
  matches the classic Einstein light-bending formula
  `Δφ_weak = 4GM/(bc²) = 2r_s/b`.

### Flyby rays (incoming from infinity)

For a photon arriving from a finite start radius with impact parameter
`b` (`integrateSchwarzschildFlybyRay()`), the **exact** Schwarzschild first
integral fixes the initial derivative at `u₀ = 1/startR`:

```
du/dφ|₀ = +√(1/b² − u₀²(1 − r_s u₀))
```

(positive sign because `u` is increasing — `r` decreasing — on the
incoming leg). This is deliberately **not** the flat-space approximation
`du/dφ = cos(φ₀)/b`, which omits the `r_s u₀³`-order GR correction term
and introduces a systematic bias in the resulting deflection angle that
does not vanish even at very large `startR` — see
[VALIDATION.md](VALIDATION.md) for the Phase 4 audit finding this fixed.
The total deflection angle for a weak-field flyby (`b ≫ r_s`) converges to
the same Einstein formula `4GM/(bc²) = 2r_s/b`.

## Beloborodov (2002) light-bending relation

Rather than re-integrating a full geodesic for every pixel/phase sample of
the pulse profile, PULSAR uses the closed-form Beloborodov (2002, ApJ 566,
L85) approximation to map an observer's viewing angle ψ (measured from the
star's center) to the local photon emission angle θ_emit at the surface:

```
1 − cos(θ_emit) = (1 − cos ψ)(1 − C)
```

(`beloborodovEmissionCos()`). Because `(1 − C) < 1`, this relation
*compresses* the emission-angle range needed to reach any given observer
angle — equivalently, light bending lets an observer see emission points
that would be geometrically hidden (θ_emit > 90°) in flat space.

### Gravitational visibility beyond 50% of the surface

Solving for the maximum observer angle ψ_max at which *any* part of the
surface remains visible (`beloborodovMaxVisibleAngleRad()`):

```
ψ_max = arccos( −C / (1 − C) )     for C < 0.5
ψ_max = π                            for C ≥ 0.5  (the entire surface visible)
```

For any `C > 0`, `ψ_max > π/2` — i.e. **more than half the stellar
surface** becomes visible to a single distant observer, because light
bending curves rays from the far hemisphere around to the observer. This
is a genuine, well-known general-relativistic effect (not an artifact):
light bending broadens pulse profiles by letting emission from a wider
range of magnetic colatitudes reach the observer than flat-space geometry
would permit, which is exactly why `ScientificPanel.tsx` and
`RelativityPanel.tsx` surface `beloborodovMaxVisibleAngleRad()` as a live
readout, and why the folded pulse-profile view
(`PulseGraph.tsx`) overlays the relativistic profile against a dashed
Newtonian (`relativityEnabled: false`) reference curve so the broadening
is visible directly.

## Flamm's paraboloid: a spatial embedding, not spacetime curvature

`flammParaboloidZ(r, r_s) = 2√(r_s(r − r_s))` (`flammParaboloidZ()`)
computes the classic embedding-diagram height function for the
Schwarzschild **equatorial, constant-time (t = const) spatial slice**. It
answers the question "if I wanted to build a literal 2D rubber-sheet model
whose intrinsic geometry matches a `t=const` equatorial slice of
Schwarzschild spacetime, bent into an ordinary flat 3D room, what shape
would it need?" — nothing more.

This is explicitly **not** a visualization of 4D spacetime curvature
itself (spacetime curvature cannot be drawn as a literal dent in 3D space
— the "rubber sheet" picture is a purely spatial analogy for the *radial*
part of the metric, has no time axis, and is well known among relativists
to be frequently over-interpreted by the public). PULSAR's "Model Scope &
Limitations" panel (`RelativityPanel.tsx`) and the Relativity Layers
section are careful to label it as "Flamm's Paraboloid Spacetime
Embedding" meaning *an embedding of a spatial slice*, consistent with this
clarification; readers should treat it as a visual aid for radial metric
distortion, not as "literally how gravity curves spacetime."

## Explicit limitations for rapid millisecond pulsars

Because PULSAR's relativistic baseline is the exact Schwarzschild (static,
spherical) solution, it necessarily omits every effect that depends on the
star's own rotation. These omissions are deliberate and quantitatively
disclosed, not hidden:

- **Kerr frame-dragging** (`dimensionlessKerrSpin`, `a_* = cIω/(GM²)` in
  `RotationModel.ts`): a fully rotating treatment requires the Kerr metric,
  whose frame-dragging term scales with `a_*`. This is exposed as a live
  readout in `RelativityPanel.tsx` precisely so a user can judge, for
  their current parameters, how large the omitted term would be.
- **Rotational oblateness** (`oblatenessEstimate`, Morsink et al. 2007
  leading-order fit `ΔR/R ≈ 0.65 ω²R³/(GM)`): a rapidly spinning neutron
  star is not a perfect sphere; Schwarzschild assumes it is.
- **Relativistic Doppler boosting and aberration**: photons emitted from a
  polar cap moving at equatorial velocity `v_eq = ωR` relative to a
  distant observer are relativistically beamed and Doppler-shifted. This
  is *not* modeled at all — the Schwarzschild geodesic integrators treat
  the emission point as momentarily static.

**Worked numbers for PSR J1748-2446ad** (716.355 Hz, the fastest known
pulsar, included as a preset with `periodS = 1/716.355 ≈ 1.395 ms`,
canonical `M = 1.4 M_sun`, `R = 12 km`): at this spin rate,
`ω = 2π/P ≈ 4,501 rad/s`, giving `v_eq = ωR ≈ 5.40×10⁴ km/s`, i.e.
`β_eq ≈ 0.18` — nearly a fifth of the speed of light at the equator. This
is comfortably inside `validateRotation()`'s `HIGH_BETA_RELATIVISTIC`
warning band (triggered above `β_eq = 0.1`), meaning relativistic
Doppler/aberration and oblateness corrections, all omitted from the
Schwarzschild baseline, are genuinely significant for this object —
exactly the point `RelativityPanel.tsx`'s live `a_*` and `ΔR/R` readouts
are there to quantify. The simulator's own "Model Scope & Limitations"
text states this directly: for the fastest millisecond pulsars, "the
Schwarzschild baseline should be read as indicative rather than exact."

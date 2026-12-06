# Mathematical Models

Every equation below is implemented verbatim in the named file/function and
covered by `tests/physics/*`. All quantities are SI unless stated.

## Fundamental constants (`src/utils/constants.ts`)

CODATA 2018/2022 and IAU 2015 values:

| Symbol | Constant | Value | Code |
|---|---|---|---|
| `G` | Newtonian gravitational constant | 6.6743×10⁻¹¹ m³ kg⁻¹ s⁻² | `G` |
| `c` | speed of light (exact, SI) | 299,792,458 m/s | `C` |
| `μ₀` | vacuum permeability (exact pre-2019 reference value) | 4π×10⁻⁷ N/A² | `MU_0` |
| `h` | Planck constant (exact, SI) | 6.62607015×10⁻³⁴ J·s | `H_PLANCK` |
| `k_B` | Boltzmann constant (exact, SI) | 1.380649×10⁻²³ J/K | `K_BOLTZMANN` |
| `σ_SB` | Stefan-Boltzmann constant | 5.670374419×10⁻⁸ W m⁻² K⁻⁴ | `SIGMA_SB` |
| `b` | Wien's displacement constant | 2.897771955×10⁻³ m·K | `WIEN_B` |
| `M_sun` | solar mass (IAU 2015 nominal) | 1.98847×10³⁰ kg | `M_SUN` |
| `ρ_nuc` | nuclear saturation density | 2.8×10¹⁷ kg/m³ | `RHO_NUCLEAR` |
| `pc` | parsec (IAU exact) | 3.085677581491367×10¹⁶ m | `PARSEC` |
| `ly` | Julian light year | 9.4607304725808×10¹⁵ m | `LIGHT_YEAR` |

Unit conversions (`src/utils/units.ts`): solar masses ↔ kg, km ↔ m, Gauss ↔
Tesla (`TESLA_TO_GAUSS = 1e4`), parsecs/light-years ↔ m, and
`formatWithUnitSystem()` for SI/ASTRO/CGS display formatting.

## Structure (`src/simulation/NeutronStar.ts`)

- Volume and mean density: `V = (4/3)πR³`, `ρ_mean = M/V`,
  nuclear-density ratio `ρ_mean/ρ_nuc`.
- Schwarzschild radius: `r_s = 2GM/c²`.
- Compactness: `C = r_s/R = 2GM/(Rc²)`; the half-compactness
  `GM/(Rc²) = C/2` is also exposed as `dimensionlessGMoverRc2`.
- Buchdahl limit: `r_Buchdahl = (9/8) r_s`; any static fluid star with
  `C ≥ 8/9` is unphysical (`BUCHDAHL_COMPACTNESS_LIMIT = 8/9`).
- Photon sphere: `r_photon = 1.5 r_s`.
- Surface gravity: Newtonian `g_N = GM/R²`; GR
  `g_GR = g_N / √(1 − C)`.
- Escape velocity: `v_esc = √(2GM/R)`, `β_esc = v_esc/c`.
- Gravitational redshift: `1+z = (1 − C)^(−1/2)`, `z = (1+z) − 1`.
- Moment of inertia:
  - Rigid uniform sphere: `I_rigid = 0.4 M R²`.
  - **Lattimer & Schutz (2005, ApJ 629, 979)** universal GR fit, with
    `β = GM/(Rc²) = C/2`:
    `I_GR = 0.237 M R² (1 + 2.84 β + 18.9 β⁴)`,
    accurate to within roughly 3–5% across realistic equations of state.
- Thermal radiation:
  - Local Stefan-Boltzmann luminosity: `L_local = 4πR² σ_SB T⁴`.
  - Redshifted surface temperature (as seen at infinity):
    `T_∞ = T_surf √(1 − C)`.
  - Redshifted bolometric luminosity: `L_∞ = L_local (1 − C)`.
  - Wien peak wavelength: `λ_peak,local = b/T`;
    `λ_peak,∞ = λ_peak,local · (1+z)` (redshifted outward).
  - `wienBandLabel()` classifies the redshifted peak into
    gamma-ray/x-ray/ultraviolet/visible/infrared/radio bands for display.

`validateNeutronStarStructure()` raises `BLACK_HOLE_COLLAPSE` if
`R ≤ r_s`, `BUCHDAHL_VIOLATION` if `C ≥ 8/9`, `ULTRA_COMPACT_PHOTON_SPHERE`
if `R < 1.5 r_s`, and `MASS_OUT_OF_TYPICAL_RANGE` outside 1.1–2.2 M_sun.

## Rotation (`src/simulation/RotationModel.ts`)

- Angular velocity: `ω = 2π/P`; spin frequency `f = 1/P`.
- Equatorial velocity: `v_eq = ωR`, `β_eq = v_eq/c`, Lorentz factor
  `γ = 1/√(1 − β_eq²)` (infinite if `β_eq ≥ 1`, which
  `validateRotation()` flags as `SUPERLUMINAL_EQUATOR`).
- **Light cylinder radius**: `R_LC = c/ω`, and
  `lightCylinderInStellarRadii = R_LC/R`.
- Keplerian (mass-shedding) break-up frequency:
  - Newtonian: `f_Kep,Newt = (1/2π) √(GM/R³)`.
  - **Haensel, Zdunik, Bejger & Lattimer (2009, A&A 502, 605)** empirical GR
    fit, with `R_km = R/1000`:
    `f_Kep,Haensel = 1080 √(M/M_sun) · (10/R_km)^1.5` Hz.
    (This is the corrected form — see
    [VALIDATION.md](VALIDATION.md) for the ×31,623 unit-mismatch bug this
    replaced during the Phase 4 Nemotron audit.)
- Rotational kinetic energy: `E_rot = ½ I ω²` (using `I_GR`).
- Dimensionless Kerr spin indicator: `a_* = c I ω / (G M²)`.
- **Morsink et al. (2007, ApJ 663, 1244)** leading-order rotational
  oblateness indicator:
  `ΔR/R ≈ 0.65 · ω² R³ / (GM)`
  (the leading-order term; the full Morsink fit adds a compactness
  correction `+ 0.35·GM/(Rc²)` that this order-of-magnitude indicator
  omits by design — see [RELATIVITY.md](RELATIVITY.md)).

`validateRotation()` raises `HIGH_BETA_RELATIVISTIC` above β_eq = 0.1 and
`EXCEEDS_KEPLERIAN_BREAKUP` if `f ≥ f_Kep,Haensel`.

## Magnetic dipole (`src/simulation/MagneticField.ts`)

- Point-dipole field at position **r** (dipole moment **m**):
  `B(r) = (μ₀ / 4π r³) [3(m·r̂)r̂ − m]`
  (`evaluateDipoleField()`), the standard magnetostatic dipole formula.
- ATNF convention: `B_eq` is the *equatorial* surface field; for an ideal
  centered dipole the *polar* surface field is `B_polar = 2 B_eq`. The
  well-known ATNF-catalogue estimator
  `B_eq ≈ 3.2×10¹⁹ √(P·Ṗ)` G
  follows from equating the vacuum spin-down luminosity (below) to the
  rotational kinetic-energy loss rate `Ė_rot = −4π² I Ṗ/P³`, solving for
  `B_eq`, and substituting canonical `I = 10⁴⁵ g·cm²`, `R = 10⁶ cm` in CGS
  — PULSAR instead derives `B_eq` directly from the exact SI spin-down
  relation using each preset's own `I_GR` and `R`
  (`dipolePeriodDerivative` inverted for `B_eq`), which is why presets'
  derived fields differ slightly from the canonical-constants textbook
  estimator.
- Dipole moment magnitude: `|m| = (4π/μ₀) B_eq R³`.
- Polar cap half-angle: the last closed field line reaches exactly `R_LC`,
  so `sinθ_pc = √(R/R_LC)`, i.e. `θ_pc = arcsin(√(R/R_LC))`.
- **Exact** polar cap radius (not the small-angle approximation):
  `r_pc = R sinθ_pc = R √(R/R_LC)`
  (see [VALIDATION.md](VALIDATION.md) for the `R·θ_pc` approximation this
  replaced).
- Vacuum (Deutsch/magnetodipole) spin-down luminosity:
  `L_sd = (8π / 3μ₀c³) · B_eq² R⁶ ω⁴ sin²α`.
- **Spitkovsky (2006, ApJ 648, L51)** force-free magnetosphere spin-down
  luminosity:
  `L_FF = (4π / μ₀c³) · B_eq² R⁶ ω⁴ (1 + sin²α)`.
  - At `α = 0` (aligned rotator): `L_vac = 0` but `L_FF = (4π/μ₀c³)
    B_eq²R⁶ω⁴ > 0` — the force-free magnetosphere radiates even when the
    vacuum dipole formula predicts zero, because plasma currents (not
    vacuum radiation reaction) carry the spin-down torque.
  - At `α = 90°` (orthogonal rotator): `L_vac = (8π/3μ₀c³)B_eq²R⁶ω⁴` and
    `L_FF = (8π/μ₀c³)B_eq²R⁶ω⁴`, giving the exact same-angle ratio
    `L_FF/L_vac|_{α=90°} = (8π/μ₀c³) / (8π/3μ₀c³) = 3.0×` — the
    force-free orthogonal rotator radiates **3×** the vacuum-dipole
    prediction at the same angle.
  - Comparing the aligned force-free case to the (maximal) orthogonal
    vacuum case, both with identical `B_eq, R, ω`:
    `L_FF|_{α=0} / L_vac|_{α=90°} = (4π/μ₀c³) / (8π/3μ₀c³) = 1.5×`
    — the force-free aligned rotator still radiates **1.5×** the vacuum
    orthogonal rotator's prediction, despite the vacuum formula giving
    exactly zero for an aligned rotator. These are the standard
    Spitkovsky (2006) 1.5×/3.0× benchmark ratios, both directly verified
    by `tests/physics/magneticField.test.ts`.
- Dipole spin-down period derivative:
  `Ṗ_dipole = (P³ L_sd) / (4π² I)` — inverting the standard relation
  `L_sd = 4π² I Ṗ / P³` for `Ṗ` given a known/assumed `B_eq`.
- Characteristic age:
  `τ_c = P / (2 Ṗ)`, using the *observed* `Ṗ` when available
  (`observedPeriodDerivative`) and falling back to the dipole-derived
  `Ṗ_dipole` otherwise.

`generateDipoleFieldLines()` builds field-line curves from the exact dipole
equation `r = r_max sin²θ` (in the magnetic-pole frame, θ measured from the
magnetic axis), classifying each shell `"closed"` if `r_max ≤ R_LC` and
`"open"` otherwise, clipped for display at the light-cylinder radius.

## Lighthouse and observer geometry (`src/simulation/ObserverModel.ts`, `PulseProfile.ts`, `EmissionModel.ts`)

- Magnetic pole unit vectors in the spin frame, at rotational phase φ:
  `m̂₊(α, φ) = (sinα cosφ, sinα sinφ, cosα)`, `m̂₋ = −m̂₊`
  (`computeMagneticAxis()`).
- Observer line-of-sight unit vector:
  `n̂(ζ, φ_obs) = (sinζ cosφ_obs, sinζ sinφ_obs, cosζ)`
  (`observerDirectionVector()`).
- Viewing angle to each pole: `cosψ± = m̂± · n̂` (spherical dot product),
  clamped to [−1, 1].
- Rotating-vector-model impact parameters:
  `β = ζ − α` (main pulse), `β_inter = π − ζ − α` (antipodal interpulse).
- Beam intensity profile (`EmissionModel.ts`), with HWHM → Gaussian σ via
  `σ = HWHM / √(2 ln 2)` (so that `I(HWHM) = exp(−HWHM²/2σ²) = 0.5`
  exactly):
  - `gaussian`: `I(ψ) = exp(−ψ² / 2σ²)`.
  - `core-cone`: a weighted blend of a core Gaussian at `ψ=0` and a conal
    ring Gaussian centered at `ρ_cone = 0.85·HWHM` with width
    `σ_cone = σ · coneWidthFactor` (default 0.3), weighted by `coreWeight`
    (default 0.6) — producing the characteristic double-peaked
    ("core-cone") radio profile shape seen in many real pulsars.
- Phase-folded profile: for each of `binCount` (default 360) phase bins,
  `computePhaseFoldedProfile()` evaluates both poles' `cosψ±`, maps each
  through `mapObserverAngleToEmission()` (identity if relativity is
  disabled, else the Beloborodov (2002) light-bending map — see
  [RELATIVITY.md](RELATIVITY.md)), looks up each pole's beam intensity, and
  **sums** both contributions — so interpulses emerge from geometry, not a
  special case.
- Pulse-width metrics (`computePulseMetrics()`), using a circular walk
  outward from the profile's peak bin with linear interpolation at the
  threshold crossing:
  - `W50`/`W10`: the full phase-width (in degrees, then converted to
    seconds via `(W_deg/360)·P`) where intensity falls to 50%/10% of peak.
  - Duty cycle: `W50(degrees)/360`.
  - Interpulse detection: a secondary peak at least a quarter-period
    (`n/4` bins) from the main peak, with amplitude `> 5%` of the main
    peak, flags `hasInterpulse`.
- Distance-scaled flux proxy: `flux ∝ I_relative / D²` (inverse-square
  falloff; intrinsic normalization is uncalibrated — see
  [ASSUMPTIONS_AND_LIMITATIONS.md](ASSUMPTIONS_AND_LIMITATIONS.md)).
- Redshifted thermal flux: `flux_∞ = flux_local · (1 − C)`, consistent with
  `thermalLuminosityInfinityW` above.

All formulas above are exercised by `tests/physics/magneticField.test.ts`,
`tests/physics/rotation.test.ts`, `tests/physics/neutronStar.test.ts`, and
`tests/physics/observerPulse.test.ts` — see
[VALIDATION.md](VALIDATION.md).

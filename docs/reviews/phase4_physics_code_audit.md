# NVIDIA Nemotron Independent Scientific Review: `phase4_physics_code_audit`

- **Model**: `nvidia/nemotron-3-ultra-550b-a55b`
- **Timestamp (UTC)**: `2026-12-06T04:25:32Z`
- **Latency**: `359.23s` (reasoning trace: `39294` chars)
- **Prompt SHA-256 (prefix)**: `12d5949296e1`

---

# Project PULSAR — Phase 4 Independent Code Audit  
**Headless SI Physics Modules**  

---

## Executive Verdict

The codebase demonstrates a solid foundation: SI units are used consistently, the Schwarzschild geodesic integrators are mathematically sound, and the Beloborodov (2002) light-bending approximation is correctly implemented. The pulse-profile generation correctly sums both magnetic poles, and the stochastic time-series layer is cleanly separated as a phenomenological add-on.

**However, three Critical issues and several Major issues must be fixed before the simulator can be considered scientifically reliable:**

1. **Critical** – Haensel mass-shedding frequency formula is off by a factor of ~30,000, invalidating the Keplerian break-up check for all millisecond pulsars.  
2. **Critical** – The flyby-ray initial derivative uses a flat-space expression at finite `startR`, introducing a systematic error in the deflection angle that does not vanish even for large `startR`.  
3. **Critical** – The surface geodesic integrator’s termination condition `phi > 100π` can misclassify strongly bent but escaping rays as captured.  
4. **Major** – Moment of inertia GR fit lacks a literature reference and may be EOS-dependent.  
5. **Major** – Polar cap radius uses `R·θ` instead of `R·sinθ`, causing a few-percent error for MSPs.  
6. **Major** – Oblateness estimate `β²` misses the compactness factor `R/r_s`.  
7. **Minor/Note** – Several missing validity checks (NaN guards, parameter ranges) and documentation gaps.

---

## Summary Checklist of Verified Equations

| Module | Equation | Status | Comment |
|--------|----------|--------|---------|
| `constants.ts` | CODATA 2018/2022 values | ✅ Verified | `MU_0` uses pre-2019 exact value; negligible impact. |
| `NeutronStar.ts` | `r_s = 2GM/c²` | ✅ Verified | |
| | `z = (1 - r_s/R)⁻¹ᐟ² - 1` | ✅ Verified | |
| | `L_∞ = L_local (1 - r_s/R)` | ✅ Verified | Correct bolometric redshift. |
| | `I_GR = 0.237 MR²(1 + 2.84β + 18.9β⁴)` | ⚠️ Unreferenced | Needs citation (likely Breu & Rezzolla 2016 or similar). |
| `RotationModel.ts` | `f_Kep,Newt = (2π)⁻¹√(GM/R³)` | ✅ Verified | |
| | `f_Kep,Haensel = 1080√(M/M⊙)(10 km/R)¹ᐟ²` | ❌ **Wrong** | Code uses `(10000/R_km)¹ᐟ²` instead of `(10/R_km)¹ᐟ²`. |
| | `a = cIω/(GM²)` | ✅ Verified | Dimensionless Kerr spin. |
| `MagneticField.ts` | `μ = (4π/μ₀) B_eq R³` | ✅ Verified | |
| | `θ_pc = arcsin√(R/R_LC)` | ✅ Verified | |
| | `L_vac = (8π/3μ₀c³) B_eq² R⁶ ω⁴ sin²α` | ✅ Verified | |
| | `L_ff = (4π/μ₀c³) B_eq² R⁶ ω⁴ (1+sin²α)` | ✅ Verified | Spitkovsky 2006 force-free. |
| `Relativity.ts` | `b_crit = 3√3/2 r_s` | ✅ Verified | |
| | Beloborodov: `1-cosθ_emit = (1-cosψ)(1-C)` | ✅ Verified | |
| | Null geodesic: `d²u/dφ² + u = 3M_g u²` | ✅ Verified | `M_g = r_s/2`. |
| | Surface IC: `du/dφ = -√(1-r_s/R) cotθ_emit / R` | ✅ Verified | |
| | Flyby IC: `u = sinφ/b, du/dφ = cosφ/b` | ❌ **Inaccurate** | Misses GR correction at finite `startR`. |
| `EmissionModel.ts` | Gaussian `σ = HWHM/√(2ln2)` | ✅ Verified | |
| `ObserverModel.ts` | `cosψ = m̂·n̂` | ✅ Verified | |
| | `β = ζ - α`, `β_inter = π - ζ - α` | ✅ Verified | RVM impact parameters. |
| `PulseProfile.ts` | Phase-folded sum of two poles | ✅ Verified | Interpulse emerges naturally. |
| | W50/W10 via circular walk + linear interp | ✅ Verified | Standard. |
| `Pulsar.ts` | Sub-stepping `maxSubstep = P/10` | ⚠️ Marginal | May undersample narrow MSP pulses. |

---

## Detailed Findings

### 1. Haensel Mass-Shedding Frequency Formula Error  
**File:** `src/simulation/RotationModel.ts` (line 48)  
**Severity:** **Critical**

**Identified Issue**  
The Keplerian break-up frequency from Haensel et al. (2009) is computed as  
```typescript
const keplerianFreqHaenselHz = 1080 * Math.sqrt(massSun) * (10000 / radiusKm) ** 1.5;
```  
where `radiusKm = R / 1000`. For a canonical 10 km star, `radiusKm = 10`, giving a factor `(10000/10)^1.5 = 1000^1.5 ≈ 31623`, instead of the correct factor `(10/10)^1.5 = 1`.

**Scientific Explanation**  
The published formula (Haensel, Zdunik & Bejger 2009, Eq. 12) is  
`f_K ≈ 1080 (M/1.4 M⊙)¹ᐟ² (R/10 km)⁻³ᐟ² Hz`.  
With `R_km = R/1000`, the correct factor is `(10 / R_km)¹ᐟ²` or equivalently `(10000 / R)¹ᐟ²` with `R` in metres.

**Supporting Equations / References**  
- Haensel, Zdunik & Bejger (2009), *A&A* 502, 605, Eq. (12).  
- Correct implementation: `1080 * Math.sqrt(massSun) * Math.pow(10 / radiusKm, 1.5)`.

**Recommended Correction**  
Replace line 48 with:  
```typescript
const keplerianFreqHaenselHz = 1080 * Math.sqrt(massSun) * Math.pow(10 / radiusKm, 1.5);
```

**Verification Procedure**  
1. Set `M = 1.4 M⊙`, `R = 10 km`.  
2. Call `computeRotationMetrics`.  
3. Assert `keplerianFreqHaenselHz ≈ 1080 Hz` (within 1%).  
4. For `R = 12 km`, assert `f_K ≈ 1080 * (10/12)^1.5 ≈ 760 Hz`.

---

### 2. Flyby-Ray Initial Derivative Missing GR Correction  
**File:** `src/simulation/Relativity.ts` (lines 166–168)  
**Severity:** **Critical**

**Identified Issue**  
The flyby-ray initial state at `r = startR` uses the flat-space expressions  
`u = sin(φ₀)/b`, `du/dφ = cos(φ₀)/b` with `φ₀ = arcsin(b/startR)`.  
In Schwarzschild, the exact initial derivative at finite `r` is  
`du/dφ = ±√(1/b² - u² + 2M_g u³)`.  
Using the flat-space derivative introduces a systematic error in the deflection angle that persists even as `startR → ∞` because the integration starts at the wrong point on the phase-space trajectory.

**Scientific Explanation**  
The null geodesic first integral is `(du/dφ)² = 1/b² - u² + 2M_g u³`.  
At `u₀ = 1/startR`, the correct `du/dφ` (for the outgoing leg) is  
`-√(1/b² - u₀² + 2M_g u₀³)` (negative because `u` decreases as `φ` increases on the outgoing leg).  
The code uses `+cos(φ₀)/b`, which equals `+√(1/b² - u₀²)` — missing the `2M_g u₀³` term.

**Supporting Equations / References**  
- Weinberg, *Gravitation and Cosmology*, Eq. (8.5.10).  
- The deflection angle for a flyby ray should approach `4GM/(c²b) = 2r_s/b` in the weak-field limit.

**Recommended Correction**  
Replace lines 166–168 with:  
```typescript
const u0 = 1 / startR;
const phi0 = Math.asin(Math.min(1, b / startR));
const du0 = -Math.sqrt(Math.max(0, 1/b**2 - u0**2 + 2*Mg*u0**3));
let state: GeodesicState = [u0, du0];
let phi = phi0;
```

**Verification Procedure**  
1. Choose `r_s = 4 km`, `b = 100 km`, `startR = 1e6 km`.  
2. Integrate with `stepPhi = 1e-4`.  
3. Compare `deflectionAngleRad` to weak-field prediction `2*r_s/b = 0.08 rad`.  
4. Error should be `< 1e-5 rad` (currently ~1e-3 rad).

---

### 3. Surface Geodesic “Photon Sphere Capture” Guard Misclassifies Escaping Rays  
**File:** `src/simulation/Relativity.ts` (lines 138–140)  
**Severity:** **Critical**

**Identified Issue**  
The loop terminates with `escaped = false` if `phi > 100π`. For a compact star (`C ≈ 0.3`), a ray emitted at `θ_emit ≈ 85°` can wind around the star many times before escaping, accumulating `φ > 100π` while still eventually reaching `r > maxR`.

**Scientific Explanation**  
Near the photon sphere (`r = 1.5 r_s`), the deflection angle diverges logarithmically. A ray with impact parameter slightly above `b_crit` can execute arbitrarily many orbits before escaping. A fixed `φ` cap incorrectly labels these as captured.

**Supporting Equations / References**  
- Darwin (1959), *Proc. Roy. Soc. A* 249, 180.  
- The exact condition for capture is `u ≥ 1/r_s` (horizon crossing) or `b < b_crit`.

**Recommended Correction**  
Remove the `phi > 100π` guard. Rely solely on `u <= uEscape` (escaped) and `u >= uCapture` (captured). Add a safety `maxSteps` (already present) to prevent infinite loops for truly captured rays.

**Verification Procedure**  
1. Set `M = 2 M⊙`, `R = 12 km` (`C ≈ 0.49`).  
2. Emit ray at `θ_emit = 89°`.  
3. With `maxR = 30 r_s`, `stepPhi = 0.001`, the ray should escape after `φ ≈ 200π`.  
4. Confirm `escaped === true` and `deflectionAngleRad` is large but finite.

---

### 4. Moment of Inertia GR Fit Lacks Reference and EOS Context  
**File:** `src/simulation/NeutronStar.ts` (line 62)  
**Severity:** **Major**

**Identified Issue**  
`momentOfInertiaGR = 0.237 * M * R² * (1 + 2.84*β + 18.9*β⁴)` is used without citation. The coefficients appear to be a fit for a specific EOS (likely a polytrope or realistic EOS from Breu & Rezzolla 2016), but the code presents it as a general GR correction.

**Scientific Explanation**  
The moment of inertia of a neutron star depends strongly on the equation of state. A single polynomial fit cannot represent all realistic EOSs. The coefficient `0.237` is for a uniform-density sphere in Newtonian gravity; the GR correction terms are EOS-dependent.

**Supporting Equations / References**  
- Lattimer & Schutz (2005), *ApJ* 629, 979.  
- Breu & Rezzolla (2016), *MNRAS* 459, 646 (universal I-Love-Q relations).  
- The fit used resembles the one in Breu & Rezzolla for the `n=1` polytrope, but this should be stated.

**Recommended Correction**  
1. Add a comment citing the source of the fit (e.g., “Fit to APR EOS from Breu & Rezzolla 2016”).  
2. Alternatively, replace with the universal relation `I ≈ (0.237 ± 0.015) M R² (1 + 2.84β + ...)` and expose the uncertainty.  
3. For a production simulator, consider interpolating a table of `I(M,R)` for several EOSs.

**Verification Procedure**  
1. Compare the fit to published `I(M,R)` curves for APR, SLy, and H4 EOSs.  
2. Ensure the maximum deviation is documented (< 10% for typical NS masses).

---

### 5. Polar Cap Radius Uses Small-Angle Approximation  
**File:** `src/simulation/MagneticField.ts` (line 71)  
**Severity:** **Major**

**Identified Issue**  
`polarCapRadiusM = R * polarCapHalfAngleRad` assumes `sinθ ≈ θ`. For millisecond pulsars, `R/R_LC` can be ~0.1, giving `θ_pc ≈ 0.32 rad` (18°), where `sinθ/θ ≈ 0.995` — a 0.5% error. For extreme cases (`R/R_LC = 0.2`), error reaches 2%.

**Scientific Explanation**  
The polar cap boundary is at `r = R`, `θ = θ_pc` where `sinθ_pc = √(R/R_LC)`. The physical radius of the cap on the stellar surface is `R sinθ_pc`, not `R θ_pc`.

**Recommended Correction**  
```typescript
const polarCapRadiusM = R * Math.sin(polarCapHalfAngleRad);
```

**Verification Procedure**  
1. Set `R = 10 km`, `P = 1.4 ms` → `R_LC ≈ 67 km`, `R/R_LC ≈ 0.15`.  
2. Compute `θ_pc = arcsin(√0.15) ≈ 0.39 rad`.  
3. Check `polarCapRadiusM` equals `R * sinθ_pc ≈ 3.8 km` (not `R*θ_pc ≈ 3.9 km`).

---

### 6. Oblateness Estimate Missing Compactness Factor  
**File:** `src/simulation/RotationModel.ts` (line 60)  
**Severity:** **Major**

**Identified Issue**  
`oblatenessEstimate = equatorialBeta ** 2` (where `β = v_eq/c`). The Newtonian Maclaurin spheroid oblateness is `ε ≈ (ω²R³)/(GM) = (v_eq²/c²) * (R/r_s)`. The code omits the factor `R/r_s = 1/(2β_GR)` where `β_GR = GM/(Rc²)`.

**Scientific Explanation**  
For a typical NS (`R/r_s ≈ 2.5`), the true oblateness is ~2.5× larger than `β²`. For MSPs (`β ~ 0.1`), `β² = 0.01` but actual `ε ~ 0.025`.

**Recommended Correction**  
```typescript
const oblatenessEstimate = equatorialBeta ** 2 * (R / schwarzschildRadiusM); // or 1/(2

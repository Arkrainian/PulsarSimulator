# Phase 4 Physics Code Audit Resolution Log (Antigravity Technical Director)

Audit under disposition: [`phase4_physics_code_audit.md`](./phase4_physics_code_audit.md) (NVIDIA Nemotron Ultra, `nvidia/nemotron-3-ultra-550b-a55b`).

Every finding was independently inspected against the actual TypeScript source code and verified mathematically by Antigravity before issuing remediation instructions to Claude Code:

| # | Finding | Nemotron Severity | Disposition | Antigravity Verification & Remediation Action |
|---|---|---|---|---|
| 1 | `RotationModel.ts:58` Haensel $f_K$ formula `(10000 / radiusKm)**1.5` | Critical | **Confirmed Critical Bug** | Genuine unit-mismatch bug (`10000` m divided by `radiusKm` in km -> 31,623× inflation!). Fix to `1080 * Math.sqrt(massSun) * (10 / radiusKm) ** 1.5` (Haensel, Zdunik, Bejger & Lattimer 2009, *A&A* 502, 605, using $M/M_\odot$ and $R/10\text{ km}$). Add explicit numeric regression test (`1.4 M_sun, 10 km -> ~1278 Hz`; `1.4 M_sun, 12 km -> ~972 Hz`; `PSR J1748-2446ad` 716 Hz < 1036 Hz). |
| 2 | `Relativity.ts:187` Flyby-ray initial derivative missing GR term | Critical | **Confirmed Bug (sign corrected)** | Initial state used flat-space `cos(phi0)/b` instead of exact Schwarzschild first integral. Note: on the *incoming* leg ($r$ decreasing, $u$ increasing), $du/d\phi$ is **positive**: `du0 = +Math.sqrt(Math.max(0, 1/(b*b) - u0*u0*(1 - r_s*u0)))` (correcting the minus sign typo in Nemotron's code snippet). |
| 3 | `Relativity.ts:137-151` Surface geodesic `phi > 100π` guard & finite `uEscape` | Critical | **Confirmed Improvement** | Remove arbitrary `phi > 100π` capture cutoff; record visual points up to `maxR`, then continue integrating to `u <= 0` with linear interpolation at `u = 0` so `psiInfRad` is the exact asymptotic infinity angle without finite-distance truncation bias. |
| 4 | `NeutronStar.ts:62` Moment of inertia GR citation | Major | **Accepted** | Document explicit citation to Lattimer & Schutz (2005, *ApJ* 629, 979) and note ~±3–5% realistic EOS spread. |
| 5 | `MagneticField.ts:70` Polar cap radius `R * theta_pc` vs `R * sin(theta_pc)` | Major | **Accepted** | Update to `R * Math.sin(polarCapHalfAngleRad)` ($= R\sqrt{R/R_{\text{LC}}}$), matching standard pulsar polar-cap cylindrical radius convention. |
| 6 | `RotationModel.ts:63` Oblateness estimate `beta_eq^2` | Major | **Accepted (refined)** | Replace bare $\beta_{\text{eq}}^2$ with physically scaled Morsink et al. (2007) estimate $\Delta R/R \approx 0.65\,\omega^2 R^3 / (GM)$ (explicitly capturing compactness $R/r_s$). |
| 7 | `Pulsar.ts:121-130` Sub-stepping & `stochasticEnabled` wiring | Marginal | **Accepted + Antigravity catch** | Tighten `maxSubstepS = periodS / 48` (capped safely for huge `dtSim`) so narrow pulses never alias, and wire `stochasticEnabled` into `Pulsar.step()` using deterministic per-rotation stochastic amplitude modulation + optional nulling. |

import { useState, type ReactNode } from "react";
import { Pulsar } from "../simulation/Pulsar";
import type { UnitSystem } from "../utils/units";
import { beloborodovMaxVisibleAngleRad } from "../simulation/Relativity";
import { RHO_NUCLEAR, SIGMA_SB, WIEN_B } from "../utils/constants";

export interface ScientificPanelProps {
  pulsar: Pulsar;
  unitSystem: UnitSystem;
  onUnitSystemChange: (unit: UnitSystem) => void;
}

function Accordion({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="accordion">
      <button type="button" className="accordion-header" onClick={() => setOpen((o) => !o)}>
        {open ? "▾" : "▸"} {title}
      </button>
      {open && <div className="accordion-body">{children}</div>}
    </div>
  );
}

/** Scientific Data tab: unit selector, live equation-with-substituted-values cards, explanation accordions. */
export function ScientificPanel({ pulsar, unitSystem, onUnitSystemChange }: ScientificPanelProps) {
  const { star, rotation, magnetic, params } = pulsar;

  return (
    <div className="scientific-panel">
      <label className="control-row">
        <span className="control-label">Unit System</span>
        <select value={unitSystem} onChange={(e) => onUnitSystemChange(e.target.value as UnitSystem)}>
          <option value="SI">SI</option>
          <option value="ASTRO">Astro (M_sun, km, G)</option>
          <option value="CGS">CGS</option>
        </select>
      </label>

      <div className="equation-card">
        <h3>Rotation</h3>
        <p>ω = 2π/P = 2π / {params.periodS.toExponential(3)} s = {rotation.angularVelocityRadS.toExponential(4)} rad/s</p>
        <p>v_eq = ωR = {rotation.equatorialVelocityMS.toExponential(4)} m/s (β = {rotation.equatorialBeta.toExponential(3)})</p>
        <p>R_LC = c/ω = {rotation.lightCylinderRadiusM.toExponential(4)} m ({rotation.lightCylinderInStellarRadii.toFixed(1)} R)</p>
      </div>

      <div className="equation-card">
        <h3>Structure</h3>
        <p>
          ρ_mean/ρ_nuc = {star.meanDensityKgM3.toExponential(3)} / {RHO_NUCLEAR.toExponential(3)} = {star.nuclearDensityRatio.toFixed(3)}
        </p>
        <p>
          g_N = {star.surfaceGravityNewtonian.toExponential(4)} m/s² vs g_GR = {star.surfaceGravityGR.toExponential(4)} m/s²
        </p>
        <p>I_GR (Lattimer &amp; Schutz 2005) = {star.momentOfInertiaGR.toExponential(4)} kg·m²</p>
      </div>

      <div className="equation-card">
        <h3>Magnetosphere</h3>
        <p>B(r) dipole: B_pol = 2 B_eq = {magnetic.polarSurfaceFieldT.toExponential(3)} T</p>
        <p>|m| = {magnetic.dipoleMomentAm2.toExponential(4)} A·m²</p>
        <p>θ_pc = {((magnetic.polarCapHalfAngleRad * 180) / Math.PI).toFixed(3)} deg, r_pc = {magnetic.polarCapRadiusM.toFixed(2)} m</p>
        <p>
          Vacuum L_sd = {magnetic.vacuumSpinDownLuminosityW.toExponential(3)} W vs Spitkovsky Force-Free L_FF ={" "}
          {magnetic.forceFreeSpinDownLuminosityW.toExponential(3)} W
        </p>
      </div>

      <div className="equation-card">
        <h3>Relativity</h3>
        <p>C = 2GM/(Rc²) = {star.compactness.toFixed(4)}</p>
        <p>1+z = {star.gravitationalRedshiftOnePlusZ.toFixed(4)}</p>
        <p>
          Beloborodov max visible angle = {((beloborodovMaxVisibleAngleRad(star.compactness) * 180) / Math.PI).toFixed(2)} deg
        </p>
      </div>

      <div className="equation-card">
        <h3>Radiation</h3>
        <p>
          Stefan-Boltzmann: L = 4πR²σT⁴ = 4π({star.radiusM.toExponential(2)})²·{SIGMA_SB.toExponential(3)}·({star.surfaceTempK.toExponential(2)})⁴
          = {star.thermalLuminosityLocalW.toExponential(3)} W
        </p>
        <p>Wien peak λ_max = b/T = {WIEN_B.toExponential(3)} / {star.surfaceTempK.toExponential(2)} = {(star.wienPeakLocalM * 1e9).toFixed(2)} nm ({star.thermalBandLabel})</p>
      </div>

      <Accordion title="Exact vs. Approximated Physics">
        <p>
          Exact within this model: Schwarzschild geodesics (RK4-integrated to machine precision), the dipole field
          equations, and the Stefan-Boltzmann law. Approximated: the Lattimer-Schutz I(M,R) fit (~3-5% realistic EOS
          scatter), the Morsink oblateness order-of-magnitude estimate, and the vacuum/force-free spin-down formulas
          (idealized magnetospheres).
        </p>
      </Accordion>
      <Accordion title="Lighthouse Mechanism &amp; Pulse Geometry">
        <p>
          Radio emission is beamed along open magnetic field lines above the polar caps. As the star rotates, the
          beam sweeps past the observer's line of sight once per rotation (or twice, for a visible antipodal pole),
          producing the characteristic periodic pulse.
        </p>
      </Accordion>
      <Accordion title="Thermal vs. Nonthermal Radiation">
        <p>
          Thermal (blackbody) emission comes from the cooling stellar surface and follows the Planck/Stefan-Boltzmann
          laws. Nonthermal radio/X-ray emission is generated by relativistic particle acceleration in the
          magnetosphere and does not follow a blackbody spectrum.
        </p>
      </Accordion>
    </div>
  );
}

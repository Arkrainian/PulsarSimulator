import { Pulsar } from "../simulation/Pulsar";
import type { VisualOptions } from "../rendering/types";
import { beloborodovMaxVisibleAngleRad } from "../simulation/Relativity";
import { WIEN_B } from "../utils/constants";

export interface RelativityPanelProps {
  pulsar: Pulsar;
  visualOptions: VisualOptions;
  onRelativityChange: (enabled: boolean) => void;
  onVisualOptionsChange: (partial: Partial<VisualOptions>) => void;
}

/**
 * Relativity tab: master Schwarzschild GR toggle, layer toggles, live
 * relativistic readouts, and a transparent Model Scope & Limitations box
 * quantifying the rotating-spacetime terms this baseline omits.
 */
export function RelativityPanel({ pulsar, visualOptions, onRelativityChange, onVisualOptionsChange }: RelativityPanelProps) {
  const { star, rotation } = pulsar;
  const maxVisibleDeg = (beloborodovMaxVisibleAngleRad(star.compactness) * 180) / Math.PI;
  const wienPeakLocalNm = star.wienPeakLocalM * 1e9;
  const wienPeakInfNm = star.wienPeakInfinityM * 1e9;

  return (
    <div className="relativity-panel">
      <label className="control-row">
        <span className="control-label">Relativistic Visualization Mode (Schwarzschild GR)</span>
        <input type="checkbox" checked={pulsar.relativityEnabled} onChange={(e) => onRelativityChange(e.target.checked)} />
      </label>

      <fieldset className="layer-toggles">
        <legend>Layers</legend>
        <label className="control-row">
          <span className="control-label">Flamm&apos;s Paraboloid Spacetime Embedding</span>
          <input
            type="checkbox"
            checked={visualOptions.showSpacetimeGrid}
            onChange={(e) => onVisualOptionsChange({ showSpacetimeGrid: e.target.checked })}
          />
        </label>
        <label className="control-row">
          <span className="control-label">RK4 Bent Photon Geodesics</span>
          <input
            type="checkbox"
            checked={visualOptions.showPhotonGeodesics}
            onChange={(e) => onVisualOptionsChange({ showPhotonGeodesics: e.target.checked })}
          />
        </label>
        <label className="control-row">
          <span className="control-label">Surface Redshift Cooling Tint</span>
          <input
            type="checkbox"
            checked={visualOptions.showRedshiftTint}
            onChange={(e) => onVisualOptionsChange({ showRedshiftTint: e.target.checked })}
          />
        </label>
      </fieldset>

      <div className="geometry-readout">
        <h3>Relativistic Readouts</h3>
        <span>Schwarzschild radius r_s = {star.schwarzschildRadiusM.toExponential(4)} m</span>
        <span>Compactness C = 2GM/(Rc²) = {star.compactness.toFixed(4)}</span>
        <span>
          Surface Redshift: 1+z = {star.gravitationalRedshiftOnePlusZ.toFixed(4)}, z = {star.gravitationalRedshiftZ.toFixed(4)}
        </span>
        <span>Photon Sphere 1.5 r_s = {star.photonSphereM.toExponential(4)} m</span>
        <span>Buchdahl Limit 9/8 r_s = {star.buchdahlLimitM.toExponential(4)} m</span>
        <span>Beloborodov Max Visible Surface Angle = {maxVisibleDeg.toFixed(2)} deg</span>
        <span>
          T_surf local {star.surfaceTempK.toExponential(3)} K vs T_inf redshifted {star.surfaceTempInfinityK.toExponential(3)} K
        </span>
        <span>
          L_th local {star.thermalLuminosityLocalW.toExponential(3)} W vs L_inf {star.thermalLuminosityInfinityW.toExponential(3)} W
        </span>
        <span>
          Wien Peak: local {wienPeakLocalNm.toFixed(1)} nm vs redshifted {wienPeakInfNm.toFixed(1)} nm (b = {WIEN_B} m·K)
        </span>
      </div>

      <div className="model-scope-box">
        <h3>Model Scope &amp; Limitations</h3>
        <p>
          This visualization uses the exact Schwarzschild (non-rotating) metric as its relativistic baseline. For a
          truly static (non-spinning) star this is an exact solution. For a rapidly rotating millisecond pulsar it is
          an approximation that omits frame-dragging and rotational quadrupole/oblateness terms of the full Kerr (or
          Hartle-Thorne) metric.
        </p>
        <ul>
          <li>Dimensionless Kerr spin parameter a_* = {rotation.dimensionlessKerrSpin.toExponential(3)}</li>
          <li>Rotational oblateness ΔR/R ≈ {rotation.oblatenessEstimate.toExponential(3)} (Morsink et al. 2007 estimate)</li>
          <li>Equatorial velocity β_eq = {rotation.equatorialBeta.toExponential(3)}</li>
        </ul>
        <p>
          These omitted terms grow with spin; they are small for slow pulsars but become non-negligible for the
          fastest known millisecond pulsars, where the Schwarzschild baseline should be read as indicative rather
          than exact.
        </p>
      </div>
    </div>
  );
}

import { useState } from "react";
import { pulsarPresets, type ParameterProvenanceTag, type PulsarPresetParameters } from "../data/pulsarPresets";

export interface PresetLibraryProps {
  activePresetId: string | null;
  onLoadPreset: (id: string) => void;
}

const BADGE_CLASS: Record<ParameterProvenanceTag, string> = {
  measured: "provenance-badge provenance-measured",
  derived: "provenance-badge provenance-derived",
  assumed: "provenance-badge provenance-assumed",
};

const FIELD_LABELS: Record<keyof PulsarPresetParameters, string> = {
  massKg: "Mass",
  radiusM: "Radius",
  surfaceTempK: "Surface Temperature",
  periodS: "Rotation Period",
  equatorialSurfaceFieldT: "Equatorial B-field",
  magneticInclinationRad: "Magnetic Inclination",
  observerDistanceM: "Distance",
  timeScale: "Visual Time Scale",
};

/** Preset Library tab: one-click real-pulsar presets plus a full provenance/citation table for the active preset. */
export function PresetLibrary({ activePresetId, onLoadPreset }: PresetLibraryProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  return (
    <div className="preset-library">
      {pulsarPresets.map((preset) => {
        const isActive = preset.id === activePresetId;
        const isExpanded = expandedId === preset.id;
        return (
          <div key={preset.id} className={`preset-card ${isActive ? "preset-card-active" : ""}`}>
            <div className="preset-card-header">
              <div>
                <h3>{preset.name}</h3>
                <p className="preset-card-sub">
                  {preset.catalogDesignation} · {preset.category}
                </p>
              </div>
              <button type="button" onClick={() => onLoadPreset(preset.id)}>
                {isActive ? "Loaded" : "Load Preset"}
              </button>
            </div>
            <p className="preset-card-description">{preset.description}</p>
            <button type="button" className="preset-expand-toggle" onClick={() => setExpandedId(isExpanded ? null : preset.id)}>
              {isExpanded ? "Hide" : "Show"} Provenance &amp; Citations
            </button>
            {isExpanded && (
              <div className="provenance-table">
                <table>
                  <thead>
                    <tr>
                      <th>Parameter</th>
                      <th>Provenance</th>
                      <th>Uncertainty</th>
                      <th>Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(Object.keys(preset.parameterProvenance) as Array<keyof PulsarPresetParameters>).map((key) => {
                      const entry = preset.parameterProvenance[key];
                      return (
                        <tr key={key}>
                          <td>{FIELD_LABELS[key]}</td>
                          <td>
                            <span className={BADGE_CLASS[entry.tag]}>{entry.tag.toUpperCase()}</span>
                          </td>
                          <td>{entry.uncertainty}</td>
                          <td>{entry.note}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <ul className="citation-list">
                  {preset.citations.map((c) => (
                    <li key={`${c.authors}-${c.year}`}>
                      {c.authors} ({c.year}). {c.title}. <em>{c.reference}</em>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

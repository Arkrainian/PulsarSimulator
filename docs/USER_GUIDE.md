# User Guide

## Launching PULSAR

```bash
npm install
npm run dev
```

Open the printed local URL. If your browser/environment cannot create a
WebGL2 context, the 3D viewport shows a fallback message
("3D WebGL visualization unavailable in this environment") — the
simulation physics and the rest of the dashboard UI remain fully
functional regardless.

## Viewport navigation

The 3D viewport fills the main dashboard area (`SimulationViewport.tsx`).

- **Orbit**: left-click-drag rotates the camera around the star
  (Three.js `OrbitControls`, damped).
- **Zoom**: mouse wheel / pinch, clamped between 1.8 and 32 scene units
  from the target.
- **Pan**: right-click-drag (standard `OrbitControls` panning).
- **7 camera presets** (bottom dock buttons, or the Camera dock group):
  `Overview`, `Surface`, `Polar`, `Equatorial`, `Observer`, `Relativity`,
  `Magnetosphere` — each smoothly eases the camera to a pre-composed
  position/target over 1.4 seconds (`CameraController.setPreset()`).
  Dragging the camera at any time immediately cancels an in-progress
  preset transition.
- **Clean HUD mode**: press `H`, or click the `HUD` button in the bottom
  dock, to toggle between the full dashboard (`hud-full`) and a clean,
  UI-free cinematic view (`hud-clean`) — useful for screenshots or
  recording.
- **Fullscreen**: the maximize icon in the bottom dock requests browser
  fullscreen.

## The 7 inspector tabs

Open the inspector drawer (visible in `full` HUD mode) and switch tabs via
the tab strip:

1. **Parameters** — sliders for mass, radius, rotation period, equatorial
   B-field, magnetic inclination α, surface temperature, beam
   half-opening angle (HWHM), beam profile shape (Gaussian / core-cone),
   and the wavelength visualization mode selector. A live validation
   banner surfaces any `error`/`warning` messages from
   `validateNeutronStarStructure()`/`validateRotation()` (e.g. black-hole
   collapse, Buchdahl-limit violation, superluminal equator, exceeding
   the Keplerian break-up frequency).
2. **Observer** — observer inclination ζ, azimuth φ_obs, and distance
   sliders; quick-select geometry presets (Direct Pole Hit, Grazing Beam,
   Orthogonal Interpulse, Off-Beam Miss); the stochastic pulse-to-pulse
   variation controls (enable, jitter %, nulling probability — explicitly
   labeled as a phenomenological approximation, not a plasma-physics
   model); and a live geometry readout (β, β_inter, ψ₊, ψ₋).
3. **Pulse Analysis** — toggle between the **Live Time-Series** view (a
   scrolling real-time oscilloscope trace of intensity vs. wall-clock
   time) and the **Phase-Folded Profile** view (intensity vs. rotational
   phase over one full period, with a dashed Newtonian reference curve
   overlaid when relativity is enabled, a W50 bracket, and an interpulse
   label when one is detected).
4. **Relativity** — the master Schwarzschild GR toggle; layer toggles for
   Flamm's paraboloid, RK4 bent photon geodesics, and the surface redshift
   cooling tint; live relativistic readouts (Schwarzschild radius,
   compactness, redshift, photon sphere, Buchdahl limit, Beloborodov
   maximum visible angle, local vs. redshifted temperature/luminosity/Wien
   peak); and a "Model Scope & Limitations" box quantifying the omitted
   Kerr spin parameter and rotational oblateness for your current
   parameters.
5. **Scientific Data** — the SI/ASTRO/CGS unit-system selector and live
   "equation cards" showing each formula with your current parameters
   substituted in (Rotation, Structure, Magnetosphere, Relativity,
   Radiation), plus expandable accordions explaining exact-vs-approximated
   physics, the lighthouse mechanism, and thermal vs. nonthermal
   radiation.
6. **Preset Library** — one-click loading of the 6 real pulsar presets;
   expand "Show Provenance & Citations" on any preset to see a full table
   tagging every parameter MEASURED / DERIVED / ASSUMED with its
   uncertainty and a literature citation list.
7. **Visual Layers** — checkboxes for every optional 3D layer (magnetic
   field lines, emission beams, rotation axis, magnetic axis, observer
   marker, coordinate axes, distance rings, surface grid, spacetime
   embedding, photon geodesics, light cylinder, scientific annotations,
   redshift cooling tint) and a field-line density slider (1–3).

## Wavelength visualization modes

Selectable on the Parameters tab (or via `window.__PULSAR_API__.
setWavelengthMode()`), shown as a permanent on-screen badge:

- **Radio** — false-color visualization of nonthermal coherent
  magnetospheric radiation (invisible to the human eye).
- **X-Ray** — false-color visualization of nonthermal/thermal high-energy
  radiation (invisible to the human eye).
- **Thermal** — false-color visualization of blackbody surface radiation,
  scaled to surface temperature.
- **Composite** — a false-color blend of thermal surface emission and
  nonthermal beamed radiation.

None of these modes depict true visible light — see
[PHYSICS.md](PHYSICS.md) for why.

## Time scale and slow motion for millisecond pulsars

The bottom dock's time-scale slider spans `10⁻³`× to `10¹`× real time on a
log scale, with quick-select speed pills (`0.001`, `0.01`, `0.1`, `1`,
`5`). For the **716 Hz PSR J1748-2446ad preset**, loading it automatically
sets `timeScale = 0.05` (a built-in slow-motion default — see
`pulsarPresets.ts`), because at real-time speed a ~1.4 ms rotation period
would be far too fast to visually resolve; drop the time scale further
for a clearer look at the beam sweep.

## Switching unit systems

The unit-system selector (bottom dock and Scientific Data tab) switches
between:

- **SI** — base SI units (kg, m, T, s) in scientific notation.
- **ASTRO** — solar masses, kilometers, Gauss.
- **CGS** — grams, centimeters, Gauss.

This affects display formatting only (`formatWithUnitSystem()`); the
underlying physics is always computed in SI.

## Validation warnings and preset provenance badges

- **Validation warnings** (Parameters tab banner): `error` (red) means the
  current configuration is unphysical (e.g. collapsed past its own
  Schwarzschild radius, violating the Buchdahl limit, or spinning
  superluminally at the equator); `warning` (amber) flags physically
  valid but noteworthy configurations (e.g. mass outside the typical
  1.1–2.2 M_sun range, high relativistic β, exceeding the Keplerian
  break-up frequency).
- **Provenance badges** (Preset Library tab, expand any preset): every
  preset parameter is tagged
  - **MEASURED** — a directly observed quantity (e.g. spin period from
    pulsar timing, mass from Shapiro delay or binary timing).
  - **DERIVED** — computed from measured quantities via a physical model
    (e.g. a dipole-spin-down-derived B-field from measured P and Ṗ).
  - **ASSUMED** — not constrained for this object; a canonical/typical
    value used for illustration (e.g. magnetic inclination for most
    presets).

  Each tag carries an uncertainty string and an explanatory note, plus a
  full literature citation list for the object — see
  [ASSUMPTIONS_AND_LIMITATIONS.md](ASSUMPTIONS_AND_LIMITATIONS.md) for the
  complete picture across all 6 presets.

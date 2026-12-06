# Physics: An Educational Guide to Pulsars

This document explains the astrophysics behind Project PULSAR in plain
language, with pointers to the exact equations in
[MATHEMATICAL_MODELS.md](MATHEMATICAL_MODELS.md) and
[RELATIVITY.md](RELATIVITY.md) for readers who want the full derivations.

## What a pulsar is

A pulsar is a rapidly rotating, strongly magnetized neutron star that
sweeps a beam of electromagnetic radiation across the sky like a
lighthouse. Each time the beam crosses the Earth's line of sight, radio
telescopes (and sometimes X-ray or gamma-ray detectors) register a pulse.
Because the star's rotation is extraordinarily stable, those pulses arrive
with a regularity rivaling atomic clocks — the first pulsar, PSR B1919+21,
was briefly nicknamed "LGM-1" (Little Green Men) in 1967 before its
periodicity was understood to be a natural phenomenon (Hewish et al. 1968).

## Core-collapse supernova formation

A neutron star is the collapsed core left behind when a massive star
(roughly 8–25 solar masses) exhausts its nuclear fuel. Once the core can no
longer generate outward radiation pressure, gravity overwhelms it in
roughly a second: the core collapses from a radius of thousands of
kilometers down to about 12 km. The infalling outer layers rebound off the
ultra-dense core and are blown off in a core-collapse (Type II/Ib/Ic)
supernova. The Crab Pulsar is the textbook example — its surrounding Crab
Nebula is the visible remnant of SN 1054, a supernova recorded by
astronomers in 1054 CE.

## Why neutron stars reach supranuclear densities

The collapse is only halted by neutron degeneracy pressure and the strong
nuclear force once the core is compressed to nuclear density. PULSAR's
default canonical star packs about 1.4 solar masses into a sphere roughly
12 km in radius — a mean density ratio `ρ_mean/ρ_nuc` computed directly in
`NeutronStar.ts` against the nuclear saturation density `RHO_NUCLEAR =
2.8e17 kg/m³` (`src/utils/constants.ts`). For comparison, that is roughly
the density of an atomic nucleus smeared across a city-sized sphere: a
teaspoon of neutron-star material would weigh on the order of a billion
tonnes. The simulator's live "Structure" equation card (Scientific Data
tab) shows this ratio explicitly for whatever mass/radius you dial in, and
flags configurations that violate the Buchdahl limit or cross the
Schwarzschild radius (`validateNeutronStarStructure()` in
`NeutronStar.ts`) as unphysical.

## Conservation of angular momentum and rapid rotation

Stellar cores rotate slowly before collapse, but angular momentum
`L = Iω` is conserved as the core shrinks. Because the moment of inertia
`I` falls by many orders of magnitude (I ∝ R²) while L stays fixed, ω must
rise by the same factor — the classic "ice skater pulling in their arms"
effect. This is why newborn neutron stars spin at tens of rotations per
second immediately after collapse, and why *recycled* millisecond pulsars
(neutron stars spun back up by accreting matter from a binary companion,
rather than directly from collapse) can spin at hundreds of hertz — PSR
J1748-2446ad, included as a preset, spins at 716.355 Hz, the fastest known
pulsar.

## Why magnetic and rotational axes differ: the oblique rotator model

A pulsar's magnetic axis is generally *not* aligned with its spin axis —
exactly as Earth's magnetic north pole is offset from its geographic north
pole. PULSAR calls this angle α (`magneticInclinationRad`), the "oblique
rotator model" first proposed to explain pulsed emission. Because the
emission beam is locked to the magnetic axis while the whole star spins
about a *different* rotation axis, the beam traces a cone in space once per
rotation — this is precisely what lets a beam that never points at Earth
head-on still sweep across an observer's line of sight periodically. In
PULSAR, α is a free parameter (Parameters tab); each preset also reports
α's provenance (usually `assumed`, since magnetic obliquity is rarely
tightly constrained observationally — see
[ASSUMPTIONS_AND_LIMITATIONS.md](ASSUMPTIONS_AND_LIMITATIONS.md)).

## Magnetosphere structure: closed vs. open field lines

Close to the star, the corotating plasma magnetosphere is forced to spin
rigidly with the star along *closed* dipole field lines that loop back to
the surface. But field lines anchored close enough to the magnetic pole
extend out past the **light cylinder** — the cylindrical surface, coaxial
with the *rotation* axis, at which corotating plasma would have to move at
the speed of light (`R_LC = c/ω`). Field lines that would need to cross
that surface cannot stay closed; they are forced *open*, extending to
infinity (in the idealized vacuum picture) along the magnetic axis.
Charged particles accelerated along these open field lines above the
magnetic poles — the **polar caps** — are the source of the pulsar's beamed
emission. `MagneticField.generateDipoleFieldLines()` classifies each
modeled field line as `"closed"` or `"open"` by comparing its maximum
radius `r_max` against `R_LC`, exactly mirroring this physics.

## Emission beams and the pulsar lighthouse effect

Because particles stream outward specifically along the open field lines
rooted at the two polar caps, the resulting radiation is naturally beamed
into two narrow, oppositely-directed cones centered on the magnetic poles
— this is the "lighthouse" picture. As the star rotates, each cone sweeps a
circle on the sky once per rotation. An observer only sees a pulse when
that circle happens to cross their line of sight; the pulse width and
shape reflect how the beam's intensity profile is cut by the observer's
particular geometric path through it (see "Lighthouse & Observer Geometry"
in [MATHEMATICAL_MODELS.md](MATHEMATICAL_MODELS.md)).

## Why observers detect periodic pulses, interpulses, and pulse profiles

`PulseProfile.computePhaseFoldedProfile()` sums the beam intensity
contributions from **both** magnetic poles (+ and −) at every rotational
phase, rather than modeling only one pole and special-casing a second
pulse. This means interpulses — a second, usually fainter pulse roughly
half a rotation away from the main pulse — emerge *naturally* from the
geometry whenever the observer's line of sight happens to also sweep near
the opposite pole's beam, exactly as in real pulsars like the Crab Pulsar.
The resulting intensity-vs-phase curve is the **pulse profile**; PULSAR's
live oscilloscope (Pulse Analysis tab) shows both the raw scrolling
time-series and this phase-folded profile, with W50/W10 width brackets
computed by `PulseProfile.computePulseMetrics()`.

## Thermal vs. nonthermal emission — and why the beams you see are false-color

Two physically distinct radiation mechanisms are at play, and PULSAR is
careful never to conflate them:

- **Thermal blackbody surface radiation.** The neutron star's hot crust
  (`surfaceTempK`, typically ~10⁵–10⁶ K for the presets) radiates as a
  blackbody, following the Stefan-Boltzmann law
  (`thermalLuminosityLocalW` in `NeutronStar.ts`) and peaking at a
  wavelength given by Wien's law (`wienPeakLocalM`). At these temperatures
  the Wien peak falls in the extreme ultraviolet to soft X-ray band — for
  example a 10⁶ K surface peaks at about 2.9 nm, deep in the soft X-ray
  band, not in visible light. `NeutronStar.ts`'s `wienBandLabel()` reports
  this band explicitly (`"x-ray"`, `"ultraviolet"`, etc.) for whatever
  temperature is dialed in.
- **Nonthermal coherent radio and magnetospheric X-ray emission.** The
  beamed pulsar emission itself — coherent radio waves, and often
  nonthermal/magnetospheric X-rays — is generated by relativistic charged
  particles accelerated along open magnetic field lines, *not* by thermal
  blackbody radiation. It does not follow Planck's law at all.

Neither mechanism produces visible light from a typical pulsar. The glowing
cyan/violet/amber beam cones rendered by `BeamRenderer.ts` and the surface
hotspots rendered by `StarRenderer.ts`'s shader are therefore explicit,
labeled **false-color scientific visualizations** standing in for
invisible radio, X-ray, and UV emission — never a claim that pulsars glow
visibly. The UI reinforces this at every turn: `SimulationViewport.tsx`
renders a permanent on-screen badge for the active wavelength mode (e.g.
"RADIO EMISSION MODE — False-color visualization of nonthermal coherent
magnetospheric radiation (invisible to human eye)"), and the Parameters
and Scientific Data tabs carry the same disclaimer in prose. See
[ASSUMPTIONS_AND_LIMITATIONS.md](ASSUMPTIONS_AND_LIMITATIONS.md) for the
full list of illustrative-visualization choices.

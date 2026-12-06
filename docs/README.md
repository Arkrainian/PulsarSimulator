# PULSAR Documentation Index

This directory contains the complete scientific and engineering
documentation suite for Project PULSAR. Every equation, file reference,
test count, and preset number below is kept synchronized with the actual
source in `/src` and `/tests`.

## Documents

| Document | What it covers |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Module separation (physics core / data / rendering / UI), the rigid-body transform hierarchy, coordinate conventions, GPU disposal discipline, and the automation API. |
| [PHYSICS.md](PHYSICS.md) | Plain-language astrophysics: what a pulsar is, neutron-star formation, the magnetosphere, the lighthouse effect, and thermal vs. nonthermal emission. |
| [MATHEMATICAL_MODELS.md](MATHEMATICAL_MODELS.md) | Complete SI derivations matching `src/simulation/*` 1:1 — structure, rotation, magnetic dipole, spin-down, and lighthouse/observer geometry equations. |
| [RELATIVITY.md](RELATIVITY.md) | The Schwarzschild relativistic model: redshift, light bending, Flamm's paraboloid, and the explicit limitations of a non-rotating metric for millisecond pulsars. |
| [NUMERICAL_METHODS.md](NUMERICAL_METHODS.md) | The RK4 geodesic integrators, substepping/anti-aliasing scheme, deterministic PRNG, and scene-unit normalization. |
| [VALIDATION.md](VALIDATION.md) | Test suite results (92/92), analytical limiting-case checks, the NVIDIA Nemotron Ultra independent review audit trail, and live browser verification. |
| [USER_GUIDE.md](USER_GUIDE.md) | How to drive the dashboard: viewport navigation, all 7 tabs, wavelength modes, time scale, unit systems, and provenance badges. |
| [ASSUMPTIONS_AND_LIMITATIONS.md](ASSUMPTIONS_AND_LIMITATIONS.md) | A brutally honest ledger of what is exact, what is a validated approximation, and what is purely illustrative. |
| [SOURCES.md](SOURCES.md) | Full bibliography of every paper, catalogue, and standard referenced by the physics engine and presets. |
| [reviews/](reviews) | Raw NVIDIA Nemotron Ultra review transcripts and Antigravity's resolution logs (Phase 2 spec review, Phase 4 physics audit, Phase 4 post-fix verification). |

## Reading paths

### Educators / students
Start with [PHYSICS.md](PHYSICS.md) for the conceptual picture, then
[USER_GUIDE.md](USER_GUIDE.md) to drive the simulator, then
[ASSUMPTIONS_AND_LIMITATIONS.md](ASSUMPTIONS_AND_LIMITATIONS.md) to
understand which parts of what you're seeing are real physics and which are
illustrative.

### Astrophysicists / reviewers
Start with [MATHEMATICAL_MODELS.md](MATHEMATICAL_MODELS.md) and
[RELATIVITY.md](RELATIVITY.md) for the exact equations, then
[VALIDATION.md](VALIDATION.md) for the test/review evidence that those
equations are implemented correctly, then
[ASSUMPTIONS_AND_LIMITATIONS.md](ASSUMPTIONS_AND_LIMITATIONS.md) and
[SOURCES.md](SOURCES.md) for scope and citations.

### Software engineers
Start with [ARCHITECTURE.md](ARCHITECTURE.md) for the module map and
rendering pipeline, then [NUMERICAL_METHODS.md](NUMERICAL_METHODS.md) for
the integration/anti-aliasing implementation details, then
[VALIDATION.md](VALIDATION.md) for test coverage.

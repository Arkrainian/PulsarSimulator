# Sources

Complete bibliography of peer-reviewed papers, catalogues, textbooks, and
standards referenced by the physics engine (`src/simulation/*`), the
pulsar presets (`src/data/pulsarPresets.ts`), and the rest of this
documentation suite.

## Peer-reviewed papers

- Beloborodov, A. M. (2002). "Gravitational Bending of Light Near Compact
  Objects." *ApJ*, 566, L85. — light-bending emission-angle approximation
  (`Relativity.ts`'s `beloborodovEmissionCos()`).
- Dodson, R.; Legge, D.; Reynolds, J. E.; McCulloch, P. M. (2003). "The
  Vela Pulsar's Proper Motion and Parallax Derived from VLBI
  Observations." *ApJ*, 596, 1137. — Vela Pulsar distance/proper motion.
- Fonseca, E.; et al. (2021). "Refined Mass and Geometric Measurements of
  the High-Mass PSR J0740+6620." *ApJL*, 915, L12. — PSR J0740+6620 mass.
- Goldreich, P.; Julian, W. H. (1969). "Pulsar Electrodynamics." *ApJ*, 157,
  869. — force-free, charge-filled magnetosphere picture motivating the
  vacuum-vs-force-free spin-down comparison (`MagneticField.ts`'s
  `forceFreeSpinDownLuminosityW`); see
  [ASSUMPTIONS_AND_LIMITATIONS.md](ASSUMPTIONS_AND_LIMITATIONS.md).
- Haensel, P.; Zdunik, J. L.; Bejger, M.; Lattimer, J. M. (2009).
  "Keplerian frequency of uniformly rotating neutron stars and strange
  stars." *A&A*, 502, 605. — Keplerian (mass-shedding) break-up frequency
  fit (`RotationModel.ts`'s `keplerianFreqHaenselHz`).
- Hessels, J. W. T.; Ransom, S. M.; Stairs, I. H.; Freire, P. C. C.;
  Kaspi, V. M.; Camilo, F. (2006). "A Radio Pulsar Spinning at 716 Hz."
  *Science*, 311, 1901. — PSR J1748-2446ad discovery.
- Hewish, A.; Bell, S. J.; Pilkington, J. D. H.; Scott, P. F.; Collins,
  R. A. (1968). "Observation of a Rapidly Pulsating Radio Source."
  *Nature*, 217, 709. — discovery of the first pulsar, PSR B1919+21.
- Hulse, R. A.; Taylor, J. H. (1975). "Discovery of a Pulsar in a Binary
  System." *ApJ*, 195, L51. — discovery of PSR B1913+16.
- Lattimer, J. M.; Schutz, B. F. (2005). "Constraining the Equation of
  State with Moment of Inertia Measurements." *ApJ*, 629, 979. —
  universal GR moment-of-inertia fit (`NeutronStar.ts`'s
  `momentOfInertiaGR`).
- Manchester, R. N.; Hobbs, G. B.; Teoh, A.; Hobbs, M. (2005). "The
  Australia Telescope National Facility Pulsar Catalogue." *AJ*, 129,
  1993. — the ATNF Pulsar Catalogue (`psrcat`), source for PSR B1919+21
  and Crab Pulsar catalogue parameters.
- Morsink, S. M.; Leahy, D. A.; Cadeau, C.; Braga, J. (2007). "The Oblate
  Schwarzschild Approximation for Light Curves of Rapidly Rotating
  Neutron Stars." *ApJ*, 663, 1244. — rotational oblateness estimate
  (`RotationModel.ts`'s `oblatenessEstimate`).
- Miller, M. C.; et al. (2021). "The Radius of PSR J0740+6620 from NICER
  and XMM-Newton Data." *ApJL*, 918, L28. — independent NICER mass-radius
  analysis of PSR J0740+6620, cross-checking Riley et al. (2021) below.
- Pavlov, G. G.; Kargaltsev, O. Y.; Sanwal, D.; Garmire, G. P. (2001).
  "The Vela Pulsar and Its Pulsar Wind Nebula: Chandra Observations."
  *ApJ*, 554, L189. — Vela Pulsar X-ray geometry.
- Riley, T. E.; et al. (2021). "A NICER View of the Massive Pulsar PSR
  J0740+6620 Informed by Radio Timing and XMM-Newton Spectroscopy."
  *ApJL*, 918, L27. — PSR J0740+6620 NICER radius measurement.
- Ruderman, M. A.; Sutherland, P. G. (1975). "Theory of Pulsars: Polar Caps,
  Sparks, and Coherent Microwave Radiation." *ApJ*, 196, 51. — standard
  dipole polar-cap geometry, `R sin(θ_pc)` (`MagneticField.ts`).
- Spitkovsky, A. (2006). "Time-Dependent Force-Free Pulsar
  Magnetospheres: Axisymmetric and Oblique Rotators." *ApJ*, 648, L51. —
  force-free spin-down luminosity (`MagneticField.ts`'s
  `forceFreeSpinDownLuminosityW`).
- Weisberg, J. M.; Huang, Y. (2016). "Relativistic Measurements from
  Timing the Binary Pulsar PSR B1913+16." *ApJ*, 829, 55. — Hulse-Taylor
  binary relativistic parameters.
- Weisskopf, M. C.; et al. (2000). "Discovery of Spatial and Spectral
  Structure in the X-Ray Emission from the Crab Nebula." *ApJ*, 536, L81.
  — Crab Pulsar/Nebula X-ray structure.

## Catalogues

- ATNF Pulsar Catalogue (`psrcat`), Manchester et al. (2005), as above —
  catalogue designations, alternate designations, and baseline timing
  parameters for all 6 presets.

## Textbooks

- Lorimer, D. R.; Kramer, M. (2004). *Handbook of Pulsar Astronomy*.
  Cambridge University Press. — standard `B_eq` spin-down estimator (Eq.
  3.15) underlying the ATNF `BSURF` convention used for preset magnetic
  fields (`pulsarPresets.ts`); see
  [docs/reviews/phase2_resolution.md](reviews/phase2_resolution.md).
- Weinberg, S. *Gravitation and Cosmology: Principles and Applications of
  the General Theory of Relativity*. Wiley, 1972. — Schwarzschild null
  geodesic first integral, cited in the Phase 4 Nemotron review for the
  flyby-ray initial-condition derivation (`Relativity.ts`).
- Misner, C. W.; Thorne, K. S.; Wheeler, J. A. *Gravitation*. W. H.
  Freeman, 1973 ("MTW"). — standard reference for the Schwarzschild
  geodesic equations and Flamm's paraboloid embedding, cross-referenced
  during the Phase 4 post-fix verification.
- Darwin, C. (1959). "The Gravity Field of a Particle." *Proc. Roy. Soc.
  A*, 249, 180. — photon-sphere capture/escape classification, cited
  during the Phase 4 Nemotron review of the surface-geodesic termination
  guard.

## Standards

- CODATA 2018/2022 recommended values of the fundamental physical
  constants — `G`, `h`, `k_B`, `σ_SB`, `b` (Wien) in
  `src/utils/constants.ts`.
- SI (2019 redefinition) exact values — `c` (speed of light), `μ₀`
  (vacuum permeability, exact pre-2019 reference value retained as
  standard practice), `h`, `k_B`.
- International Astronomical Union (2015). *Resolution B3 on
  Recommended Nominal Conversion Constants for Selected Solar and
  Planetary Properties*, XXIX General Assembly. — nominal solar mass
  `M_sun` and exact parsec definition (`M_SUN`, `PARSEC` in
  `src/utils/constants.ts`).

## Independent review

- NVIDIA Nemotron Ultra (`nvidia/nemotron-3-ultra-550b-a55b`) — used as an
  independent, read-only scientific/numerical reviewer throughout
  development. Full transcripts and Antigravity's verification/resolution
  logs are preserved in `docs/reviews/` and summarized in
  [VALIDATION.md](VALIDATION.md).

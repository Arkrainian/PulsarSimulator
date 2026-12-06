import { M_SUN } from "../utils/constants";

export type ParameterProvenanceTag = "measured" | "derived" | "assumed";

export interface ParameterProvenanceEntry {
  tag: ParameterProvenanceTag;
  uncertainty: string;
  note: string;
}

export interface Citation {
  authors: string;
  year: number;
  title: string;
  reference: string;
}

export interface PulsarPresetParameters {
  massKg: number;
  radiusM: number;
  surfaceTempK: number;
  periodS: number;
  equatorialSurfaceFieldT: number;
  magneticInclinationRad: number;
  observerDistanceM: number;
  /** Default simulation time multiplier so rotation is visually smooth for this period. */
  timeScale: number;
}

export interface PulsarPreset {
  id: string;
  name: string;
  catalogDesignation: string;
  altDesignation: string;
  category: "classical" | "young-interpulse" | "young-energetic" | "millisecond" | "massive" | "binary";
  description: string;
  parameters: PulsarPresetParameters;
  /** Observed period derivative dP/dt, dimensionless. Null if unmeasured or cluster-contaminated. */
  observedPeriodDerivative: number | null;
  parameterProvenance: Record<keyof PulsarPresetParameters, ParameterProvenanceEntry>;
  citations: Citation[];
}

const ASSUMED_CANONICAL_MASS: ParameterProvenanceEntry = {
  tag: "assumed",
  uncertainty: "typical 1.1-2.2 M_sun range",
  note: "No precise mass measurement available for this object; canonical typical neutron-star mass used for structural metrics.",
};

const ASSUMED_CANONICAL_RADIUS: ParameterProvenanceEntry = {
  tag: "assumed",
  uncertainty: "EOS-dependent, approx 11-13 km",
  note: "No precise radius measurement available for this object; canonical EOS-typical radius used for structural metrics.",
};

const ASSUMED_CANONICAL_TEMP: ParameterProvenanceEntry = {
  tag: "assumed",
  uncertainty: "order-of-magnitude",
  note: "Surface temperature not precisely constrained observationally for this object; illustrative thermal-evolution value used.",
};

export const pulsarPresets: PulsarPreset[] = [
  {
    id: "b1919+21",
    name: "PSR B1919+21",
    catalogDesignation: "PSR J1921+2153",
    altDesignation: "PSR B1919+21 (CP 1919)",
    category: "classical",
    description:
      "The first pulsar ever discovered, found by Jocelyn Bell Burnell and Antony Hewish in 1967 (published 1968) as a strictly periodic radio signal, initially nicknamed LGM-1.",
    parameters: {
      massKg: 1.4 * M_SUN,
      radiusM: 12000,
      surfaceTempK: 1e6,
      periodS: 1.3373021601895,
      equatorialSurfaceFieldT: 1.6e8,
      magneticInclinationRad: (45 * Math.PI) / 180,
      observerDistanceM: 3.086e19,
      timeScale: 1,
    },
    observedPeriodDerivative: 1.3481e-15,
    parameterProvenance: {
      massKg: ASSUMED_CANONICAL_MASS,
      radiusM: ASSUMED_CANONICAL_RADIUS,
      surfaceTempK: ASSUMED_CANONICAL_TEMP,
      periodS: {
        tag: "measured",
        uncertainty: "<1e-10 s (long-term timing)",
        note: "Spin period from pulsar timing; one of the most precisely known quantities in astrophysics.",
      },
      equatorialSurfaceFieldT: {
        tag: "derived",
        uncertainty: "assumes canonical I and R",
        note: "Derived from the vacuum magnetic-dipole spin-down formula using the measured P, Pdot and the assumed canonical moment of inertia/radius.",
      },
      magneticInclinationRad: {
        tag: "assumed",
        uncertainty: "unconstrained",
        note: "Magnetic obliquity is not well constrained for this object; a generic 45 deg value is used for illustration.",
      },
      observerDistanceM: {
        tag: "assumed",
        uncertainty: "~factor of 2 (DM-based distance)",
        note: "Approximate dispersion-measure-based distance; not precisely parallax-measured.",
      },
      timeScale: { tag: "assumed", uncertainty: "n/a", note: "Chosen for smooth visual rotation, not a physical quantity." },
    },
    citations: [
      {
        authors: "Hewish, A.; Bell, S. J.; Pilkington, J. D. H.; Scott, P. F.; Collins, R. A.",
        year: 1968,
        title: "Observation of a Rapidly Pulsating Radio Source",
        reference: "Nature, 217, 709",
      },
      {
        authors: "Manchester, R. N.; Hobbs, G. B.; Teoh, A.; Hobbs, M.",
        year: 2005,
        title: "The Australia Telescope National Facility Pulsar Catalogue",
        reference: "AJ, 129, 1993 (ATNF Pulsar Catalogue, psrcat)",
      },
    ],
  },
  {
    id: "crab",
    name: "Crab Pulsar",
    catalogDesignation: "PSR J0534+2200",
    altDesignation: "PSR B0531+21",
    category: "young-interpulse",
    description:
      "Young, highly energetic pulsar at the center of the Crab Nebula, the remnant of the SN 1054 supernova. Exhibits a prominent radio and gamma-ray interpulse and giant radio pulses.",
    parameters: {
      massKg: 1.4 * M_SUN,
      radiusM: 12000,
      surfaceTempK: 1.6e6,
      periodS: 0.0333924123,
      equatorialSurfaceFieldT: 3.8e8,
      magneticInclinationRad: (45 * Math.PI) / 180,
      observerDistanceM: 6.17e19,
      timeScale: 1,
    },
    observedPeriodDerivative: 4.2013e-13,
    parameterProvenance: {
      massKg: ASSUMED_CANONICAL_MASS,
      radiusM: ASSUMED_CANONICAL_RADIUS,
      surfaceTempK: ASSUMED_CANONICAL_TEMP,
      periodS: {
        tag: "measured",
        uncertainty: "<1e-9 s",
        note: "Spin period from continuous radio/X-ray timing campaigns (e.g. Jodrell Bank monthly ephemeris).",
      },
      equatorialSurfaceFieldT: {
        tag: "derived",
        uncertainty: "assumes canonical I and R",
        note: "Derived from the vacuum magnetic-dipole spin-down formula using measured P, Pdot and assumed canonical I/R.",
      },
      magneticInclinationRad: {
        tag: "assumed",
        uncertainty: "approximate, model-dependent",
        note: "Approximate torus/wisp geometric modeling in the literature favors a moderate obliquity; exact value is model-dependent, so a generic 45 deg is used here.",
      },
      observerDistanceM: {
        tag: "measured",
        uncertainty: "~0.1 kpc",
        note: "Crab Nebula distance of approximately 2 kpc is well established from expansion-parallax and historical SN 1054 association.",
      },
      timeScale: { tag: "assumed", uncertainty: "n/a", note: "Chosen for smooth visual rotation, not a physical quantity." },
    },
    citations: [
      {
        authors: "Weisskopf, M. C.; et al.",
        year: 2000,
        title: "Discovery of Spatial and Spectral Structure in the X-Ray Emission from the Crab Nebula",
        reference: "ApJ, 536, L81",
      },
      {
        authors: "Manchester, R. N.; Hobbs, G. B.; Teoh, A.; Hobbs, M.",
        year: 2005,
        title: "The Australia Telescope National Facility Pulsar Catalogue",
        reference: "AJ, 129, 1993 (ATNF Pulsar Catalogue, psrcat)",
      },
    ],
  },
  {
    id: "vela",
    name: "Vela Pulsar",
    catalogDesignation: "PSR J0835-4510",
    altDesignation: "PSR B0833-45",
    category: "young-energetic",
    description:
      "Nearby young pulsar in the Vela supernova remnant, prominent in gamma-ray, X-ray, and radio bands, and well known for frequent rotational glitches.",
    parameters: {
      massKg: 1.4 * M_SUN,
      radiusM: 12000,
      surfaceTempK: 1.0e6,
      periodS: 0.089328385024,
      equatorialSurfaceFieldT: 1.7e8,
      magneticInclinationRad: (65 * Math.PI) / 180,
      observerDistanceM: 8.86e18,
      timeScale: 1,
    },
    observedPeriodDerivative: 1.25e-13,
    parameterProvenance: {
      massKg: ASSUMED_CANONICAL_MASS,
      radiusM: ASSUMED_CANONICAL_RADIUS,
      surfaceTempK: ASSUMED_CANONICAL_TEMP,
      periodS: {
        tag: "measured",
        uncertainty: "<1e-9 s",
        note: "Spin period from long-term radio/gamma-ray timing; subject to occasional glitches.",
      },
      equatorialSurfaceFieldT: {
        tag: "derived",
        uncertainty: "assumes canonical I and R",
        note: "Derived from the vacuum magnetic-dipole spin-down formula using measured P, Pdot and assumed canonical I/R.",
      },
      magneticInclinationRad: {
        tag: "derived",
        uncertainty: "approximate, model-dependent",
        note: "Approximate value from X-ray torus/jet geometric fits in the cited literature; treat as indicative, not a precision measurement.",
      },
      observerDistanceM: {
        tag: "measured",
        uncertainty: "±18 pc",
        note: "VLBI parallax distance.",
      },
      timeScale: { tag: "assumed", uncertainty: "n/a", note: "Chosen for smooth visual rotation, not a physical quantity." },
    },
    citations: [
      {
        authors: "Dodson, R.; Legge, D.; Reynolds, J. E.; McCulloch, P. M.",
        year: 2003,
        title: "The Vela Pulsar's Proper Motion and Parallax Derived from VLBI Observations",
        reference: "ApJ, 596, 1137",
      },
      {
        authors: "Pavlov, G. G.; Kargaltsev, O. Y.; Sanwal, D.; Garmire, G. P.",
        year: 2001,
        title: "The Vela Pulsar and Its Pulsar Wind Nebula: Chandra Observations",
        reference: "ApJ, 554, L189",
      },
    ],
  },
  {
    id: "j1748-2446ad",
    name: "PSR J1748-2446ad",
    catalogDesignation: "PSR J1748-2446ad",
    altDesignation: "Terzan 5ad",
    category: "millisecond",
    description:
      "The fastest-spinning pulsar known, located in the globular cluster Terzan 5, spinning at 716.355 Hz (period ~1.396 ms).",
    parameters: {
      massKg: 1.4 * M_SUN,
      radiusM: 12000,
      surfaceTempK: 1e6,
      periodS: 1 / 716.355,
      equatorialSurfaceFieldT: 1.0e4,
      magneticInclinationRad: (30 * Math.PI) / 180,
      observerDistanceM: 1.82e20,
      timeScale: 0.05,
    },
    observedPeriodDerivative: null,
    parameterProvenance: {
      massKg: ASSUMED_CANONICAL_MASS,
      radiusM: ASSUMED_CANONICAL_RADIUS,
      surfaceTempK: ASSUMED_CANONICAL_TEMP,
      periodS: {
        tag: "measured",
        uncertainty: "<1e-9 s",
        note: "Spin frequency of 716.355 Hz measured from radio timing in the globular cluster Terzan 5.",
      },
      equatorialSurfaceFieldT: {
        tag: "assumed",
        uncertainty: "order-of-magnitude",
        note: "Period derivative is unmeasured (contaminated by cluster gravitational acceleration), so the surface field cannot be derived from spin-down; a typical recycled-millisecond-pulsar field is assumed.",
      },
      magneticInclinationRad: {
        tag: "assumed",
        uncertainty: "unconstrained",
        note: "Magnetic obliquity is not constrained for this object.",
      },
      observerDistanceM: {
        tag: "measured",
        uncertainty: "~10%",
        note: "Distance to the Terzan 5 globular cluster.",
      },
      timeScale: {
        tag: "assumed",
        uncertainty: "n/a",
        note: "Slowed down for visual clarity given the extremely short (~1.4 ms) spin period.",
      },
    },
    citations: [
      {
        authors: "Hessels, J. W. T.; Ransom, S. M.; Stairs, I. H.; Freire, P. C. C.; Kaspi, V. M.; Camilo, F.",
        year: 2006,
        title: "A Radio Pulsar Spinning at 716 Hz",
        reference: "Science, 311, 1901",
      },
    ],
  },
  {
    id: "j0740+6620",
    name: "PSR J0740+6620",
    catalogDesignation: "PSR J0740+6620",
    altDesignation: "-",
    category: "massive",
    description:
      "The most massive precisely measured neutron star known, in a binary with a white dwarf companion, with mass and radius jointly constrained by Shapiro delay and NICER X-ray pulse-profile modeling.",
    parameters: {
      massKg: 2.08 * M_SUN,
      radiusM: 12390,
      surfaceTempK: 5e5,
      periodS: 0.0028858,
      equatorialSurfaceFieldT: 1.1e4,
      magneticInclinationRad: (30 * Math.PI) / 180,
      observerDistanceM: 4.08e19,
      timeScale: 0.1,
    },
    observedPeriodDerivative: null,
    parameterProvenance: {
      massKg: {
        tag: "measured",
        uncertainty: "±0.07 M_sun",
        note: "Mass from pulsar-timing Shapiro delay in the J0740+6620/white-dwarf binary.",
      },
      radiusM: {
        tag: "measured",
        uncertainty: "+1.30/-0.98 km (approx.)",
        note: "Radius from NICER X-ray pulse-profile modeling.",
      },
      surfaceTempK: ASSUMED_CANONICAL_TEMP,
      periodS: {
        tag: "measured",
        uncertainty: "<1e-9 s",
        note: "Millisecond spin period from radio pulsar timing.",
      },
      equatorialSurfaceFieldT: {
        tag: "assumed",
        uncertainty: "order-of-magnitude",
        note: "Period derivative not included here; a typical recycled-millisecond-pulsar field is assumed for illustration.",
      },
      magneticInclinationRad: {
        tag: "assumed",
        uncertainty: "unconstrained",
        note: "Magnetic obliquity not independently constrained by the mass/radius measurements.",
      },
      observerDistanceM: {
        tag: "measured",
        uncertainty: "~4%",
        note: "Parallax distance from radio timing.",
      },
      timeScale: { tag: "assumed", uncertainty: "n/a", note: "Chosen for smooth visual rotation, not a physical quantity." },
    },
    citations: [
      {
        authors: "Fonseca, E.; et al.",
        year: 2021,
        title: "Refined Mass and Geometric Measurements of the High-Mass PSR J0740+6620",
        reference: "ApJL, 915, L12",
      },
      {
        authors: "Riley, T. E.; et al.",
        year: 2021,
        title: "A NICER View of the Massive Pulsar PSR J0740+6620 Informed by Radio Timing and XMM-Newton Spectroscopy",
        reference: "ApJL, 918, L27",
      },
    ],
  },
  {
    id: "b1913+16",
    name: "PSR B1913+16 (Hulse-Taylor Binary)",
    catalogDesignation: "PSR J1915+1606",
    altDesignation: "PSR B1913+16",
    category: "binary",
    description:
      "The first binary pulsar discovered, in orbit with another neutron star. Its orbital decay provided the first indirect confirmation of gravitational radiation as predicted by general relativity (1993 Nobel Prize in Physics).",
    parameters: {
      massKg: 1.438 * M_SUN,
      radiusM: 12000,
      surfaceTempK: 1e6,
      periodS: 0.059029997929613,
      equatorialSurfaceFieldT: 2.1e8,
      magneticInclinationRad: (45 * Math.PI) / 180,
      observerDistanceM: 2.13e20,
      timeScale: 1,
    },
    observedPeriodDerivative: 8.63e-18,
    parameterProvenance: {
      massKg: {
        tag: "measured",
        uncertainty: "±0.001 M_sun",
        note: "Pulsar mass from relativistic binary timing (periastron advance, gravitational redshift, orbital decay).",
      },
      radiusM: ASSUMED_CANONICAL_RADIUS,
      surfaceTempK: ASSUMED_CANONICAL_TEMP,
      periodS: {
        tag: "measured",
        uncertainty: "<1e-10 s",
        note: "Spin period from decades of precision pulsar timing (distinct from the 7.75 hr orbital period of the binary).",
      },
      equatorialSurfaceFieldT: {
        tag: "derived",
        uncertainty: "assumes canonical I and R",
        note: "Derived from the vacuum magnetic-dipole spin-down formula using measured P, Pdot and assumed canonical I/R.",
      },
      magneticInclinationRad: {
        tag: "assumed",
        uncertainty: "unconstrained",
        note: "Magnetic obliquity is not constrained by binary timing.",
      },
      observerDistanceM: {
        tag: "measured",
        uncertainty: "~10%",
        note: "Distance estimate from timing/DM.",
      },
      timeScale: { tag: "assumed", uncertainty: "n/a", note: "Chosen for smooth visual rotation, not a physical quantity." },
    },
    citations: [
      {
        authors: "Hulse, R. A.; Taylor, J. H.",
        year: 1975,
        title: "Discovery of a Pulsar in a Binary System",
        reference: "ApJ, 195, L51",
      },
      {
        authors: "Weisberg, J. M.; Huang, Y.",
        year: 2016,
        title: "Relativistic Measurements from Timing the Binary Pulsar PSR B1913+16",
        reference: "ApJ, 829, 55",
      },
    ],
  },
];

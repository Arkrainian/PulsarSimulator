# Phase 2 Scientific Specification & Architecture Audit Request — Project PULSAR

Please audit the following complete scientific model, equations, physical validity bounds, real pulsar preset dataset, and software architecture before implementation begins.

## 1. Fundamental Constants (SI, CODATA 2018/2022 & IAU 2015)
- $G = 6.67430 \times 10^{-11}\ \text{m}^3\,\text{kg}^{-1}\,\text{s}^{-2}$
- $c = 2.99792458 \times 10^8\ \text{m}\,\text{s}^{-1}$ (exact)
- $\mu_0 = 4\pi \times 10^{-7}\ \text{N}\,\text{A}^{-2}$ (approx $1.25663706212 \times 10^{-6}\ \text{N}\,\text{A}^{-2}$)
- $h = 6.62607015 \times 10^{-34}\ \text{J}\,\text{s}$ (exact)
- $k_B = 1.380649 \times 10^{-23}\ \text{J}\,\text{K}^{-1}$ (exact)
- $\sigma_{\text{SB}} = 5.670374419 \times 10^{-8}\ \text{W}\,\text{m}^{-2}\,\text{K}^{-4}$
- $M_\odot = 1.98847 \times 10^{30}\ \text{kg}$ ($GM_\odot = 1.3271244 \times 10^{20}\ \text{m}^3\,\text{s}^{-2}$)
- $1\ \text{pc} = 3.085677581491367 \times 10^{16}\ \text{m}$, $1\ \text{ly} = 9.4607304725808 \times 10^{15}\ \text{m}$
- $1\ \text{T} = 10^4\ \text{G}$

## 2. Neutron Star Structure & Compactness
- Mass $M \in [0.8, 2.35]\ M_\odot$ (warning outside $[1.1, 2.2]\ M_\odot$ — typical observational NS range)
- Radius $R \in [8.0, 16.0]\ \text{km}$ (warning if $R < 9/8\, r_s$ Buchdahl limit or $R < 1.5\, r_s$ photon sphere)
- Mean density: $\bar{\rho} = \frac{3M}{4\pi R^3}$ (compare to nuclear saturation density $\rho_0 \approx 2.8 \times 10^{17}\ \text{kg}\,\text{m}^{-3}$)
- Schwarzschild radius: $r_s = \frac{2GM}{c^2}$
- Compactness parameter: $C = \frac{2GM}{Rc^2} = \frac{r_s}{R}$ (and dimensionless $u = GM/(Rc^2) = C/2$)
- Newtonian surface gravity: $g_N = \frac{GM}{R^2}$; Relativistic surface gravity: $g_{\text{GR}} = \frac{GM}{R^2}\left(1 - \frac{r_s}{R}\right)^{-1/2}$
- Newtonian escape velocity: $v_{\text{esc}} = \sqrt{\frac{2GM}{R}} = c\sqrt{C}$
- Surface gravitational redshift: $1 + z = \left(1 - \frac{2GM}{Rc^2}\right)^{-1/2} = (1 - C)^{-1/2}$
- Moment of inertia: rigid sphere baseline $I_0 = \frac{2}{5}MR^2$ vs. Lattimer & Schutz (2005) GR approximation $I \approx 0.237\, MR^2 \left[1 + 4.2 \frac{M/M_\odot}{R/\text{km}} + 90 \left(\frac{M/M_\odot}{R/\text{km}}\right)^4\right]$ — please verify!

## 3. Rotation Physics & Stability Bounds
- Rotation period $P$ (s), spin frequency $f = 1/P$ (Hz), angular velocity $\omega = 2\pi / P$ (rad/s)
- Equatorial tangential speed: $v_{\text{eq}} = \omega R$, $\beta_{\text{eq}} = v_{\text{eq}} / c$, Lorentz factor $\gamma_{\text{eq}} = (1 - \beta_{\text{eq}}^2)^{-1/2}$
- Light cylinder radius: $R_{\text{LC}} = c / \omega = cP / (2\pi)$
- Stability checks:
  1. Causality: $v_{\text{eq}} < c$ (equivalently $R < R_{\text{LC}}$)
  2. Newtonian Keplerian breakup frequency: $f_{K,N} = \frac{1}{2\pi}\sqrt{\frac{GM}{R^3}}$
  3. Relativistic empirical Keplerian mass-shedding frequency (Haensel et al. 2009): $f_K \approx 1.08\ \text{kHz} \left(\frac{M}{M_\odot}\right)^{1/2} \left(\frac{10\ \text{km}}{R}\right)^{3/2}$
  - Verify PSR J1748-2446ad ($f = 716.355\ \text{Hz}$) stays below $f_K$ for canonical $M = 1.4\ M_\odot, R = 11\text{–}12\ \text{km}$!

## 4. Dipole Magnetic Field & Magnetosphere (SI)
- Parameter input: equatorial surface magnetic field $B_{\text{eq}}$ (T, displayed in T or G), matching the ATNF convention $B_{\text{surf}} \approx 3.2 \times 10^{19} \sqrt{P \dot{P}}\ \text{G}$ (where $B_{\text{polar}} = 2 B_{\text{eq}}$).
- Magnetic dipole moment magnitude: $|\mathbf{m}| = \frac{4\pi}{\mu_0} B_{\text{eq}} R^3$ ($\text{A}\,\text{m}^2$).
- Dipole field vector at position $\mathbf{r}$ ($r \ge R$):
  $$\mathbf{B}(\mathbf{r}) = \frac{\mu_0}{4\pi r^3} \left[ 3(\mathbf{m}\cdot\hat{\mathbf{r}})\hat{\mathbf{r}} - \mathbf{m} \right]$$
- Field lines in the co-rotating magnetic frame: $r(\theta_m) = r_{\max} \sin^2\theta_m$ for $\theta_m \in [\theta_0, \pi - \theta_0]$ where $\sin^2\theta_0 = R / r_{\max}$.
- Last closed field line touches the light cylinder: $r_{\max} = R_{\text{LC}}$, giving the polar cap half-opening angle $\theta_{\text{pc}} = \arcsin\left(\sqrt{R / R_{\text{LC}}}\right)$ (clamped safely if $R \ge R_{\text{LC}}$).
- Vacuum magnetic dipole spin-down luminosity in SI:
  $$L_{\text{sd}} = \frac{\mu_0 |\mathbf{m}|^2 \omega^4 \sin^2\alpha}{6\pi c^3} = \frac{8\pi B_{\text{eq}}^2 R^6 \omega^4 \sin^2\alpha}{3 \mu_0 c^3}$$
- Characteristic spin-down age $\tau_c = P / (2\dot{P})$ when $\dot{P}$ is known or derived from vacuum dipole model: $\dot{P}_{\text{dip}} = \frac{P^3 L_{\text{sd}}}{4\pi^2 I}$ (check exact relation between $\dot{E} = -I\omega\dot{\omega} = 4\pi^2 I \dot{P}/P^3$!).
- Explicitly document: real pulsar magnetospheres are force-free plasma-filled (Goldreich-Julian 1969, Spitkovsky 2006 where $L_{\text{FF}} \approx \frac{4\pi B_{\text{eq}}^2 R^6 \omega^4}{\mu_0 c^3}(1 + \sin^2\alpha)$ — please check SI prefactor of Spitkovsky 2006!).

## 5. Lighthouse Geometry, Emission Beams & Virtual Observer
- Right-handed physics frame: spin axis $\hat{\Omega} = (0, 0, 1)$, rotational phase $\Phi(t) = (\omega t + \Phi_0) \bmod 2\pi$.
- Magnetic dipole unit vector:
  $$\hat{\mathbf{m}}_+(t) = (\sin\alpha \cos\Phi(t),\ \sin\alpha \sin\Phi(t),\ \cos\alpha), \quad \hat{\mathbf{m}}_-(t) = -\hat{\mathbf{m}}_+(t)$$
- Observer unit vector:
  $$\hat{\mathbf{n}}_{\text{obs}} = (\sin\zeta \cos\phi_{\text{obs}},\ \sin\zeta \sin\phi_{\text{obs}},\ \cos\zeta)$$
- Angle between each magnetic pole and line of sight:
  $$\cos\psi_\pm(t) = \pm \left(\cos\alpha \cos\zeta + \sin\alpha \sin\zeta \cos(\Phi(t) - \phi_{\text{obs}})\right)$$
- Three.js rendering frame (+Y up) mapped via pure right-handed rotation $\mathbf{v}_{\text{3D}} = (x_{\text{phys}}, z_{\text{phys}}, -y_{\text{phys}})$ (verify $\det = +1$ and right-handedness!).
- Beam angular intensity profile:
  - Option A (Gaussian core): $I_{\text{beam}}(\psi) = \exp\left(-\frac{\psi^2}{2\sigma_b^2}\right)$ where half-opening angle $\rho$ is the $1/e^2$ or FWHM/2 angle (explicitly define $\sigma_b = \rho / \sqrt{2\ln 2}$ so $\rho$ is HWHM, OR $\rho$ is $1/e$ half-width — recommend cleanest convention!).
  - Option B (Core + Hollow Cone): $I_{\text{beam}}(\psi) = w_{\text{core}}\exp\left(-\frac{\psi^2}{2\sigma_c^2}\right) + w_{\text{cone}}\exp\left(-\frac{(\psi - \rho_{\text{cone}})^2}{2\sigma_{\text{ring}}^2}\right)$ to demonstrate double-peaked conal profiles!
- Thermal surface radiation:
  - Local bolometric luminosity $L_{\text{th}} = 4\pi R^2 \sigma_{\text{SB}} T_{\text{surf}}^4$
  - Distant observer effective temperature $T_\infty = T_{\text{surf}} \sqrt{1 - C}$ and luminosity $L_\infty = L_{\text{th}}(1 - C)$
  - Wien peak wavelength $\lambda_{\text{peak}} = b_{\text{Wien}} / T_{\text{surf}}$ (and redshifted $\lambda_{\text{peak},\infty} = (1 + z)\lambda_{\text{peak}}$) to clearly explain why $10^6\ \text{K}$ neutron stars peak in soft X-rays (~2.9 nm), NOT visible light.

## 6. General Relativity Module (Schwarzschild Baseline)
- Exact Schwarzschild null geodesic equation for $u(\phi) = 1/r(\phi)$, $M_g = GM/c^2 = r_s/2$:
  $$\frac{d^2 u}{d\phi^2} + u = 3 M_g u^2$$
- Integrated with 4th-order Runge-Kutta (RK4) for:
  1. Background/flyby rays with impact parameter $b > b_{\text{crit}} = \frac{3\sqrt{3}}{2} r_s$ to visualize gravitational lensing around the neutron star and validate weak-field deflection $\Delta\phi \to \frac{4GM}{bc^2}$.
  2. Surface-emitted rays leaving $r = R > r_s$ at local emission angle $\theta_{\text{emit}} \in [0, \pi/2]$ to the outward radial normal, with impact parameter $b = \frac{R}{\sqrt{1 - r_s/R}}\sin\theta_{\text{emit}}$ and initial slope $\left.\frac{du}{d\phi}\right|_{r=R} = -\frac{\sqrt{1 - r_s/R}}{R \tan\theta_{\text{emit}}}$ (wait: please check the exact sign and factor of $\frac{du}{d\phi}$ from $(du/d\phi)^2 = \frac{1}{b^2} - u^2(1 - r_s u)$!!).
- Beloborodov (2002) light-bending approximation for fast real-time GR pulse profile calculation:
  $$1 - \cos\theta_{\text{emit}} \approx (1 - \cos\psi)(1 - r_s/R)$$
  Compare Beloborodov (2002) directly against our RK4 Schwarzschild geodesic integrator in automated tests!
- Flamm's paraboloid embedding: $z(r) = 2\sqrt{r_s(r - r_s)}$ for $r \ge R > r_s$.
- Explicitly document non-rotating Schwarzschild limitations (ignores Kerr frame-dragging $a = J/(Mc)$, rotational oblateness, Doppler beaming/aberration — especially relevant for 716 Hz PSR J1748-2446ad where $\beta_{\text{eq}} \approx 0.17\text{–}0.24$).

## 7. Real Pulsar Presets (Measured vs. Assumed)
1. PSR B1919+21 (J1921+2153): $P = 1.337302\ \text{s}$, $\dot{P} = 1.348 \times 10^{-15}$, $B_{\text{eq}} \approx 1.36 \times 10^{12}\ \text{G}$ (derived from $P,\dot{P}$), $D \approx 0.30\ \text{kpc}$ (DM model, high uncertainty); $M = 1.4\ M_\odot, R = 12\ \text{km}, T = 10^5\ \text{K}, \alpha, \zeta$ ASSUMED.
2. Crab Pulsar (PSR B0531+21 / J0534+2200): $P = 0.033392\ \text{s}$, $\dot{P} = 4.21 \times 10^{-13}$, $B_{\text{eq}} \approx 3.79 \times 10^{12}\ \text{G}$, $D \approx 2.0\ \text{kpc}$; $M = 1.4\ M_\odot, R = 12\ \text{km}$ ASSUMED, $T < 2 \times 10^6\ \text{K}$ upper limit (Weisskopf et al.), $\alpha \approx 45^\circ\text{–}70^\circ, \zeta \approx 60^\circ$ (modeled, interpulse visible!).
3. Vela Pulsar (PSR B0833-45 / J0835-4510): $P = 0.089328\ \text{s}$, $\dot{P} = 1.25 \times 10^{-13}$, $B_{\text{eq}} \approx 3.38 \times 10^{12}\ \text{G}$, $D = 0.287\ \text{kpc}$ (VLBI parallax, Dodson et al. 2003), $T_{\text{surf}} \approx 6.8 \times 10^5\ \text{K}$ (Pavlov et al. 2001); $M = 1.4\ M_\odot, R = 12\ \text{km}$ ASSUMED.
4. PSR J1748-2446ad: $P = 0.00139595\ \text{s}$ ($716.355\ \text{Hz}$, Hessels et al. 2006), $D \approx 5.5\ \text{kpc}$ (Terzan 5); $\dot{P}$ contaminated by cluster acceleration, $B_{\text{eq}} \sim 5 \times 10^7\ \text{G}$ ASSUMED (typical MSP), $M = 1.4\ M_\odot, R = 11.5\ \text{km}$ ASSUMED.
5. PSR J0740+6620: $P = 0.0028857\ \text{s}$, $M = 2.08 \pm 0.07\ M_\odot$ (Fonseca et al. 2021), $R = 12.39^{+1.30}_{-0.98}\ \text{km}$ (Riley et al. 2021 NICER), $B_{\text{eq}} \approx 1.9 \times 10^8\ \text{G}$ (derived from intrinsic $\dot{P}$), $D \approx 1.14\ \text{kpc}$.
6. PSR B1913+16 (Hulse-Taylor): $P = 0.059030\ \text{s}$, $M = 1.438 \pm 0.001\ M_\odot$ (Weisberg & Huang 2016), $B_{\text{eq}} \approx 2.28 \times 10^{10}\ \text{G}$, $D \approx 6.4\ \text{kpc}$; $R = 12\ \text{km}$ ASSUMED.

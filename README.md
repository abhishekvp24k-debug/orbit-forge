# OrbitForge

[![CI](https://github.com/abhishekvp24k-debug/orbit-forge/actions/workflows/ci.yml/badge.svg)](https://github.com/abhishekvp24k-debug/orbit-forge/actions/workflows/ci.yml)
[![Deploy to GitHub Pages](https://github.com/abhishekvp24k-debug/orbit-forge/actions/workflows/pages.yml/badge.svg)](https://github.com/abhishekvp24k-debug/orbit-forge/actions/workflows/pages.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-38bdf8.svg)](LICENSE)
![Zero Dependencies](https://img.shields.io/badge/dependencies-0-34d399.svg)

**OrbitForge** is an interactive **N-body gravitational physics simulator and orbital mechanics laboratory** built with pure ES Modules and HTML5 Canvas — featuring **symplectic Velocity Verlet integration**, **live predictive slingshot trajectories**, **Keplerian orbital telemetry**, and **real-time energy conservation diagnostics**.

> **Live Interactive Demo:** [https://abhishekvp24k-debug.github.io/orbit-forge/](https://abhishekvp24k-debug.github.io/orbit-forge/)

![OrbitForge Live Simulation](assets/preview.png)

---

## Highlights

- **Symplectic Physics Engine (`Verlet` vs `Euler`)** — Toggle between Symplectic Velocity Verlet and Explicit Euler in real time and watch the **Conservation Monitor** sparkline reveal why symplectic integrators preserve total mechanical energy ($E = K + U$) and angular momentum ($L_z$) over thousands of steps.
- **Live Slingshot Trajectory Predictor** — Drag anywhere on empty space to aim a new planet, asteroid, gas giant, or star while a dashed future-path predictor integrates the live N-body gravity field ahead of launch.
- **Instant Circular Orbits** — `Shift + Click` anywhere in space (or click **Circularize** in the inspector) to compute the exact local tangent velocity $v = \sqrt{GM/r}$ around the dominant primary.
- **Keplerian Orbital Telemetry** — Select any body to inspect live distance $r$, speed $v$, escape velocity $v_e$, eccentricity $e$, semi-major axis $a$, periapsis $r_p$, apoapsis $r_a$, and orbital regime (`Circular`, `Elliptical`, `Parabolic`, `Hyperbolic Escape`).
- **Inelastic Momentum-Conserving Mergers** — Colliding bodies combine into larger worlds while conserving total mass, center of mass, and linear momentum, triggering shockwave rings.
- **Zero Dependencies** — No bundler, no frameworks, no `node_modules` bloat. Runs natively in any modern browser and tests cleanly with Node's built-in `node:test` runner.

---

## Included Orbital Presets

| Preset | Description | Highlights |
| :--- | :--- | :--- |
| **Inner Solar System** | Helios + 4 terrestrial planets + Luna | Luna stays bound inside Terra's Hill sphere, tracing helical epicycles |
| **Figure-8 Three-Body** | Chenciner–Montgomery (2000) periodic solution | Three equal-mass stars chasing a symmetric infinity loop |
| **Binary Star & Planet** | Twin suns + circumbinary worlds | Demonstrates stable outer orbits around an oscillating barycenter |
| **Gravity Slingshot** | Voyager-X probe encountering gas giant Jove | Captures kinetic energy through a planetary gravity assist |
| **Lagrange Trojans** | Apex Star, Cronus, and L4 / L5 clusters | Co-orbital asteroids librating $60^\circ$ ahead and behind the giant |
| **Protoplanetary Disk** | Protostar + 46 rotating planetesimals | Watch small clumps collide and accrete into larger young planets |

---

## Physics & Architecture

### Symplectic Velocity Verlet vs. Explicit Euler

Every substep computes symmetric pairwise Newtonian gravitational forces ($\mathbf{F}_{ij} = -\mathbf{F}_{ji}$) with Plummer softening $\varepsilon$:

$$\mathbf{a}_i = G \sum_{j \neq i} \frac{m_j \, (\mathbf{r}_j - \mathbf{r}_i)}{\left(\|\mathbf{r}_j - \mathbf{r}_i\|^2 + \varepsilon^2\right)^{3/2}}$$

- **Velocity Verlet** updates velocities in two half-kicks bracketing the position drift, making the integrator time-reversible and symplectic so orbital energy oscillates tightly without secular blow-up.
- **Explicit Euler** is provided as an educational toggle so you can immediately observe artificial energy injection and outward orbital spiral drift on the live $\Delta E / E_0$ chart.

### Module Overview

```mermaid
flowchart LR
    UI["index.html + styles.css"] --> App["src/app.js<br/>State, Input & Telemetry"]
    App --> Physics["src/physics.js<br/>Verlet/Euler, Keplerian Elements, Mergers"]
    App --> Presets["src/presets.js<br/>6 Tuned Cosmic Scenarios"]
    App --> Renderer["src/renderer.js<br/>Canvas 2D, Trails, Sparkline"]
    Tests["test/*.test.js<br/>Node Test Suite"] --> Physics
    Tests --> Presets
```

---

## Controls & Shortcuts

| Action | Control |
| :--- | :--- |
| **Slingshot Launch** | Left-click & drag on empty canvas |
| **Spawn Circular Orbit** | `Shift` + Left-click on empty canvas |
| **Select & Inspect Body** | Left-click any planet or star |
| **Pan Camera** | Right-drag, Middle-drag, or switch tool to **Pan / Inspect** |
| **Zoom Camera** | Mouse wheel (zooms toward cursor) |
| **Pause / Resume** | `Space` |
| **Reset Current Preset** | `R` |
| **Step Single Frame** | `.` |
| **Toggle Overlays** | `V` (Velocity), `F` (Gravity Force), `G` (Grid), `T` (Trails) |
| **Clear Selection** | `Esc` |

---

## Quick Start (Local)

Requires **Node.js 20+** (zero `npm install` packages needed):

```bash
git clone https://github.com/abhishekvp24k-debug/orbit-forge.git
cd orbit-forge
npm start
```

Then open [http://127.0.0.1:4173](http://127.0.0.1:4173) in your browser.

### Run Verification & Unit Tests

```bash
npm run check   # Syntax validation across all ES modules
npm test        # Conservation laws, Keplerian classification, Hill sphere stability
```

---

## Project Structure

```text
orbit-forge/
├── .github/
│   ├── ISSUE_TEMPLATE/
│   ├── PULL_REQUEST_TEMPLATE.md
│   └── workflows/
│       ├── ci.yml          # Automated syntax check & unit tests on Node 22 & 24
│       └── pages.yml       # Automatic deployment to GitHub Pages
├── assets/
│   └── preview.png         # Live browser capture
├── scripts/
│   └── dev-server.js       # Zero-dependency local static server
├── src/
│   ├── app.js              # Event loop, slingshot UX, JSON import/export, HUD bindings
│   ├── physics.js          # N-body solver, collisions, diagnostics, Keplerian math
│   ├── presets.js          # Six mathematically balanced orbital presets
│   └── renderer.js         # High-DPI Canvas 2D starfield, glows, trails & sparkline
├── test/
│   ├── physics.test.js     # Physics invariants & integrator accuracy tests
│   └── presets.test.js     # Preset validity, Figure-8 stability & Hill sphere tests
├── CONTRIBUTING.md
├── LICENSE
├── index.html
├── package.json
└── styles.css
```

---

## License

Released under the [MIT License](LICENSE). Built by [ABHISHEK VP](https://github.com/abhishekvp24k-debug).

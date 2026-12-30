# Contributing to OrbitForge

Thanks for checking out OrbitForge! Whether you are experimenting with your first pull request or adding new orbital scenarios, contributions are welcome.

## Local Development

OrbitForge intentionally has **zero runtime or build dependencies**. You only need Node.js (v20 or newer):

```bash
git clone https://github.com/abhishekvp24k-debug/orbit-forge.git
cd orbit-forge
npm start
```

Open `http://127.0.0.1:4173` in your browser.

## Running Checks and Tests

Before opening a pull request, make sure syntax checks and the physics test suite pass:

```bash
npm run check
npm test
```

## Ideas for Contributions

- New astronomical presets in `src/presets.js` (e.g., resonant exoplanet chains, ring systems, binary-planet systems)
- Improved adaptive sub-stepping or RK4 integrator comparisons in `src/physics.js`
- Accessibility, mobile touch gesture polish, or visual theme refinements

Please open an issue first if you plan a large architectural change.

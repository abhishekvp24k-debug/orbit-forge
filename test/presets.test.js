import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceSimulation, computeSystemDiagnostics } from '../src/physics.js';
import { PRESET_DEFINITIONS } from '../src/presets.js';

test('all presets construct valid bodies with finite coordinates and bounded center of mass', () => {
  assert.ok(PRESET_DEFINITIONS.length >= 5);

  for (const preset of PRESET_DEFINITIONS) {
    const bodies = preset.build();
    assert.ok(bodies.length >= 3, `${preset.id} should contain at least 3 bodies`);

    for (const b of bodies) {
      assert.ok(Number.isFinite(b.x) && Number.isFinite(b.y), `${preset.id} body ${b.id} non-finite position`);
      assert.ok(Number.isFinite(b.vx) && Number.isFinite(b.vy), `${preset.id} body ${b.id} non-finite velocity`);
      assert.ok(b.mass > 0 && b.radius > 0);
    }

    const diag = computeSystemDiagnostics(bodies, 1, preset.softening);
    assert.ok(Math.abs(diag.barycenter.x) < 1e-6, `${preset.id} barycenter x off-center`);
    assert.ok(Math.abs(diag.barycenter.y) < 1e-6, `${preset.id} barycenter y off-center`);
    assert.ok(Math.abs(diag.barycenter.vx) < 1e-6, `${preset.id} net momentum vx non-zero`);
    assert.ok(Math.abs(diag.barycenter.vy) < 1e-6, `${preset.id} net momentum vy non-zero`);
  }
});

test('Figure-8 three-body preset remains bounded and energy-stable across multiple periods', () => {
  const fig8 = PRESET_DEFINITIONS.find((p) => p.id === 'figure-eight');
  assert.ok(fig8);

  const state = { time: 0, bodies: fig8.build() };
  const initDiag = computeSystemDiagnostics(state.bodies, 1, fig8.softening);

  for (let i = 0; i < 400; i++) {
    advanceSimulation(state, fig8.recommendedDt, {
      softening: fig8.softening,
      integrator: 'verlet',
      substeps: 8,
      collisions: false,
      recordTrail: false,
    });
  }

  const finalDiag = computeSystemDiagnostics(state.bodies, 1, fig8.softening);
  const relErr = Math.abs((finalDiag.totalEnergy - initDiag.totalEnergy) / initDiag.totalEnergy);
  assert.ok(relErr < 5e-4, `Figure-8 energy drift too large: ${relErr}`);

  for (const b of state.bodies) {
    assert.ok(Math.hypot(b.x, b.y) < 250, `Figure-8 body escaped bounds: (${b.x}, ${b.y})`);
  }
});

test('Inner Solar System keeps Luna gravitationally bound to Terra across full orbits', () => {
  const solar = PRESET_DEFINITIONS.find((p) => p.id === 'solar-mini');
  assert.ok(solar);

  const state = { time: 0, bodies: solar.build() };
  for (let i = 0; i < 600; i++) {
    advanceSimulation(state, solar.recommendedDt, {
      softening: solar.softening,
      integrator: 'verlet',
      substeps: 8,
      collisions: true,
      recordTrail: false,
    });
  }

  const terra = state.bodies.find((b) => b.id === 'terra' || b.id === 'earth');
  const luna = state.bodies.find((b) => b.id === 'luna');
  assert.ok(terra && luna, 'Expected Terra and Luna to both survive without colliding or escaping');
  const dist = Math.hypot(luna.x - terra.x, luna.y - terra.y);
  assert.ok(dist > 8.2 && dist < 18, `Expected Luna to stay bound inside Terra Hill sphere, got distance ${dist}`);
});


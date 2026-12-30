import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceSimulation,
  computeAccelerations,
  computeCircularVelocity,
  computeOrbitalElements,
  computeSystemDiagnostics,
  createBody,
  predictTrajectory,
  resolveCollisions,
} from '../src/physics.js';

test('pairwise accelerations satisfy Newton third law momentum balance', () => {
  const bodies = [
    createBody({ id: 'a', x: -50, y: 12, mass: 300 }),
    createBody({ id: 'b', x: 75, y: -30, mass: 12 }),
    createBody({ id: 'c', x: 10, y: 95, mass: 4.5 }),
  ];

  const acc = computeAccelerations(bodies, 1, 0.05);
  let netFx = 0;
  let netFy = 0;
  for (let i = 0; i < bodies.length; i++) {
    netFx += bodies[i].mass * acc[i].ax;
    netFy += bodies[i].mass * acc[i].ay;
  }

  assert.ok(Math.abs(netFx) < 1e-10, `expected zero net Fx, got ${netFx}`);
  assert.ok(Math.abs(netFy) < 1e-10, `expected zero net Fy, got ${netFy}`);
});

test('Velocity Verlet conserves total energy and angular momentum far better than Euler', () => {
  const makeSystem = () => {
    const star = createBody({ id: 'star', x: 0, y: 0, vx: 0, vy: 0, mass: 1000, radius: 15 });
    const v = computeCircularVelocity(120, 0, star, 1);
    const planet = createBody({ id: 'planet', x: 120, y: 0, vx: v.vx * 0.85, vy: v.vy * 0.85, mass: 1, radius: 5 });
    return [star, planet];
  };

  const verletState = { time: 0, bodies: makeSystem() };
  const eulerState = { time: 0, bodies: makeSystem() };

  const initDiag = computeSystemDiagnostics(verletState.bodies, 1, 0.05);

  for (let step = 0; step < 600; step++) {
    advanceSimulation(verletState, 0.25, { integrator: 'verlet', substeps: 4, collisions: false, recordTrail: false });
    advanceSimulation(eulerState, 0.25, { integrator: 'euler', substeps: 4, collisions: false, recordTrail: false });
  }

  const verletDiag = computeSystemDiagnostics(verletState.bodies, 1, 0.05);
  const eulerDiag = computeSystemDiagnostics(eulerState.bodies, 1, 0.05);

  const verletEnergyErr = Math.abs((verletDiag.totalEnergy - initDiag.totalEnergy) / initDiag.totalEnergy);
  const eulerEnergyErr = Math.abs((eulerDiag.totalEnergy - initDiag.totalEnergy) / initDiag.totalEnergy);
  const verletAngErr = Math.abs((verletDiag.angularMomentum - initDiag.angularMomentum) / initDiag.angularMomentum);

  assert.ok(verletEnergyErr < 1e-4, `Verlet energy drift too large: ${verletEnergyErr}`);
  assert.ok(verletAngErr < 1e-6, `Verlet angular momentum drift too large: ${verletAngErr}`);
  assert.ok(eulerEnergyErr > verletEnergyErr * 10, 'Expected Euler drift to exceed Verlet drift');
});

test('inelastic collisions conserve total mass and linear momentum', () => {
  const bodies = [
    createBody({ id: 'heavy', x: 0, y: 0, vx: 2, vy: -1, mass: 10, radius: 8 }),
    createBody({ id: 'light', x: 5, y: 0, vx: -4, vy: 5, mass: 5, radius: 5 }),
  ];

  const pxBefore = bodies.reduce((s, b) => s + b.mass * b.vx, 0);
  const pyBefore = bodies.reduce((s, b) => s + b.mass * b.vy, 0);
  const massBefore = bodies.reduce((s, b) => s + b.mass, 0);

  const { bodies: after, mergers } = resolveCollisions(bodies);

  assert.equal(after.length, 1);
  assert.equal(mergers.length, 1);
  assert.equal(after[0].id, 'heavy');
  assert.equal(after[0].mass, massBefore);
  assert.ok(Math.abs(after[0].mass * after[0].vx - pxBefore) < 1e-12);
  assert.ok(Math.abs(after[0].mass * after[0].vy - pyBefore) < 1e-12);
});

test('Keplerian orbital elements accurately classify circular, elliptical, and hyperbolic trajectories', () => {
  const primary = createBody({ id: 'sun', x: 0, y: 0, vx: 0, vy: 0, mass: 1000, radius: 15 });
  const r = 100;
  const vCirc = computeCircularVelocity(r, 0, primary, 1);

  const circular = createBody({ id: 'c', x: r, y: 0, vx: vCirc.vx, vy: vCirc.vy, mass: 0.001 });
  const elCirc = computeOrbitalElements(circular, primary, 1);
  assert.equal(elCirc.regime, 'Circular');
  assert.ok(elCirc.eccentricity < 0.01);
  assert.ok(Math.abs(elCirc.semiMajorAxis - r) < 0.5);

  const elliptical = createBody({ id: 'e', x: r, y: 0, vx: 0, vy: vCirc.vy * 1.2, mass: 0.001 });
  const elEllip = computeOrbitalElements(elliptical, primary, 1);
  assert.equal(elEllip.regime, 'Elliptical');
  assert.ok(elEllip.eccentricity > 0.1 && elEllip.eccentricity < 1);
  assert.ok(elEllip.apoapsis > elEllip.periapsis);

  const hyperbolic = createBody({ id: 'h', x: r, y: 0, vx: 0, vy: vCirc.vy * 1.6, mass: 0.001 });
  const elHyp = computeOrbitalElements(hyperbolic, primary, 1);
  assert.equal(elHyp.regime, 'Hyperbolic Escape');
  assert.ok(elHyp.eccentricity > 1);
  assert.equal(elHyp.apoapsis, Infinity);
});

test('predictTrajectory returns finite curved orbital points without mutating existing bodies', () => {
  const star = createBody({ id: 'sun', x: 0, y: 0, vx: 0, vy: 0, mass: 1000, radius: 15 });
  const v = computeCircularVelocity(100, 0, star, 1);
  const path = predictTrajectory([star], { x: 100, y: 0, vx: v.vx, vy: v.vy, mass: 1 }, { steps: 50, dt: 0.3 });

  assert.equal(path.length, 51);
  assert.equal(star.x, 0);
  assert.equal(star.y, 0);
  for (const pt of path) {
    assert.ok(Number.isFinite(pt.x) && Number.isFinite(pt.y));
  }
});

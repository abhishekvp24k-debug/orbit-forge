/**
 * Pure N-body gravitational physics engine, integrators, collision merger,
 * predictive trajectory integration, and Keplerian orbital telemetry.
 */

export const DEFAULT_G = 1;
export const DEFAULT_SOFTENING = 0.05;

/**
 * Create a normalized body object.
 * @param {object} spec
 */
export function createBody(spec) {
  return {
    id: spec.id ?? `body-${Math.random().toString(36).slice(2, 9)}`,
    name: spec.name ?? 'Body',
    x: Number(spec.x) || 0,
    y: Number(spec.y) || 0,
    vx: Number(spec.vx) || 0,
    vy: Number(spec.vy) || 0,
    mass: Math.max(1e-6, Number(spec.mass) || 1),
    radius: Math.max(1, Number(spec.radius) || 4),
    color: spec.color ?? '#60a5fa',
    trail: Array.isArray(spec.trail) ? spec.trail.map((pt) => ({ x: pt.x, y: pt.y })) : [],
    isStar: Boolean(spec.isStar),
  };
}

/**
 * Deep-clone a body list for simulation branching (e.g., trajectory preview).
 */
export function cloneBodies(bodies, includeTrails = false) {
  return bodies.map((b) => ({
    id: b.id,
    name: b.name,
    x: b.x,
    y: b.y,
    vx: b.vx,
    vy: b.vy,
    mass: b.mass,
    radius: b.radius,
    color: b.color,
    isStar: Boolean(b.isStar),
    trail: includeTrails ? b.trail.map((pt) => ({ x: pt.x, y: pt.y })) : [],
  }));
}

/**
 * Compute Newtonian gravitational accelerations for all bodies using
 * softened pairwise symmetry (satisfies Newton's 3rd Law exactly).
 *
 * @param {Array} bodies
 * @param {number} G
 * @param {number} softening
 * @returns {Array<{ax: number, ay: number}>}
 */
export function computeAccelerations(bodies, G = DEFAULT_G, softening = DEFAULT_SOFTENING) {
  const n = bodies.length;
  const acc = new Array(n);
  for (let i = 0; i < n; i++) {
    acc[i] = { ax: 0, ay: 0 };
  }

  const eps2 = softening * softening;

  for (let i = 0; i < n; i++) {
    const bi = bodies[i];
    for (let j = i + 1; j < n; j++) {
      const bj = bodies[j];
      const dx = bj.x - bi.x;
      const dy = bj.y - bi.y;
      const r2 = dx * dx + dy * dy + eps2;
      const invR = 1 / Math.sqrt(r2);
      const invR3 = invR * invR * invR;
      const factor = G * invR3;

      const fx = dx * factor;
      const fy = dy * factor;

      acc[i].ax += fx * bj.mass;
      acc[i].ay += fy * bj.mass;
      acc[j].ax -= fx * bi.mass;
      acc[j].ay -= fy * bi.mass;
    }
  }

  return acc;
}

/**
 * Advance bodies by dt using Symplectic Velocity Verlet integration.
 * Mutates positions and velocities in place for zero-GC simulation loops.
 */
export function stepVerlet(bodies, dt, G = DEFAULT_G, softening = DEFAULT_SOFTENING) {
  const n = bodies.length;
  if (n === 0 || dt === 0) return;

  const acc0 = computeAccelerations(bodies, G, softening);
  const halfDt = 0.5 * dt;

  for (let i = 0; i < n; i++) {
    const b = bodies[i];
    b.vx += acc0[i].ax * halfDt;
    b.vy += acc0[i].ay * halfDt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
  }

  const acc1 = computeAccelerations(bodies, G, softening);
  for (let i = 0; i < n; i++) {
    const b = bodies[i];
    b.vx += acc1[i].ax * halfDt;
    b.vy += acc1[i].ay * halfDt;
  }
}

/**
 * Advance bodies by dt using Explicit Euler integration.
 * Intentionally non-symplectic; exposed so users can compare energy drift against Verlet.
 */
export function stepEuler(bodies, dt, G = DEFAULT_G, softening = DEFAULT_SOFTENING) {
  const n = bodies.length;
  if (n === 0 || dt === 0) return;

  const acc = computeAccelerations(bodies, G, softening);
  for (let i = 0; i < n; i++) {
    const b = bodies[i];
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.vx += acc[i].ax * dt;
    b.vy += acc[i].ay * dt;
  }
}

/**
 * Merge overlapping bodies via inelastic momentum-conserving collisions.
 * Returns updated body list, merger events (for visual shockwaves), and id map.
 */
export function resolveCollisions(bodies) {
  if (bodies.length < 2) {
    return { bodies, mergers: [], absorbedToSurvivor: new Map() };
  }

  const absorbed = new Set();
  const mergers = [];
  const absorbedToSurvivor = new Map();

  for (let i = 0; i < bodies.length; i++) {
    if (absorbed.has(i)) continue;
    for (let j = i + 1; j < bodies.length; j++) {
      if (absorbed.has(j)) continue;

      const a = bodies[i];
      const b = bodies[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const minDist = a.radius + b.radius;

      if (dx * dx + dy * dy <= minDist * minDist) {
        const survivorIdx = a.mass >= b.mass ? i : j;
        const victimIdx = survivorIdx === i ? j : i;
        const survivor = bodies[survivorIdx];
        const victim = bodies[victimIdx];

        const totalMass = survivor.mass + victim.mass;
        const newX = (survivor.x * survivor.mass + victim.x * victim.mass) / totalMass;
        const newY = (survivor.y * survivor.mass + victim.y * victim.mass) / totalMass;
        const newVx = (survivor.vx * survivor.mass + victim.vx * victim.mass) / totalMass;
        const newVy = (survivor.vy * survivor.mass + victim.vy * victim.mass) / totalMass;
        const newRadius = Math.cbrt(survivor.radius ** 3 + victim.radius ** 3);

        mergers.push({
          x: newX,
          y: newY,
          radius: Math.max(newRadius * 2.2, 12),
          color: victim.color,
          survivorId: survivor.id,
          victimId: victim.id,
        });

        survivor.x = newX;
        survivor.y = newY;
        survivor.vx = newVx;
        survivor.vy = newVy;
        survivor.mass = totalMass;
        survivor.radius = newRadius;
        survivor.isStar = survivor.isStar || victim.isStar;

        absorbed.add(victimIdx);
        absorbedToSurvivor.set(victim.id, survivor.id);

        if (survivorIdx === j) {
          // Index i was absorbed; stop inner loop for i.
          break;
        }
      }
    }
  }

  if (absorbed.size === 0) {
    return { bodies, mergers, absorbedToSurvivor };
  }

  const remaining = bodies.filter((_, idx) => !absorbed.has(idx));
  return { bodies: remaining, mergers, absorbedToSurvivor };
}

/**
 * Advance the simulation across multiple deterministic substeps and optionally
 * record trail points & resolve inelastic collisions.
 */
export function advanceSimulation(state, dt, options = {}) {
  const {
    G = DEFAULT_G,
    softening = DEFAULT_SOFTENING,
    integrator = 'verlet',
    substeps = 8,
    collisions = true,
    maxTrailLength = 180,
    recordTrail = true,
  } = options;

  const steps = Math.max(1, Math.floor(substeps));
  const subDt = dt / steps;
  const stepper = integrator === 'euler' ? stepEuler : stepVerlet;
  const allMergers = [];
  const redirectMap = new Map();

  for (let s = 0; s < steps; s++) {
    stepper(state.bodies, subDt, G, softening);
    if (collisions) {
      const result = resolveCollisions(state.bodies);
      state.bodies = result.bodies;
      if (result.mergers.length > 0) {
        allMergers.push(...result.mergers);
        for (const [victimId, survivorId] of result.absorbedToSurvivor.entries()) {
          redirectMap.set(victimId, survivorId);
        }
      }
    }
  }

  if (recordTrail) {
    for (const b of state.bodies) {
      const last = b.trail[b.trail.length - 1];
      const movedEnough = !last || (b.x - last.x) ** 2 + (b.y - last.y) ** 2 >= 2.25;
      if (movedEnough) {
        b.trail.push({ x: b.x, y: b.y });
        if (b.trail.length > maxTrailLength) {
          b.trail.shift();
        }
      }
    }
  }

  state.time += dt;
  return { mergers: allMergers, redirectMap };
}

/**
 * Compute total mechanical energy, kinetic/potential split, barycenter,
 * and angular momentum around the center of mass.
 */
export function computeSystemDiagnostics(bodies, G = DEFAULT_G, softening = DEFAULT_SOFTENING) {
  const n = bodies.length;
  if (n === 0) {
    return {
      totalMass: 0,
      kineticEnergy: 0,
      potentialEnergy: 0,
      totalEnergy: 0,
      angularMomentum: 0,
      barycenter: { x: 0, y: 0, vx: 0, vy: 0 },
    };
  }

  let totalMass = 0;
  let cmX = 0;
  let cmY = 0;
  let cmVx = 0;
  let cmVy = 0;
  let kineticEnergy = 0;

  for (let i = 0; i < n; i++) {
    const b = bodies[i];
    totalMass += b.mass;
    cmX += b.mass * b.x;
    cmY += b.mass * b.y;
    cmVx += b.mass * b.vx;
    cmVy += b.mass * b.vy;
    kineticEnergy += 0.5 * b.mass * (b.vx * b.vx + b.vy * b.vy);
  }

  cmX /= totalMass;
  cmY /= totalMass;
  cmVx /= totalMass;
  cmVy /= totalMass;

  let angularMomentum = 0;
  for (let i = 0; i < n; i++) {
    const b = bodies[i];
    const rx = b.x - cmX;
    const ry = b.y - cmY;
    const rvx = b.vx - cmVx;
    const rvy = b.vy - cmVy;
    angularMomentum += b.mass * (rx * rvy - ry * rvx);
  }

  let potentialEnergy = 0;
  const eps2 = softening * softening;
  for (let i = 0; i < n; i++) {
    const bi = bodies[i];
    for (let j = i + 1; j < n; j++) {
      const bj = bodies[j];
      const dx = bj.x - bi.x;
      const dy = bj.y - bi.y;
      const dist = Math.sqrt(dx * dx + dy * dy + eps2);
      potentialEnergy -= (G * bi.mass * bj.mass) / dist;
    }
  }

  return {
    totalMass,
    kineticEnergy,
    potentialEnergy,
    totalEnergy: kineticEnergy + potentialEnergy,
    angularMomentum,
    barycenter: { x: cmX, y: cmY, vx: cmVx, vy: cmVy },
  };
}

/**
 * Shift all body positions and velocities into the center-of-mass frame
 * so the simulated system stays centered around (0, 0).
 */
export function centerMomentumFrame(bodies) {
  const { barycenter } = computeSystemDiagnostics(bodies);
  for (const b of bodies) {
    b.x -= barycenter.x;
    b.y -= barycenter.y;
    b.vx -= barycenter.vx;
    b.vy -= barycenter.vy;
  }
  return bodies;
}

/**
 * Compute osculating 2-body Keplerian orbital elements for a body
 * relative to the dominant primary body (usually the most massive other body).
 */
export function computeOrbitalElements(body, primary, G = DEFAULT_G) {
  if (!body || !primary || body.id === primary.id) {
    return null;
  }

  const rx = body.x - primary.x;
  const ry = body.y - primary.y;
  const vx = body.vx - primary.vx;
  const vy = body.vy - primary.vy;

  const r = Math.hypot(rx, ry);
  if (r < 1e-9) return null;

  const v2 = vx * vx + vy * vy;
  const speed = Math.sqrt(v2);
  const mu = G * (primary.mass + body.mass);
  const escapeVelocity = Math.sqrt((2 * mu) / r);
  const circularVelocity = Math.sqrt(mu / r);
  const specificEnergy = 0.5 * v2 - mu / r;
  const h = rx * vy - ry * vx;
  const rDotV = rx * vx + ry * vy;

  const invMu = 1 / mu;
  const ex = invMu * ((v2 - mu / r) * rx - rDotV * vx);
  const ey = invMu * ((v2 - mu / r) * ry - rDotV * vy);
  const eccentricity = Math.hypot(ex, ey);

  const semiMajorAxis = Math.abs(specificEnergy) > 1e-10 ? -mu / (2 * specificEnergy) : Infinity;
  const periapsis = (h * h) / (mu * (1 + eccentricity));
  const apoapsis = eccentricity < 1 && Number.isFinite(semiMajorAxis)
    ? semiMajorAxis * (1 + eccentricity)
    : Infinity;

  let regime = 'Elliptical';
  if (eccentricity < 0.03) {
    regime = 'Circular';
  } else if (eccentricity >= 0.99 && eccentricity <= 1.01) {
    regime = 'Parabolic';
  } else if (eccentricity > 1.01) {
    regime = 'Hyperbolic Escape';
  }

  return {
    primaryId: primary.id,
    primaryName: primary.name,
    distance: r,
    speed,
    circularVelocity,
    escapeVelocity,
    specificEnergy,
    eccentricity,
    semiMajorAxis,
    periapsis,
    apoapsis,
    regime,
  };
}

/**
 * Predict the future path of a candidate body launched into the current N-body field.
 */
export function predictTrajectory(existingBodies, candidateSpec, options = {}) {
  const {
    steps = 160,
    dt = 0.35,
    G = DEFAULT_G,
    softening = DEFAULT_SOFTENING,
  } = options;

  const sim = cloneBodies(existingBodies, false);
  const candidate = createBody({ ...candidateSpec, id: '__preview__' });
  sim.push(candidate);

  const points = [{ x: candidate.x, y: candidate.y }];
  for (let i = 0; i < steps; i++) {
    stepVerlet(sim, dt, G, softening);
    const tracked = sim[sim.length - 1];
    points.push({ x: tracked.x, y: tracked.y });
  }

  return points;
}

/**
 * Compute ideal counter-clockwise circular orbital velocity vector around a primary body.
 */
export function computeCircularVelocity(x, y, primary, G = DEFAULT_G, clockwise = false) {
  const dx = x - primary.x;
  const dy = y - primary.y;
  const r = Math.hypot(dx, dy);
  if (r < 1e-6) return { vx: primary.vx, vy: primary.vy };

  const speed = Math.sqrt((G * primary.mass) / r);
  const sign = clockwise ? 1 : -1;
  // Tangent unit vector perpendicular to radial vector
  const tx = (sign * dy) / r;
  const ty = (-sign * dx) / r;

  return {
    vx: primary.vx + tx * speed,
    vy: primary.vy + ty * speed,
  };
}

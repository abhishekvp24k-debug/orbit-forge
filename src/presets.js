/**
 * Mathematically tuned astronomical & N-body choreography presets.
 */

import { centerMomentumFrame, createBody, DEFAULT_G } from './physics.js';

/**
 * Deterministic PRNG (Mulberry32) so accretion presets are reproducible.
 */
function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const PRESET_DEFINITIONS = [
  {
    id: 'solar-mini',
    name: 'Inner Solar System',
    subtitle: 'Sun with four terrestrial planets in scaled Keplerian orbits',
    recommendedDt: 0.25,
    softening: 0.05,
    collisions: true,
    defaultZoom: 1,
    build() {
      const G = DEFAULT_G;
      const sunMass = 1200;
      const sun = createBody({
        id: 'sun',
        name: 'Helios',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        mass: sunMass,
        radius: 17,
        color: '#fbbf24',
        isStar: true,
      });

      const planets = [
        { id: 'mercury', name: 'Mercury', r: 68, angle: 0.3, mass: 0.35, radius: 3.5, color: '#cbd5e1', ecc: 0.08 },
        { id: 'venus', name: 'Venus', r: 108, angle: 2.1, mass: 1.6, radius: 5.5, color: '#fb923c', ecc: 0.01 },
        { id: 'earth', name: 'Terra', r: 165, angle: 4.0, mass: 18, radius: 6.2, color: '#38bdf8', ecc: 0.01 },
        { id: 'mars', name: 'Ares', r: 222, angle: 5.4, mass: 0.75, radius: 4.5, color: '#f87171', ecc: 0.05 },
      ];

      const bodies = [sun];
      for (const p of planets) {
        const vCirc = Math.sqrt((G * (sunMass + p.mass)) / p.r);
        const speed = vCirc * (1 + p.ecc * 0.5);
        const x = Math.cos(p.angle) * p.r;
        const y = Math.sin(p.angle) * p.r;
        const vx = -Math.sin(p.angle) * speed;
        const vy = Math.cos(p.angle) * speed;
        bodies.push(createBody({ ...p, x, y, vx, vy }));
      }

      // Add Luna at ~0.39 Hill radius (r_H ≈ 28.2) for long-term three-body stability
      const terra = bodies[3];
      const moonDist = 11.0;
      const moonSpeed = Math.sqrt((G * (terra.mass + 0.02)) / moonDist);
      bodies.push(
        createBody({
          id: 'luna',
          name: 'Luna',
          x: terra.x + moonDist,
          y: terra.y,
          vx: terra.vx,
          vy: terra.vy + moonSpeed,
          mass: 0.02,
          radius: 1.9,
          color: '#e2e8f0',
        })
      );

      return centerMomentumFrame(bodies);
    },
  },
  {
    id: 'figure-eight',
    name: 'Figure-8 Three-Body',
    subtitle: 'Chenciner–Montgomery periodic three-body choreography',
    recommendedDt: 0.22,
    softening: 0.001,
    collisions: false,
    defaultZoom: 1.25,
    build() {
      // Exact unit-mass figure-8 initial conditions (Chenciner & Montgomery, 2000)
      const scale = 140;
      const mass = 420;
      const velScale = Math.sqrt((DEFAULT_G * mass) / scale);

      const x1 = 0.97000436 * scale;
      const y1 = -0.24308753 * scale;
      const vx1 = 0.466203685 * velScale;
      const vy1 = 0.43236573 * velScale;

      return [
        createBody({
          id: 'alpha',
          name: 'Alpha',
          x: x1,
          y: y1,
          vx: vx1,
          vy: vy1,
          mass,
          radius: 9.5,
          color: '#38bdf8',
          isStar: true,
        }),
        createBody({
          id: 'beta',
          name: 'Beta',
          x: -x1,
          y: -y1,
          vx: vx1,
          vy: vy1,
          mass,
          radius: 9.5,
          color: '#f472b6',
          isStar: true,
        }),
        createBody({
          id: 'gamma',
          name: 'Gamma',
          x: 0,
          y: 0,
          vx: -2 * vx1,
          vy: -2 * vy1,
          mass,
          radius: 9.5,
          color: '#fbbf24',
          isStar: true,
        }),
      ];
    },
  },
  {
    id: 'binary-dance',
    name: 'Binary Star & Planet',
    subtitle: 'Twin suns orbiting their barycenter with a circumbinary planet',
    recommendedDt: 0.22,
    softening: 0.05,
    collisions: true,
    defaultZoom: 0.95,
    build() {
      const G = DEFAULT_G;
      const m1 = 760;
      const m2 = 620;
      const separation = 96;
      const totalM = m1 + m2;
      const r1 = (separation * m2) / totalM;
      const r2 = (separation * m1) / totalM;
      const omega = Math.sqrt((G * totalM) / separation ** 3);

      const starA = createBody({
        id: 'star-a',
        name: 'Solis Prime',
        x: -r1,
        y: 0,
        vx: 0,
        vy: -omega * r1,
        mass: m1,
        radius: 13.5,
        color: '#fbbf24',
        isStar: true,
      });

      const starB = createBody({
        id: 'star-b',
        name: 'Cygnus Ember',
        x: r2,
        y: 0,
        vx: 0,
        vy: omega * r2,
        mass: m2,
        radius: 12,
        color: '#fb7185',
        isStar: true,
      });

      const planetR = 235;
      const planetV = Math.sqrt((G * totalM) / planetR);
      const planet = createBody({
        id: 'tatooine',
        name: 'Kepler-16b',
        x: 0,
        y: -planetR,
        vx: planetV,
        vy: 0,
        mass: 3,
        radius: 6.5,
        color: '#34d399',
      });

      const outerR = 325;
      const outerV = Math.sqrt((G * totalM) / outerR);
      const outer = createBody({
        id: 'nomad',
        name: 'Outer Ice Giant',
        x: outerR,
        y: 0,
        vx: 0,
        vy: outerV * 0.96,
        mass: 6,
        radius: 7.5,
        color: '#a78bfa',
      });

      return centerMomentumFrame([starA, starB, planet, outer]);
    },
  },
  {
    id: 'slingshot',
    name: 'Gravity Slingshot',
    subtitle: 'Deep-space probe capturing orbital energy from a giant planet',
    recommendedDt: 0.2,
    softening: 0.05,
    collisions: true,
    defaultZoom: 0.95,
    build() {
      const G = DEFAULT_G;
      const starMass = 1400;
      const giantR = 175;
      const giantMass = 32;
      const giantSpeed = Math.sqrt((G * (starMass + giantMass)) / giantR);

      const star = createBody({
        id: 'star',
        name: 'Sol',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        mass: starMass,
        radius: 17,
        color: '#fbbf24',
        isStar: true,
      });

      const giant = createBody({
        id: 'giant',
        name: 'Jove',
        x: giantR * 0.65,
        y: giantR * 0.76,
        vx: -giantSpeed * 0.76,
        vy: giantSpeed * 0.65,
        mass: giantMass,
        radius: 10.5,
        color: '#fb923c',
      });

      // Probe starts near inner orbit and swings behind Jove for an energy boost
      const probeR = 96;
      const probeBaseV = Math.sqrt((G * starMass) / probeR);
      const probe = createBody({
        id: 'probe',
        name: 'Voyager-X',
        x: probeR,
        y: -25,
        vx: 0.35,
        vy: probeBaseV * 1.19,
        mass: 0.01,
        radius: 3.4,
        color: '#22d3ee',
      });

      return centerMomentumFrame([star, giant, probe]);
    },
  },
  {
    id: 'trojan-lagrange',
    name: 'Lagrange Trojans',
    subtitle: 'Co-orbital asteroids librating near L4 and L5 stability zones',
    recommendedDt: 0.24,
    softening: 0.05,
    collisions: true,
    defaultZoom: 0.95,
    build() {
      const G = DEFAULT_G;
      const starMass = 1600;
      const giantR = 180;
      const giantMass = 22;
      const omega = Math.sqrt((G * (starMass + giantMass)) / giantR ** 3);
      const giantV = omega * giantR;

      const bodies = [
        createBody({
          id: 'star',
          name: 'Apex Star',
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          mass: starMass,
          radius: 17.5,
          color: '#fde047',
          isStar: true,
        }),
        createBody({
          id: 'giant',
          name: 'Cronus',
          x: giantR,
          y: 0,
          vx: 0,
          vy: giantV,
          mass: giantMass,
          radius: 10,
          color: '#f97316',
        }),
      ];

      const rng = createRng(4207);
      const trojanAngles = [Math.PI / 3, -Math.PI / 3];
      trojanAngles.forEach((baseAngle, groupIdx) => {
        for (let i = 0; i < 9; i++) {
          const angle = baseAngle + (rng() - 0.5) * 0.22;
          const r = giantR + (rng() - 0.5) * 14;
          const v = Math.sqrt((G * starMass) / r);
          bodies.push(
            createBody({
              id: `trojan-${groupIdx}-${i}`,
              name: `L${groupIdx === 0 ? 4 : 5}-${i + 1}`,
              x: Math.cos(angle) * r,
              y: Math.sin(angle) * r,
              vx: -Math.sin(angle) * v,
              vy: Math.cos(angle) * v,
              mass: 0.04,
              radius: 2.6,
              color: groupIdx === 0 ? '#38bdf8' : '#a78bfa',
            })
          );
        }
      });

      return centerMomentumFrame(bodies);
    },
  },
  {
    id: 'accretion-disk',
    name: 'Protoplanetary Disk',
    subtitle: '46 planetesimals colliding and accreting into young worlds',
    recommendedDt: 0.24,
    softening: 0.2,
    collisions: true,
    defaultZoom: 0.85,
    build() {
      const G = DEFAULT_G;
      const starMass = 1500;
      const rng = createRng(1337);
      const bodies = [
        createBody({
          id: 'protostar',
          name: 'Protostar',
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          mass: starMass,
          radius: 18,
          color: '#fbbf24',
          isStar: true,
        }),
      ];

      const palette = ['#38bdf8', '#818cf8', '#34d399', '#f472b6', '#fb923c', '#94a3b8'];
      const count = 46;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.25;
        const r = 90 + rng() * 190;
        const mass = 0.25 + rng() * 1.4;
        const radius = 2.4 + Math.cbrt(mass) * 1.6;
        const speed = Math.sqrt((G * starMass) / r) * (0.94 + rng() * 0.12);

        bodies.push(
          createBody({
            id: `debris-${i}`,
            name: `Planetesimal ${i + 1}`,
            x: Math.cos(angle) * r,
            y: Math.sin(angle) * r,
            vx: -Math.sin(angle) * speed,
            vy: Math.cos(angle) * speed,
            mass,
            radius,
            color: palette[i % palette.length],
          })
        );
      }

      return centerMomentumFrame(bodies);
    },
  },
];

export function getPresetById(id) {
  return PRESET_DEFINITIONS.find((p) => p.id === id) ?? PRESET_DEFINITIONS[0];
}

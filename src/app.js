/**
 * Interactive UI controller for OrbitForge.
 */

import {
  advanceSimulation,
  cloneBodies,
  computeAccelerations,
  computeCircularVelocity,
  computeOrbitalElements,
  computeSystemDiagnostics,
  createBody,
  DEFAULT_G,
  DEFAULT_SOFTENING,
  predictTrajectory,
} from './physics.js';
import { getPresetById, PRESET_DEFINITIONS } from './presets.js';
import { renderEnergyChart, renderScene, screenToWorld } from './renderer.js';

const LAUNCH_TEMPLATES = {
  asteroid: { name: 'Asteroid', mass: 0.12, radius: 3, color: '#94a3b8', isStar: false },
  planet: { name: 'Exoplanet', mass: 2.5, radius: 6, color: '#38bdf8', isStar: false },
  giant: { name: 'Gas Giant', mass: 26, radius: 10, color: '#fb923c', isStar: false },
  star: { name: 'Star', mass: 680, radius: 14, color: '#fbbf24', isStar: true },
};

const canvas = document.getElementById('sim-canvas');
const ctx = canvas.getContext('2d');
const energyCanvas = document.getElementById('energy-chart');

const ui = {
  presetStrip: document.getElementById('preset-strip'),
  btnPlay: document.getElementById('btn-play'),
  btnStep: document.getElementById('btn-step'),
  btnReset: document.getElementById('btn-reset'),
  speedSlider: document.getElementById('speed-slider'),
  speedValue: document.getElementById('speed-value'),
  modeLaunch: document.getElementById('mode-launch'),
  modePan: document.getElementById('mode-pan'),
  templateRow: document.getElementById('template-row'),
  launchMass: document.getElementById('launch-mass'),
  launchRadius: document.getElementById('launch-radius'),
  launchColor: document.getElementById('launch-color'),
  orbitRegime: document.getElementById('orbit-regime'),
  inspectorEmpty: document.getElementById('inspector-empty'),
  inspectorBody: document.getElementById('inspector-body'),
  selSwatch: document.getElementById('sel-swatch'),
  selName: document.getElementById('sel-name'),
  selMass: document.getElementById('sel-mass'),
  selPrimary: document.getElementById('sel-primary'),
  selDist: document.getElementById('sel-dist'),
  selSpeed: document.getElementById('sel-speed'),
  selVesc: document.getElementById('sel-vesc'),
  selEcc: document.getElementById('sel-ecc'),
  selSma: document.getElementById('sel-sma'),
  selPeri: document.getElementById('sel-peri'),
  selApo: document.getElementById('sel-apo'),
  btnFollow: document.getElementById('btn-follow'),
  btnCircularize: document.getElementById('btn-circularize'),
  btnDeleteBody: document.getElementById('btn-delete-body'),
  simTime: document.getElementById('sim-time'),
  intVerlet: document.getElementById('int-verlet'),
  intEuler: document.getElementById('int-euler'),
  optCollisions: document.getElementById('opt-collisions'),
  optTrails: document.getElementById('opt-trails'),
  optVelocity: document.getElementById('opt-velocity'),
  optForce: document.getElementById('opt-force'),
  optGrid: document.getElementById('opt-grid'),
  optLabels: document.getElementById('opt-labels'),
  gravitySlider: document.getElementById('gravity-slider'),
  gravityValue: document.getElementById('gravity-value'),
  driftPill: document.getElementById('drift-pill'),
  diagCount: document.getElementById('diag-count'),
  diagEnergy: document.getElementById('diag-energy'),
  diagKinetic: document.getElementById('diag-kinetic'),
  diagPotential: document.getElementById('diag-potential'),
  diagAngmom: document.getElementById('diag-angmom'),
  diagZoom: document.getElementById('diag-zoom'),
  btnCenter: document.getElementById('btn-center'),
  btnExport: document.getElementById('btn-export'),
  btnImport: document.getElementById('btn-import'),
  importFile: document.getElementById('import-file'),
  launchTooltip: document.getElementById('launch-tooltip'),
};

const appState = {
  presetId: PRESET_DEFINITIONS[0].id,
  running: true,
  timeWarp: 1,
  G: DEFAULT_G,
  softening: DEFAULT_SOFTENING,
  baseDt: 0.25,
  integrator: 'verlet',
  collisions: true,
  mode: 'launch',
  template: 'planet',
  customCounter: 1,
  sim: {
    time: 0,
    bodies: [],
  },
  initialEnergy: 0,
  energyHistory: [],
  selectedId: null,
  followId: null,
  camera: { x: 0, y: 0, zoom: 1 },
  overlays: {
    trails: true,
    velocity: false,
    force: false,
    grid: true,
    labels: true,
  },
  shockwaves: [],
  slingshot: {
    active: false,
    startScreen: { x: 0, y: 0 },
    startWorld: { x: 0, y: 0 },
    currentScreen: { x: 0, y: 0 },
    dragDist: 0,
    vx: 0,
    vy: 0,
    radius: 6,
    mass: 2.5,
    color: '#38bdf8',
    predictedPoints: [],
  },
  panning: {
    active: false,
    lastX: 0,
    lastY: 0,
  },
  viewport: {
    width: 800,
    height: 600,
  },
};

function formatNum(val, digits = 2) {
  if (!Number.isFinite(val)) return '∞';
  const abs = Math.abs(val);
  if (abs >= 10000 || (abs > 0 && abs < 0.01)) {
    return val.toExponential(2);
  }
  return val.toFixed(digits);
}

function buildPresetButtons() {
  ui.presetStrip.innerHTML = '';
  for (const preset of PRESET_DEFINITIONS) {
    const btn = document.createElement('button');
    btn.className = `preset-pill${preset.id === appState.presetId ? ' active' : ''}`;
    btn.textContent = preset.name;
    btn.title = preset.subtitle;
    btn.dataset.preset = preset.id;
    btn.addEventListener('click', () => loadPreset(preset.id));
    ui.presetStrip.appendChild(btn);
  }
}

function loadPreset(presetId) {
  const preset = getPresetById(presetId);
  appState.presetId = preset.id;
  appState.baseDt = preset.recommendedDt;
  appState.softening = preset.softening;
  appState.collisions = preset.collisions;
  ui.optCollisions.checked = preset.collisions;

  appState.sim.bodies = preset.build();
  appState.sim.time = 0;
  appState.shockwaves = [];
  appState.energyHistory = [];
  appState.camera = { x: 0, y: 0, zoom: preset.defaultZoom ?? 1 };
  appState.followId = null;

  // Select the most interesting non-primary body by default so telemetry is visible right away
  appState.selectedId = appState.sim.bodies.length > 1 ? appState.sim.bodies[1].id : appState.sim.bodies[0]?.id ?? null;

  resetEnergyBaseline();
  updatePresetActiveUI();
  updateInspector();
  updateDiagnosticsUI();
}

function resetEnergyBaseline() {
  const diag = computeSystemDiagnostics(appState.sim.bodies, appState.G, appState.softening);
  appState.initialEnergy = diag.totalEnergy;
  appState.energyHistory = [0];
}

function updatePresetActiveUI() {
  for (const el of ui.presetStrip.querySelectorAll('.preset-pill')) {
    el.classList.toggle('active', el.dataset.preset === appState.presetId);
  }
}

function setMode(mode) {
  appState.mode = mode;
  ui.modeLaunch.classList.toggle('active', mode === 'launch');
  ui.modePan.classList.toggle('active', mode === 'pan');
  canvas.classList.toggle('mode-pan', mode === 'pan');
}

function setIntegrator(integrator) {
  appState.integrator = integrator;
  ui.intVerlet.classList.toggle('active', integrator === 'verlet');
  ui.intEuler.classList.toggle('active', integrator === 'euler');
  resetEnergyBaseline();
}

function selectTemplate(key) {
  const tpl = LAUNCH_TEMPLATES[key];
  if (!tpl) return;
  appState.template = key;
  ui.launchMass.value = tpl.mass;
  ui.launchRadius.value = tpl.radius;
  ui.launchColor.value = tpl.color;
  for (const chip of ui.templateRow.querySelectorAll('.chip')) {
    chip.classList.toggle('active', chip.dataset.template === key);
  }
}

function findDominantPrimary(body) {
  let best = null;
  let bestScore = -Infinity;
  for (const other of appState.sim.bodies) {
    if (other.id === body.id) continue;
    const dist = Math.max(1, Math.hypot(other.x - body.x, other.y - body.y));
    const pull = other.mass / (dist * dist);
    if (pull > bestScore) {
      bestScore = pull;
      best = other;
    }
  }
  return best;
}

function updateInspector() {
  const body = appState.sim.bodies.find((b) => b.id === appState.selectedId);
  if (!body) {
    ui.inspectorEmpty.classList.remove('hidden');
    ui.inspectorBody.classList.add('hidden');
    ui.orbitRegime.textContent = 'None Selected';
    ui.orbitRegime.className = 'badge badge-neutral';
    return;
  }

  ui.inspectorEmpty.classList.add('hidden');
  ui.inspectorBody.classList.remove('hidden');

  ui.selSwatch.style.background = body.color;
  ui.selSwatch.style.color = body.color;
  ui.selName.textContent = body.name;
  ui.selMass.textContent = `m = ${formatNum(body.mass, 2)}`;
  ui.btnFollow.textContent = appState.followId === body.id ? 'Unfollow Camera' : 'Follow Camera';

  const primary = findDominantPrimary(body);
  const elements = computeOrbitalElements(body, primary, appState.G);
  if (!elements) {
    ui.selPrimary.textContent = 'None';
    ui.selDist.textContent = '—';
    ui.selSpeed.textContent = formatNum(Math.hypot(body.vx, body.vy), 2);
    ui.selVesc.textContent = '—';
    ui.selEcc.textContent = '—';
    ui.selSma.textContent = '—';
    ui.selPeri.textContent = '—';
    ui.selApo.textContent = '—';
    ui.orbitRegime.textContent = 'Primary Body';
    ui.orbitRegime.className = 'badge badge-neutral';
    return;
  }

  ui.selPrimary.textContent = elements.primaryName;
  ui.selDist.textContent = formatNum(elements.distance, 1);
  ui.selSpeed.textContent = formatNum(elements.speed, 2);
  ui.selVesc.textContent = formatNum(elements.escapeVelocity, 2);
  ui.selEcc.textContent = formatNum(elements.eccentricity, 3);
  ui.selSma.textContent = formatNum(elements.semiMajorAxis, 1);
  ui.selPeri.textContent = formatNum(elements.periapsis, 1);
  ui.selApo.textContent = formatNum(elements.apoapsis, 1);

  ui.orbitRegime.textContent = elements.regime;
  if (elements.regime === 'Circular' || elements.regime === 'Elliptical') {
    ui.orbitRegime.className = 'badge badge-ok';
  } else if (elements.regime === 'Parabolic') {
    ui.orbitRegime.className = 'badge badge-warn';
  } else {
    ui.orbitRegime.className = 'badge badge-danger';
  }
}

function updateDiagnosticsUI(precomputedDiag = null) {
  const diag = precomputedDiag ?? computeSystemDiagnostics(appState.sim.bodies, appState.G, appState.softening);
  const denom = Math.max(1e-6, Math.abs(appState.initialEnergy));
  const driftPct = ((diag.totalEnergy - appState.initialEnergy) / denom) * 100;

  if (appState.running || appState.energyHistory.length === 0) {
    appState.energyHistory.push(driftPct);
    if (appState.energyHistory.length > 90) {
      appState.energyHistory.shift();
    }
  }

  ui.simTime.textContent = `t = ${appState.sim.time.toFixed(1)}`;
  ui.diagCount.textContent = String(appState.sim.bodies.length);
  ui.diagEnergy.textContent = formatNum(diag.totalEnergy, 1);
  ui.diagKinetic.textContent = formatNum(diag.kineticEnergy, 1);
  ui.diagPotential.textContent = formatNum(diag.potentialEnergy, 1);
  ui.diagAngmom.textContent = formatNum(diag.angularMomentum, 1);
  ui.diagZoom.textContent = `${appState.camera.zoom.toFixed(2)}×`;

  const absDrift = Math.abs(driftPct);
  ui.driftPill.textContent = `ΔE ${driftPct >= 0 ? '+' : ''}${driftPct.toFixed(3)}%`;
  if (absDrift < 0.1) {
    ui.driftPill.className = 'badge badge-ok mono';
  } else if (absDrift < 2) {
    ui.driftPill.className = 'badge badge-warn mono';
  } else {
    ui.driftPill.className = 'badge badge-danger mono';
  }

  renderEnergyChart(energyCanvas, appState.energyHistory, appState.integrator);
  return diag;
}

function resizeCanvas() {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;

  appState.viewport.width = rect.width;
  appState.viewport.height = rect.height;
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function pickBodyAtScreen(sx, sy) {
  const world = screenToWorld(sx, sy, appState.camera, appState.viewport.width, appState.viewport.height);
  let best = null;
  let bestDist = Infinity;

  for (const b of appState.sim.bodies) {
    const hitRadius = Math.max(b.radius, 11 / appState.camera.zoom);
    const d = Math.hypot(b.x - world.x, b.y - world.y);
    if (d <= hitRadius && d < bestDist) {
      bestDist = d;
      best = b;
    }
  }
  return best;
}

function refreshSlingshotPreview(sx, sy) {
  const dragWorld = screenToWorld(sx, sy, appState.camera, appState.viewport.width, appState.viewport.height);
  const start = appState.slingshot.startWorld;
  const velocityScale = 0.042;
  const vx = (start.x - dragWorld.x) * velocityScale;
  const vy = (start.y - dragWorld.y) * velocityScale;

  appState.slingshot.dragDist = Math.hypot(sx - appState.slingshot.startScreen.x, sy - appState.slingshot.startScreen.y);
  appState.slingshot.vx = vx;
  appState.slingshot.vy = vy;
  appState.slingshot.currentScreen = { x: sx, y: sy };

  const mass = Math.max(0.01, Number(ui.launchMass.value) || 2.5);
  const radius = Math.max(2, Number(ui.launchRadius.value) || 6);
  const color = ui.launchColor.value || '#38bdf8';

  appState.slingshot.mass = mass;
  appState.slingshot.radius = radius;
  appState.slingshot.color = color;
  appState.slingshot.predictedPoints = predictTrajectory(
    appState.sim.bodies,
    { x: start.x, y: start.y, vx, vy, mass, radius, color },
    { steps: 140, dt: 0.36, G: appState.G, softening: appState.softening }
  );

  const speed = Math.hypot(vx, vy);
  ui.launchTooltip.textContent = `v = ${speed.toFixed(2)}  |  m = ${mass}`;
  ui.launchTooltip.style.left = `${sx + 16}px`;
  ui.launchTooltip.style.top = `${sy - 14}px`;
  ui.launchTooltip.classList.remove('hidden');
}

function spawnCircularBodyAt(worldPos) {
  const tpl = LAUNCH_TEMPLATES[appState.template] ?? LAUNCH_TEMPLATES.planet;
  const mass = Math.max(0.01, Number(ui.launchMass.value) || tpl.mass);
  const radius = Math.max(2, Number(ui.launchRadius.value) || tpl.radius);
  const color = ui.launchColor.value || tpl.color;

  const probe = createBody({
    name: `${tpl.name} ${appState.customCounter++}`,
    x: worldPos.x,
    y: worldPos.y,
    vx: 0,
    vy: 0,
    mass,
    radius,
    color,
    isStar: appState.template === 'star' || mass >= 250,
  });

  const primary = findDominantPrimary(probe);
  if (primary) {
    const circ = computeCircularVelocity(probe.x, probe.y, primary, appState.G);
    probe.vx = circ.vx;
    probe.vy = circ.vy;
  }

  appState.sim.bodies.push(probe);
  appState.selectedId = probe.id;
  resetEnergyBaseline();
  updateInspector();
  updateDiagnosticsUI();
}

function commitSlingshotBody() {
  const tpl = LAUNCH_TEMPLATES[appState.template] ?? LAUNCH_TEMPLATES.planet;
  const s = appState.slingshot;
  const body = createBody({
    name: `${tpl.name} ${appState.customCounter++}`,
    x: s.startWorld.x,
    y: s.startWorld.y,
    vx: s.vx,
    vy: s.vy,
    mass: s.mass,
    radius: s.radius,
    color: s.color,
    isStar: appState.template === 'star' || s.mass >= 250,
  });

  appState.sim.bodies.push(body);
  appState.selectedId = body.id;
  resetEnergyBaseline();
  updateInspector();
  updateDiagnosticsUI();
}

function stepOnce(dt) {
  const { mergers, redirectMap } = advanceSimulation(appState.sim, dt, {
    G: appState.G,
    softening: appState.softening,
    integrator: appState.integrator,
    substeps: 8,
    collisions: appState.collisions,
  });

  if (redirectMap.has(appState.selectedId)) {
    appState.selectedId = redirectMap.get(appState.selectedId);
  }
  if (redirectMap.has(appState.followId)) {
    appState.followId = redirectMap.get(appState.followId);
  }

  for (const m of mergers) {
    appState.shockwaves.push({
      x: m.x,
      y: m.y,
      currentRadius: 4,
      maxRadius: m.radius,
      color: m.color,
      alpha: 0.9,
    });
  }
}

function bindEvents() {
  window.addEventListener('resize', resizeCanvas);

  ui.btnPlay.addEventListener('click', () => {
    appState.running = !appState.running;
    ui.btnPlay.textContent = appState.running ? 'Pause' : 'Play';
  });

  ui.btnStep.addEventListener('click', () => {
    appState.running = false;
    ui.btnPlay.textContent = 'Play';
    stepOnce(appState.baseDt * appState.timeWarp);
    updateInspector();
    updateDiagnosticsUI();
  });

  ui.btnReset.addEventListener('click', () => loadPreset(appState.presetId));

  ui.speedSlider.addEventListener('input', () => {
    appState.timeWarp = Number(ui.speedSlider.value);
    ui.speedValue.textContent = `${appState.timeWarp.toFixed(2)}×`;
  });

  ui.modeLaunch.addEventListener('click', () => setMode('launch'));
  ui.modePan.addEventListener('click', () => setMode('pan'));

  for (const chip of ui.templateRow.querySelectorAll('.chip')) {
    chip.addEventListener('click', () => selectTemplate(chip.dataset.template));
  }

  ui.intVerlet.addEventListener('click', () => setIntegrator('verlet'));
  ui.intEuler.addEventListener('click', () => setIntegrator('euler'));

  ui.optCollisions.addEventListener('change', () => {
    appState.collisions = ui.optCollisions.checked;
  });
  ui.optTrails.addEventListener('change', () => {
    appState.overlays.trails = ui.optTrails.checked;
  });
  ui.optVelocity.addEventListener('change', () => {
    appState.overlays.velocity = ui.optVelocity.checked;
  });
  ui.optForce.addEventListener('change', () => {
    appState.overlays.force = ui.optForce.checked;
  });
  ui.optGrid.addEventListener('change', () => {
    appState.overlays.grid = ui.optGrid.checked;
  });
  ui.optLabels.addEventListener('change', () => {
    appState.overlays.labels = ui.optLabels.checked;
  });

  ui.gravitySlider.addEventListener('input', () => {
    appState.G = Number(ui.gravitySlider.value);
    ui.gravityValue.textContent = appState.G.toFixed(2);
    resetEnergyBaseline();
  });

  ui.btnFollow.addEventListener('click', () => {
    if (!appState.selectedId) return;
    appState.followId = appState.followId === appState.selectedId ? null : appState.selectedId;
    updateInspector();
  });

  ui.btnCircularize.addEventListener('click', () => {
    const body = appState.sim.bodies.find((b) => b.id === appState.selectedId);
    const primary = body ? findDominantPrimary(body) : null;
    if (!body || !primary) return;
    const { vx, vy } = computeCircularVelocity(body.x, body.y, primary, appState.G);
    body.vx = vx;
    body.vy = vy;
    resetEnergyBaseline();
    updateInspector();
  });

  ui.btnDeleteBody.addEventListener('click', () => {
    if (!appState.selectedId) return;
    appState.sim.bodies = appState.sim.bodies.filter((b) => b.id !== appState.selectedId);
    if (appState.followId === appState.selectedId) appState.followId = null;
    appState.selectedId = null;
    resetEnergyBaseline();
    updateInspector();
    updateDiagnosticsUI();
  });

  ui.btnCenter.addEventListener('click', () => {
    appState.followId = null;
    const diag = computeSystemDiagnostics(appState.sim.bodies, appState.G, appState.softening);
    appState.camera.x = diag.barycenter.x;
    appState.camera.y = diag.barycenter.y;
    appState.camera.zoom = getPresetById(appState.presetId).defaultZoom ?? 1;
    updateInspector();
  });

  ui.btnExport.addEventListener('click', () => {
    const payload = {
      app: 'OrbitForge',
      version: 1,
      G: appState.G,
      softening: appState.softening,
      bodies: cloneBodies(appState.sim.bodies, false),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `orbitforge-${appState.presetId}.json`;
    link.click();
    URL.revokeObjectURL(url);
  });

  ui.btnImport.addEventListener('click', () => ui.importFile.click());
  ui.importFile.addEventListener('change', async () => {
    const file = ui.importFile.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed.bodies) || parsed.bodies.length === 0) return;
      appState.G = Number(parsed.G) || DEFAULT_G;
      appState.softening = Number(parsed.softening) || DEFAULT_SOFTENING;
      ui.gravitySlider.value = appState.G;
      ui.gravityValue.textContent = appState.G.toFixed(2);
      appState.sim.bodies = parsed.bodies.map((b) => createBody(b));
      appState.sim.time = 0;
      appState.selectedId = appState.sim.bodies[0].id;
      appState.followId = null;
      resetEnergyBaseline();
      updateInspector();
      updateDiagnosticsUI();
    } catch {
      // Ignore malformed JSON files gracefully
    } finally {
      ui.importFile.value = '';
    }
  });

  // Canvas pointer interactions
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('pointerdown', (e) => {
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    // Right click, middle click, or Pan mode starts camera pan
    if (e.button === 1 || e.button === 2 || appState.mode === 'pan') {
      const hit = e.button === 0 ? pickBodyAtScreen(sx, sy) : null;
      if (hit) {
        appState.selectedId = hit.id;
        updateInspector();
      }
      appState.panning = { active: true, lastX: e.clientX, lastY: e.clientY };
      canvas.setPointerCapture(e.pointerId);
      return;
    }

    // Left click on an existing body selects it
    const hit = pickBodyAtScreen(sx, sy);
    if (hit) {
      appState.selectedId = hit.id;
      updateInspector();
      return;
    }

    // Shift+Click spawns a body directly into circular orbit around the dominant primary
    if (e.shiftKey) {
      const world = screenToWorld(sx, sy, appState.camera, appState.viewport.width, appState.viewport.height);
      spawnCircularBodyAt(world);
      return;
    }

    // Slingshot launch start
    const world = screenToWorld(sx, sy, appState.camera, appState.viewport.width, appState.viewport.height);
    appState.slingshot.active = true;
    appState.slingshot.startScreen = { x: sx, y: sy };
    appState.slingshot.startWorld = world;
    refreshSlingshotPreview(sx, sy);
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (appState.panning.active) {
      const dx = e.clientX - appState.panning.lastX;
      const dy = e.clientY - appState.panning.lastY;
      appState.panning.lastX = e.clientX;
      appState.panning.lastY = e.clientY;
      appState.followId = null;
      appState.camera.x -= dx / appState.camera.zoom;
      appState.camera.y -= dy / appState.camera.zoom;
      return;
    }

    if (appState.slingshot.active) {
      const rect = canvas.getBoundingClientRect();
      refreshSlingshotPreview(e.clientX - rect.left, e.clientY - rect.top);
    }
  });

  const endPointer = (e) => {
    if (appState.panning.active) {
      appState.panning.active = false;
    }
    if (appState.slingshot.active) {
      const dragged = appState.slingshot.dragDist >= 5;
      appState.slingshot.active = false;
      ui.launchTooltip.classList.add('hidden');
      if (dragged) {
        commitSlingshotBody();
      } else {
        appState.selectedId = null;
        updateInspector();
      }
    }
    if (canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
  };

  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const before = screenToWorld(sx, sy, appState.camera, appState.viewport.width, appState.viewport.height);

      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      appState.camera.zoom = Math.max(0.15, Math.min(8, appState.camera.zoom * factor));

      const after = screenToWorld(sx, sy, appState.camera, appState.viewport.width, appState.viewport.height);
      if (!appState.followId) {
        appState.camera.x += before.x - after.x;
        appState.camera.y += before.y - after.y;
      }
      ui.diagZoom.textContent = `${appState.camera.zoom.toFixed(2)}×`;
    },
    { passive: false }
  );

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if (e.code === 'Space') {
      e.preventDefault();
      ui.btnPlay.click();
    } else if (e.key === 'r' || e.key === 'R') {
      loadPreset(appState.presetId);
    } else if (e.key === 'v' || e.key === 'V') {
      ui.optVelocity.checked = !ui.optVelocity.checked;
      appState.overlays.velocity = ui.optVelocity.checked;
    } else if (e.key === 'f' || e.key === 'F') {
      ui.optForce.checked = !ui.optForce.checked;
      appState.overlays.force = ui.optForce.checked;
    } else if (e.key === 'g' || e.key === 'G') {
      ui.optGrid.checked = !ui.optGrid.checked;
      appState.overlays.grid = ui.optGrid.checked;
    } else if (e.key === 't' || e.key === 'T') {
      ui.optTrails.checked = !ui.optTrails.checked;
      appState.overlays.trails = ui.optTrails.checked;
    } else if (e.key === 'Escape') {
      appState.selectedId = null;
      appState.followId = null;
      updateInspector();
    } else if (e.key === '.') {
      ui.btnStep.click();
    }
  });
}

let frameCounter = 0;

function tick() {
  if (appState.running) {
    stepOnce(appState.baseDt * appState.timeWarp);
  }

  // Smoothly expand and fade merger shockwaves
  for (let i = appState.shockwaves.length - 1; i >= 0; i--) {
    const w = appState.shockwaves[i];
    w.currentRadius += (w.maxRadius - w.currentRadius) * 0.16 + 0.6;
    w.alpha -= 0.035;
    if (w.alpha <= 0) {
      appState.shockwaves.splice(i, 1);
    }
  }

  // Track followed body
  if (appState.followId) {
    const target = appState.sim.bodies.find((b) => b.id === appState.followId);
    if (target) {
      appState.camera.x = target.x;
      appState.camera.y = target.y;
    } else {
      appState.followId = null;
    }
  }

  const accelerations = appState.overlays.force
    ? computeAccelerations(appState.sim.bodies, appState.G, appState.softening)
    : [];
  const diag = computeSystemDiagnostics(appState.sim.bodies, appState.G, appState.softening);

  renderScene(ctx, {
    width: appState.viewport.width,
    height: appState.viewport.height,
    camera: appState.camera,
    bodies: appState.sim.bodies,
    accelerations,
    barycenter: diag.barycenter,
    selectedId: appState.selectedId,
    followId: appState.followId,
    overlays: appState.overlays,
    shockwaves: appState.shockwaves,
    slingshot: appState.slingshot,
  });

  frameCounter++;
  if (frameCounter % 6 === 0) {
    updateInspector();
    updateDiagnosticsUI(diag);
  }

  requestAnimationFrame(tick);
}

function init() {
  buildPresetButtons();
  selectTemplate('planet');
  resizeCanvas();
  bindEvents();
  loadPreset('solar-mini');
  requestAnimationFrame(tick);
}

init();

/**
 * High-DPI Canvas 2D renderer for N-body orbital visualization, slingshot
 * trajectory preview, force/velocity vectors, shockwaves, and energy sparkline.
 */

function createStarfield(count = 220) {
  let seed = 918273;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const stars = [];
  for (let i = 0; i < count; i++) {
    stars.push({
      x: rand(),
      y: rand(),
      size: 0.6 + rand() * 1.5,
      alpha: 0.18 + rand() * 0.65,
      parallax: 0.04 + rand() * 0.14,
      tint: rand() > 0.85 ? '#bae6fd' : rand() > 0.7 ? '#fde68a' : '#f8fafc',
    });
  }
  return stars;
}

const STARFIELD = createStarfield(240);

export function worldToScreen(wx, wy, camera, width, height) {
  return {
    x: (wx - camera.x) * camera.zoom + width * 0.5,
    y: (wy - camera.y) * camera.zoom + height * 0.5,
  };
}

export function screenToWorld(sx, sy, camera, width, height) {
  return {
    x: (sx - width * 0.5) / camera.zoom + camera.x,
    y: (sy - height * 0.5) / camera.zoom + camera.y,
  };
}

function drawArrow(ctx, x1, y1, x2, y2, color, headSize = 6) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 3) return;

  const angle = Math.atan2(dy, dx);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - headSize * Math.cos(angle - Math.PI / 6), y2 - headSize * Math.sin(angle - Math.PI / 6));
  ctx.lineTo(x2 - headSize * Math.cos(angle + Math.PI / 6), y2 - headSize * Math.sin(angle + Math.PI / 6));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Render the primary simulation viewport.
 */
export function renderScene(ctx, state) {
  const {
    width,
    height,
    camera,
    bodies,
    accelerations,
    barycenter,
    selectedId,
    followId,
    overlays,
    shockwaves,
    slingshot,
  } = state;

  // Deep space background
  const bgGrad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.45,
    20,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.75
  );
  bgGrad.addColorStop(0, '#0b1326');
  bgGrad.addColorStop(0.55, '#060a14');
  bgGrad.addColorStop(1, '#03050a');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle parallax starfield
  for (const star of STARFIELD) {
    const px = (((star.x * width - camera.x * star.parallax) % width) + width) % width;
    const py = (((star.y * height - camera.y * star.parallax) % height) + height) % height;
    ctx.globalAlpha = star.alpha;
    ctx.fillStyle = star.tint;
    ctx.beginPath();
    ctx.arc(px, py, star.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Polar/cartesian coordinate grid
  if (overlays.grid) {
    drawGrid(ctx, camera, width, height, barycenter);
  }

  // Orbital trails
  if (overlays.trails) {
    for (const b of bodies) {
      if (b.trail.length < 2) continue;
      const len = b.trail.length;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Draw segmented gradient trail in batches for smooth fade without heavy overhead
      const chunks = Math.min(12, len - 1);
      const chunkSize = Math.max(1, Math.floor((len - 1) / chunks));
      for (let start = 0; start < len - 1; start += chunkSize) {
        const end = Math.min(len - 1, start + chunkSize);
        const progress = (end / (len - 1));
        ctx.strokeStyle = b.color;
        ctx.globalAlpha = 0.06 + progress * 0.52;
        ctx.lineWidth = Math.max(1, Math.min(2.6, b.radius * 0.28 * camera.zoom));
        ctx.beginPath();
        const p0 = worldToScreen(b.trail[start].x, b.trail[start].y, camera, width, height);
        ctx.moveTo(p0.x, p0.y);
        for (let k = start + 1; k <= end; k++) {
          const pk = worldToScreen(b.trail[k].x, b.trail[k].y, camera, width, height);
          ctx.lineTo(pk.x, pk.y);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }

  // Predictive trajectory during slingshot aim
  if (slingshot && slingshot.active) {
    drawSlingshotPreview(ctx, slingshot, camera, width, height);
  }

  // Merger shockwaves
  for (const wave of shockwaves) {
    const pos = worldToScreen(wave.x, wave.y, camera, width, height);
    const radiusPx = wave.currentRadius * camera.zoom;
    ctx.save();
    ctx.globalAlpha = Math.max(0, wave.alpha);
    ctx.strokeStyle = wave.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, radiusPx, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Velocity & gravitational acceleration vectors
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    const pos = worldToScreen(b.x, b.y, camera, width, height);

    if (overlays.velocity) {
      const scale = 14 * camera.zoom;
      drawArrow(
        ctx,
        pos.x,
        pos.y,
        pos.x + b.vx * scale,
        pos.y + b.vy * scale,
        'rgba(56, 189, 248, 0.85)',
        5.5
      );
    }

    if (overlays.force && accelerations[i]) {
      const a = accelerations[i];
      const mag = Math.hypot(a.ax, a.ay);
      if (mag > 1e-6) {
        // Log-compressed scaling so close-encounter forces remain readable on screen
        const displayLen = Math.min(95, 18 * Math.log1p(mag * 8)) * Math.min(1.4, Math.max(0.6, camera.zoom));
        const ux = a.ax / mag;
        const uy = a.ay / mag;
        drawArrow(
          ctx,
          pos.x,
          pos.y,
          pos.x + ux * displayLen,
          pos.y + uy * displayLen,
          'rgba(251, 191, 36, 0.88)',
          5.5
        );
      }
    }
  }

  // Celestial bodies
  for (const b of bodies) {
    const pos = worldToScreen(b.x, b.y, camera, width, height);
    const r = Math.max(2.2, b.radius * camera.zoom);

    if (pos.x + r * 4 < 0 || pos.x - r * 4 > width || pos.y + r * 4 < 0 || pos.y - r * 4 > height) {
      continue;
    }

    // Outer glow / stellar corona
    const glowRadius = b.isStar ? r * 3.4 : r * 2.1;
    const glow = ctx.createRadialGradient(pos.x, pos.y, r * 0.2, pos.x, pos.y, glowRadius);
    glow.addColorStop(0, b.color);
    glow.addColorStop(0.35, b.isStar ? `${b.color}66` : `${b.color}33`);
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, glowRadius, 0, Math.PI * 2);
    ctx.fill();

    // Solid body disc with crisp highlight
    const sphereGrad = ctx.createRadialGradient(
      pos.x - r * 0.32,
      pos.y - r * 0.32,
      r * 0.1,
      pos.x,
      pos.y,
      r
    );
    sphereGrad.addColorStop(0, '#ffffff');
    sphereGrad.addColorStop(0.28, b.color);
    sphereGrad.addColorStop(1, b.isStar ? b.color : '#090d16');

    ctx.fillStyle = sphereGrad;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
    ctx.fill();

    // Selection or camera-follow reticle
    if (b.id === selectedId || b.id === followId) {
      const ringR = r + 6;
      ctx.save();
      ctx.strokeStyle = b.id === followId ? '#34d399' : '#e2e8f0';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Body labels (offset diagonally above/right to avoid overlapping horizontal vectors)
    if (overlays.labels && (b.isStar || b.mass >= 0.3 || b.id === selectedId || bodies.length <= 10)) {
      ctx.save();
      ctx.font = '500 11px "Inter", system-ui, sans-serif';
      ctx.fillStyle = b.id === selectedId ? '#f8fafc' : 'rgba(203, 213, 225, 0.85)';
      ctx.fillText(b.name, pos.x + r + 6, pos.y - r - 2);
      ctx.restore();
    }
  }
}

function drawGrid(ctx, camera, width, height, barycenter) {
  const stepWorld = chooseGridStep(camera.zoom);
  const topLeft = screenToWorld(0, 0, camera, width, height);
  const bottomRight = screenToWorld(width, height, camera, width, height);

  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1;

  const startX = Math.floor(topLeft.x / stepWorld) * stepWorld;
  for (let wx = startX; wx <= bottomRight.x; wx += stepWorld) {
    const sx = worldToScreen(wx, 0, camera, width, height).x;
    ctx.beginPath();
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, height);
    ctx.stroke();
  }

  const startY = Math.floor(topLeft.y / stepWorld) * stepWorld;
  for (let wy = startY; wy <= bottomRight.y; wy += stepWorld) {
    const sy = worldToScreen(0, wy, camera, width, height).y;
    ctx.beginPath();
    ctx.moveTo(0, sy);
    ctx.lineTo(width, sy);
    ctx.stroke();
  }

  // Concentric reference rings around origin
  const origin = worldToScreen(0, 0, camera, width, height);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.09)';
  for (let ring = 1; ring <= 4; ring++) {
    const rr = ring * stepWorld * camera.zoom;
    if (rr > 18 && rr < Math.max(width, height) * 1.5) {
      ctx.beginPath();
      ctx.arc(origin.x, origin.y, rr, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // System barycenter crosshair
  if (barycenter) {
    const bc = worldToScreen(barycenter.x, barycenter.y, camera, width, height);
    ctx.strokeStyle = 'rgba(244, 114, 182, 0.45)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(bc.x - 6, bc.y);
    ctx.lineTo(bc.x + 6, bc.y);
    ctx.moveTo(bc.x, bc.y - 6);
    ctx.lineTo(bc.x, bc.y + 6);
    ctx.stroke();
  }
  ctx.restore();
}

function chooseGridStep(zoom) {
  const targetPx = 95;
  const raw = targetPx / Math.max(0.05, zoom);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  if (norm < 1.5) return mag;
  if (norm < 3.5) return 2 * mag;
  if (norm < 7.5) return 5 * mag;
  return 10 * mag;
}

function drawSlingshotPreview(ctx, slingshot, camera, width, height) {
  const { startWorld, vx, vy, radius, color, predictedPoints } = slingshot;
  const origin = worldToScreen(startWorld.x, startWorld.y, camera, width, height);

  // Predicted curved trajectory
  if (predictedPoints && predictedPoints.length > 1) {
    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.78)';
    ctx.beginPath();
    const first = worldToScreen(predictedPoints[0].x, predictedPoints[0].y, camera, width, height);
    ctx.moveTo(first.x, first.y);
    for (let i = 1; i < predictedPoints.length; i++) {
      const pt = worldToScreen(predictedPoints[i].x, predictedPoints[i].y, camera, width, height);
      ctx.lineTo(pt.x, pt.y);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Launch velocity vector
  const tipWorld = { x: startWorld.x + vx * 24, y: startWorld.y + vy * 24 };
  const tip = worldToScreen(tipWorld.x, tipWorld.y, camera, width, height);
  drawArrow(ctx, origin.x, origin.y, tip.x, tip.y, '#22d3ee', 7);

  // Ghost body preview
  const r = Math.max(3, radius * camera.zoom);
  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.arc(origin.x, origin.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

/**
 * Render the live Energy Drift (% ΔE/E0) sparkline chart.
 */
export function renderEnergyChart(canvas, history, integrator) {
  if (!canvas) return;
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;

  const targetW = Math.round(rect.width * dpr);
  const targetH = Math.round(rect.height * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const w = rect.width;
  const h = rect.height;

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
  ctx.fillRect(0, 0, w, h);

  // Zero-baseline
  const midY = h * 0.5;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, midY);
  ctx.lineTo(w, midY);
  ctx.stroke();

  if (history.length < 2) return;

  let maxAbs = 0.05;
  for (const val of history) {
    maxAbs = Math.max(maxAbs, Math.abs(val));
  }

  const strokeColor = integrator === 'verlet' ? '#34d399' : '#fb7185';
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 1.75;
  ctx.beginPath();
  for (let i = 0; i < history.length; i++) {
    const x = (i / (history.length - 1)) * (w - 4) + 2;
    const clamped = Math.max(-1, Math.min(1, history[i] / maxAbs));
    const y = midY - clamped * (h * 0.4);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

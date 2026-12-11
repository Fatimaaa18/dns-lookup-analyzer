/**
 * DNS Atlas — a light sculpture of a network, drawn in Canvas 2D.
 * The geometry and packets are abstract artwork, never measured DNS traffic.
 *
 * Rendering order is deliberate: distant orbits → opaque shaded volume →
 * visible surface detail → near orbits. The volume genuinely occludes geometry.
 * Geometry/projection buffers are reused; diffuse lighting is cached on resize.
 */
const TAU = Math.PI * 2;
const FRAME_INTERVAL = 1000 / 30;
const MAX_DPR = 1.75;
const PARTICLE_COUNT = 3600;
const CURVE_STEPS = 112;
const ORBIT_STEPS = 160;
const LIGHT_BINS = 8;
const PALETTE = { line: '201, 140, 104', bright: '255, 210, 174', particle: '219, 217, 204' };

function makeBuffer(count) {
  return { points: new Float32Array(count * 3), projected: new Float32Array(count * 4), count };
}

function setSpherical(buffer, index, latitude, longitude) {
  const horizontal = Math.cos(latitude);
  buffer[index] = Math.cos(longitude) * horizontal;
  buffer[index + 1] = Math.sin(latitude);
  buffer[index + 2] = Math.sin(longitude) * horizontal;
}

function orbitalPoint(orbit, angle, target, offset = 0, scale = 1) {
  const cosine = Math.cos(angle) * scale;
  const sine = Math.sin(angle) * scale;
  for (let axis = 0; axis < 3; axis += 1) {
    target[offset + axis] = orbit.origin[axis] + orbit.u[axis] * cosine + orbit.v[axis] * sine;
  }
}

function makeGeometry() {
  const particles = makeBuffer(PARTICLE_COUNT);
  particles.mask = new Uint8Array(PARTICLE_COUNT);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < PARTICLE_COUNT; i += 1) {
    const y = 1 - 2 * ((i + 0.5) / PARTICLE_COUNT);
    const a = i * goldenAngle;
    const r = Math.sqrt(1 - y * y);
    const x = Math.cos(a) * r; const z = Math.sin(a) * r;
    particles.points.set([x, y, z], i * 3);
    const field = Math.sin(x * 7 + z * 3) + Math.cos(y * 10 - z * 6);
    particles.mask[i] = field >= -0.38 || i % 4 === 0 ? 1 : 0;
  }

  // Sweeping, gently warped contours avoid geographical latitude/longitude.
  const curves = [];
  for (let band = 0; band < 25; band += 1) {
    const curve = makeBuffer(CURVE_STEPS + 1);
    const latitude = -1.24 + (band / 24) * 2.48;
    for (let j = 0; j <= CURVE_STEPS; j += 1) {
      const a = j / CURVE_STEPS * TAU;
      const wave = Math.cos(latitude) * (Math.sin(a * 2 + latitude * 1.8) * 0.105
        + Math.sin(a * 3 - latitude) * 0.026);
      setSpherical(curve.points, j * 3, latitude + wave, a);
    }
    curve.weight = band % 5 === 0 ? 1 : 0.62;
    curves.push(curve);
  }
  // A few cross-contours make the flow read as a network embedded in a surface.
  for (let band = 0; band < 5; band += 1) {
    const curve = makeBuffer(CURVE_STEPS + 1);
    const longitude = band * Math.PI / 5 + 0.18;
    for (let j = 0; j <= CURVE_STEPS; j += 1) {
      const a = j / CURVE_STEPS * TAU;
      const bend = longitude + Math.sin(a * 2) * 0.15;
      curve.points.set([Math.cos(a) * Math.cos(bend), Math.sin(a), Math.cos(a) * Math.sin(bend)], j * 3);
    }
    curve.weight = 0.44;
    curves.push(curve);
  }

  // Sparse short great-circle connections: no geography and no fabricated data.
  const connections = [];
  for (let i = 0; i < PARTICLE_COUNT; i += 17) {
    const a = i * 3;
    let nearest = -1;
    let distance = Infinity;
    for (let j = i + 19; j < Math.min(PARTICLE_COUNT, i + 165); j += 1) {
      const b = j * 3;
      const d = (particles.points[a] - particles.points[b]) ** 2
        + (particles.points[a + 1] - particles.points[b + 1]) ** 2
        + (particles.points[a + 2] - particles.points[b + 2]) ** 2;
      if (d < distance && d > 0.018) { distance = d; nearest = b; }
    }
    if (nearest < 0 || distance > 0.20) continue;
    const connection = makeBuffer(8);
    for (let j = 0; j < 8; j += 1) {
      const t = j / 7;
      const x = particles.points[a] * (1 - t) + particles.points[nearest] * t;
      const y = particles.points[a + 1] * (1 - t) + particles.points[nearest + 1] * t;
      const z = particles.points[a + 2] * (1 - t) + particles.points[nearest + 2] * t;
      const length = Math.hypot(x, y, z);
      connection.points.set([x / length, y / length, z / length], j * 3);
    }
    connection.weight = 0.55;
    connections.push(connection);
  }

  // Three crossing, oblique metallic orbits surround the dark sculpture.
  // These are three-dimensional ellipses, not flat circles laid over the image.
  const definitions = [
    { origin: [0.015, -0.035, 0], u: [1.28, -0.55, 0], v: [0.18, 0.43, 1.11], offset: 1.20, speed: 0.105, weight: 1 },
    { origin: [-0.015, 0.025, 0], u: [1.19, 0.58, 0], v: [-0.232, 0.49, 1.006], offset: 3.80, speed: -0.074, weight: 0.58 },
    { origin: [0.025, 0.025, 0], u: [0.68, -1.12, 0.045], v: [0.43, 0.26, 1.05], offset: 0.45, speed: 0.064, weight: 0.42 },
  ];
  const orbits = definitions.map((definition) => {
    const orbit = Object.assign(makeBuffer(ORBIT_STEPS + 1), definition);
    orbit.ribbon = makeBuffer(ORBIT_STEPS + 1);
    orbit.trail = makeBuffer(11);
    for (let j = 0; j <= ORBIT_STEPS; j += 1) {
      orbitalPoint(orbit, j / ORBIT_STEPS * TAU, orbit.points, j * 3);
      orbitalPoint(orbit, j / ORBIT_STEPS * TAU, orbit.ribbon.points, j * 3, 0.985);
    }
    return orbit;
  });
  return { particles, curves: [...curves, ...connections], orbits };
}

/** A fixed key light reveals volume while the network rotates through it. */
function diffuse(x, y, z) {
  return Math.max(0, -x * 0.62 - y * 0.72 + z * 0.30);
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{toggleButton?: HTMLButtonElement}} options
 * @returns {{pause: Function, resume: Function, destroy: Function}}
 */
export function initSphere(canvas, { toggleButton } = {}) {
  const noop = { pause() {}, resume() {}, setLookupPending() {}, destroy() {} };
  let context;
  try { context = canvas?.getContext('2d', { alpha: true }); } catch { /* Keep the static SVG. */ }
  if (!canvas || !context) {
    if (toggleButton) {
      toggleButton.disabled = true;
      toggleButton.setAttribute('aria-pressed', 'true');
      toggleButton.setAttribute('aria-label', 'Static network illustration');
      const label = toggleButton.querySelector('[data-motion-label]');
      if (label) label.textContent = 'Static view';
    }
    return noop;
  }

  const stage = canvas.parentElement || canvas;
  const fallback = stage.querySelector?.('[data-sphere-fallback], .sphere-fallback');
  const fallbackWasHidden = fallback?.hidden;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const geometry = makeGeometry();
  const pointer = { x: 0, y: 0, currentX: 0, currentY: 0 };
  const matrix = new Float32Array(9);
  const orbitMatrix = new Float32Array(9);
  const surface = document.createElement('canvas');
  const surfaceContext = surface.getContext('2d', { alpha: true });
  const particleColors = Array.from({ length: LIGHT_BINS }, (_, i) => `rgba(${i >= 5 ? PALETTE.bright : PALETTE.particle},${0.22 + i * 0.092})`);
  // Lit filaments remain legible at laptop scale without flattening the shadow side.
  const contourColors = Array.from({ length: LIGHT_BINS }, (_, i) =>
    `rgba(${i >= 5 ? '220, 172, 137' : PALETTE.line},${0.06 + i * 0.061})`);
  let width = 1;
  let height = 1;
  let dpr = 1;
  let radius = 1;
  let centerX = 0;
  let centerY = 0;
  let clock = 0;
  let lookupPending = false;
  let pendingAge = 0;
  let pendingEnergy = 0;
  let previousFrame = null;
  let animationFrame = 0;
  let inViewport = true;
  let userPaused = false;
  let destroyed = false;
  let renderCount = 0;
  let renderCost = 0;
  let samples = 0;
  let atmosphere;
  let rim;
  let orbitalLight;

  function hasRenderableSize() { return width >= 2 && height >= 2; }

  function motionState() {
    if (document.hidden) return 'hidden';
    if (!inViewport || !hasRenderableSize()) return 'offscreen';
    if (reducedMotion.matches) return 'reduced';
    return userPaused ? 'paused' : 'running';
  }

  function diagnostics(force = false) {
    if (!force && renderCount % 30 !== 0 && renderCount !== 1) return;
    canvas.dataset.renderCount = String(renderCount);
    canvas.dataset.renderMs = (samples ? renderCost / samples : 0).toFixed(2);
    canvas.dataset.dpr = String(dpr);
    canvas.dataset.motionState = motionState();
    canvas.dataset.lookupEnergy = pendingEnergy.toFixed(3);
    if (samples >= 60) { renderCost = 0; samples = 0; }
  }

  function updateToggle() {
    diagnostics(true);
    if (!toggleButton) return;
    const paused = userPaused || reducedMotion.matches;
    toggleButton.setAttribute('aria-pressed', String(paused));
    toggleButton.disabled = reducedMotion.matches;
    const text = reducedMotion.matches ? 'Reduced motion' : paused ? 'Resume motion' : 'Pause motion';
    toggleButton.setAttribute('aria-label', reducedMotion.matches
      ? 'Network motion paused by your reduced motion preference' : `${text} of network illustration`);
    toggleButton.title = reducedMotion.matches ? 'Your system preference keeps this illustration still.' : '';
    const label = toggleButton.querySelector('[data-motion-label]');
    if (label) label.textContent = text;
  }

  function setMatrix(target, yaw, pitch, roll) {
    const sy = Math.sin(yaw); const cy = Math.cos(yaw);
    const sx = Math.sin(pitch); const cx = Math.cos(pitch);
    const sz = Math.sin(roll); const cz = Math.cos(roll);
    target[0] = cy * cz - sy * sx * sz;
    target[1] = -cx * sz;
    target[2] = sy * cz + cy * sx * sz;
    target[3] = cy * sz + sy * sx * cz;
    target[4] = cx * cz;
    target[5] = sy * sz - cy * sx * cz;
    target[6] = -sy * cx;
    target[7] = sx;
    target[8] = cy * cx;
  }

  function project(buffer, transform, attenuateParticles = false, scale = 1) {
    const points = buffer.points; const output = buffer.projected;
    for (let i = 0, j = 0; i < points.length; i += 3, j += 4) {
      const x = points[i] * transform[0] + points[i + 1] * transform[1] + points[i + 2] * transform[2];
      const y = points[i] * transform[3] + points[i + 1] * transform[4] + points[i + 2] * transform[5];
      const z = points[i] * transform[6] + points[i + 1] * transform[7] + points[i + 2] * transform[8];
      output[j] = centerX + x * radius * scale;
      output[j + 1] = centerY + y * radius * scale;
      output[j + 2] = z * scale;
      // Grazing particles recede into the material; near-facing points stay crisp.
      const depthLight = attenuateParticles ? 0.70 + Math.max(0, z) * 0.30 : 1;
      output[j + 3] = Math.min(LIGHT_BINS - 1, Math.floor(diffuse(x, y, z) * depthLight * LIGHT_BINS));
    }
  }

  function isVisible(points, offset) {
    const x = (points[offset] - centerX) / radius;
    const y = (points[offset + 1] - centerY) / radius;
    const distance = x * x + y * y;
    return distance >= 1 || points[offset + 2] >= Math.sqrt(1 - distance) - 0.008;
  }

  function cacheSurface() {
    // At most 640² cached texels; this work never runs inside the animation loop.
    const size = Math.min(640, Math.max(2, Math.ceil(radius * 2 * dpr)));
    surface.width = size; surface.height = size;
    if (surfaceContext?.createImageData) {
      const image = surfaceContext.createImageData(size, size);
      const pixels = image.data;
      const stops = [0, 0.28, 0.55, 0.80, 1];
      const colors = [[3, 10, 9], [14, 26, 25], [43, 44, 37], [127, 78, 52], [225, 166, 124]];
      for (let py = 0; py < size; py += 1) {
        const y = (py + 0.5) / size * 2 - 1;
        for (let px = 0; px < size; px += 1) {
          const x = (px + 0.5) / size * 2 - 1;
          const squared = x * x + y * y;
          if (squared >= 1) continue;
          const z = Math.sqrt(1 - squared);
          const light = diffuse(x, y, z);
          const fresnel = 1 - z;
          const edgeLight = Math.max(0, -x * 0.60 - y * 0.80);
          const shade = Math.min(1, 0.06 + 0.57 * light ** 2
            * (0.36 + 0.64 * Math.sqrt(fresnel)) + 0.83 * fresnel ** 4 * edgeLight ** 1.6);
          let stop = 0;
          while (stop < 3 && shade > stops[stop + 1]) stop += 1;
          const mix = (shade - stops[stop]) / (stops[stop + 1] - stops[stop]);
          // Fine, deterministic material grain; no texture download or shimmer.
          const noise = (((px * 73856093) ^ (py * 19349663)) >>> 0) % 101 / 100 - 0.5;
          const index = (py * size + px) * 4;
          for (let channel = 0; channel < 3; channel += 1) {
            pixels[index + channel] = colors[stop][channel] * (1 - mix) + colors[stop + 1][channel] * mix + noise * 3;
          }
          pixels[index + 3] = Math.min(1, (1 - Math.sqrt(squared)) * size * 0.65) * 255;
        }
      }
      surfaceContext.putImageData(image, 0, 0);
    }

    atmosphere = context.createRadialGradient(centerX - radius * 0.22, centerY - radius * 0.20,
      radius * 0.6, centerX, centerY, radius * 1.18);
    atmosphere.addColorStop(0, 'rgba(201, 140, 104, 0.11)');
    atmosphere.addColorStop(0.8, 'rgba(109, 66, 44, 0.045)');
    atmosphere.addColorStop(1, 'rgba(95, 46, 27, 0)');
    rim = context.createLinearGradient(centerX - radius * 0.8, centerY - radius * 0.9,
      centerX + radius * 0.8, centerY + radius * 0.9);
    rim.addColorStop(0, 'rgba(249, 201, 163, 0.96)');
    rim.addColorStop(0.36, 'rgba(201, 140, 104, 0.53)');
    rim.addColorStop(0.65, 'rgba(115, 141, 129, 0.12)');
    rim.addColorStop(1, 'rgba(115, 141, 129, 0.05)');
    orbitalLight = context.createLinearGradient(centerX - radius * 0.3, centerY - radius * 1.2,
      centerX + radius * 0.6, centerY + radius * 1.1);
    orbitalLight.addColorStop(0, 'rgba(244, 193, 153, 0.94)');
    orbitalLight.addColorStop(0.44, 'rgba(201, 140, 104, 0.79)');
    orbitalLight.addColorStop(1, 'rgba(201, 140, 104, 0.52)');
  }

  function drawOrbit(orbit, front) {
    const points = orbit.projected;
    context.beginPath();
    let drawing = false;
    for (let i = 0; i < points.length - 4; i += 4) {
      const belongs = front ? points[i + 2] >= 0 && isVisible(points, i) : points[i + 2] < 0;
      if (!belongs) { drawing = false; continue; }
      if (!drawing) context.moveTo(points[i], points[i + 1]);
      context.lineTo(points[i + 4], points[i + 5]);
      drawing = true;
    }
    context.strokeStyle = front ? orbitalLight : `rgba(${PALETTE.line},${orbit.weight === 1 ? 0.44 : 0.30})`;
    context.globalAlpha = orbit.weight;
    context.lineWidth = front && orbit.weight === 1 ? 1.15 : 0.75;
    context.stroke();
    context.globalAlpha = 1;
  }

  function drawRibbon(orbit) {
    const outer = orbit.projected; const inner = orbit.ribbon.projected;
    context.fillStyle = orbitalLight;
    context.globalAlpha = 0.13;
    context.beginPath();
    for (let i = 0; i < outer.length - 4; i += 4) {
      if (outer[i + 2] <= 0 || !isVisible(inner, i) || !isVisible(inner, i + 4)) continue;
      context.moveTo(outer[i], outer[i + 1]);
      context.lineTo(outer[i + 4], outer[i + 5]);
      context.lineTo(inner[i + 4], inner[i + 5]);
      context.lineTo(inner[i], inner[i + 1]);
      context.closePath();
    }
    context.fill();
    context.globalAlpha = 1;
  }

  function drawSurfaceDetail() {
    // Quantised light bins batch thousands of lines/dots into only 16 paths.
    for (let bin = 0; bin < LIGHT_BINS; bin += 1) {
      context.beginPath();
      for (const curve of geometry.curves) {
        const points = curve.projected;
        for (let i = 0; i < points.length - 4; i += 4) {
          if (points[i + 2] <= 0.018 || points[i + 6] <= 0.018) continue;
          const lightBin = Math.floor(points[i + 3] * curve.weight);
          if (lightBin !== bin) continue;
          context.moveTo(points[i], points[i + 1]);
          context.lineTo(points[i + 4], points[i + 5]);
        }
      }
      context.strokeStyle = contourColors[bin];
      context.lineWidth = bin >= 5 ? 0.55 : 0.46;
      context.stroke();

      context.beginPath();
      const points = geometry.particles.projected;
      for (let i = 0; i < points.length; i += 4) {
        if (points[i + 2] <= 0 || points[i + 3] !== bin) continue;
        const node = i / 4;
        const depth = Math.max(0, points[i + 2]);
        if (!geometry.particles.mask[node]) continue;
        const size = node % 31 === 0 ? 0.73 + depth * 0.45 : 0.41 + depth * 0.40;
        context.moveTo(points[i] + size, points[i + 1]);
        context.arc(points[i], points[i + 1], size, 0, TAU);
      }
      context.fillStyle = pendingEnergy > 0
        ? `rgba(${bin >= 5 ? PALETTE.bright : PALETTE.particle},${Math.min(1, 0.22 + bin * 0.092 + pendingEnergy * 0.12)})`
        : particleColors[bin];
      context.fill();
    }
  }

  function drawPacket(orbit) {
    const points = orbit.trail.projected;
    // An orbit can pass behind the body: packets disappear there, too.
    for (let i = points.length - 8; i >= 0; i -= 4) {
      if (!isVisible(points, i) || !isVisible(points, i + 4)) continue;
      context.beginPath();
      context.moveTo(points[i], points[i + 1]);
      context.lineTo(points[i + 4], points[i + 5]);
      context.strokeStyle = `rgba(${PALETTE.bright},${(1 - i / points.length) * 0.52})`;
      context.lineWidth = 1.2;
      context.stroke();
    }
    if (!isVisible(points, 0)) return;
    context.fillStyle = `rgba(${PALETTE.line},0.12)`;
    context.beginPath();
    context.arc(points[0], points[1], 4.2 + pendingEnergy * 1.1, 0, TAU);
    context.fill();
    context.fillStyle = `rgba(${PALETTE.bright},0.96)`;
    context.beginPath();
    context.arc(points[0], points[1], orbit.weight === 1 ? 1.85 : 1.35, 0, TAU);
    context.fill();
  }

  function render() {
    if (destroyed || width < 2 || height < 2) return;
    const started = performance.now();
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.clearRect(0, 0, width, height);
    setMatrix(matrix, 0.38 + clock * 0.023 + pointer.currentX, -0.24 + pointer.currentY, -0.24);
    setMatrix(orbitMatrix, Math.sin(clock * 0.012) * 0.09 + pointer.currentX * 0.65,
      pointer.currentY * 0.65, Math.sin(clock * 0.007) * 0.035);
    project(geometry.particles, matrix, true);
    for (const curve of geometry.curves) project(curve, matrix);
    const convergence = 1 - pendingEnergy * 0.035;
    for (const orbit of geometry.orbits) {
      project(orbit, orbitMatrix, false, convergence);
      project(orbit.ribbon, orbitMatrix, false, convergence);
      const angle = orbit.offset + clock * orbit.speed;
      for (let step = 0; step < orbit.trail.count; step += 1) {
        orbitalPoint(orbit, angle - step * 0.014 * Math.sign(orbit.speed), orbit.trail.points, step * 3);
      }
      project(orbit.trail, orbitMatrix, false, convergence);
    }

    context.fillStyle = atmosphere;
    context.beginPath(); context.arc(centerX, centerY, radius * 1.18, 0, TAU); context.fill();
    for (const orbit of geometry.orbits) drawOrbit(orbit, false);
    if (surfaceContext?.createImageData) {
      context.drawImage(surface, centerX - radius, centerY - radius, radius * 2, radius * 2);
    } else {
      // Defensive fallback for a partial Canvas implementation.
      const shading = context.createRadialGradient(centerX - radius * 0.62, centerY - radius * 0.65, 0,
        centerX, centerY, radius * 1.5);
      shading.addColorStop(0, '#d6a17e'); shading.addColorStop(0.35, '#68412d'); shading.addColorStop(1, '#07100e');
      context.fillStyle = shading;
      context.beginPath(); context.arc(centerX, centerY, radius, 0, TAU); context.fill();
    }
    context.strokeStyle = rim; context.lineWidth = 1.22 + pendingEnergy * 0.22;
    context.beginPath(); context.arc(centerX, centerY, radius - 0.1, 0, TAU); context.stroke();
    drawSurfaceDetail();
    drawRibbon(geometry.orbits[0]);
    for (const orbit of geometry.orbits) drawOrbit(orbit, true);
    for (const orbit of geometry.orbits) drawPacket(orbit);

    renderCount += 1;
    renderCost += performance.now() - started;
    samples += 1;
    diagnostics();
    // Hide the static fallback only after the first successful drawn frame.
    if (canvas.dataset.ready !== 'true') {
      canvas.dataset.ready = 'true';
      stage.classList.add('sphere-ready');
      if (fallback) fallback.hidden = true;
    }
  }

  function shouldAnimate() {
    return !destroyed && !userPaused && !reducedMotion.matches && !document.hidden && inViewport && hasRenderableSize();
  }

  function frame(timestamp) {
    animationFrame = 0;
    if (!shouldAnimate()) return;
    const delta = previousFrame === null ? FRAME_INTERVAL : timestamp - previousFrame;
    if (delta >= FRAME_INTERVAL) {
      const seconds = previousFrame === null ? 0 : Math.min(delta / 1000, 0.065);
      // No minimum request duration: the ramp only accrues on visible frames.
      // A fast response settles before the 100 ms decorative onset.
      if (lookupPending) {
        pendingAge += seconds;
        const target = pendingAge > .10 ? 1 : 0;
        pendingEnergy += (target - pendingEnergy) * (1 - Math.exp(-seconds * 4));
      } else { pendingAge = 0; pendingEnergy = 0; }
      clock += seconds * (1 + pendingEnergy * .55);
      const damping = 1 - Math.exp(-seconds * 3.6);
      pointer.currentX += (pointer.x - pointer.currentX) * damping;
      pointer.currentY += (pointer.y - pointer.currentY) * damping;
      previousFrame = timestamp - delta % FRAME_INTERVAL;
      render();
    }
    animationFrame = requestAnimationFrame(frame);
  }

  function reconcileAnimation() {
    if (destroyed) return;
    if (animationFrame) cancelAnimationFrame(animationFrame);
    animationFrame = 0;
    previousFrame = null;
    if (!shouldAnimate()) { pendingAge = 0; pendingEnergy = 0; }
    updateToggle();
    if (shouldAnimate()) animationFrame = requestAnimationFrame(frame);
    else if (inViewport && !document.hidden) render();
    diagnostics(true);
  }

  function resize() {
    if (destroyed) return;
    const rect = canvas.getBoundingClientRect();
    const nextWidth = Math.max(1, rect.width);
    const nextHeight = Math.max(1, rect.height);
    const nextDpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    if (width === nextWidth && height === nextHeight && dpr === nextDpr) return;
    const wasRenderable = hasRenderableSize();
    width = nextWidth; height = nextHeight; dpr = nextDpr;
    radius = Math.min(width, height) * 0.357;
    centerX = width * 0.50; centerY = height * 0.52;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    if (hasRenderableSize()) cacheSurface();
    if (inViewport && !document.hidden) render();
    // ResizeObserver also pauses display:none panels when IntersectionObserver is unavailable.
    if (wasRenderable !== hasRenderableSize()) reconcileAnimation();
    diagnostics(true);
  }

  function onPointerMove(event) {
    if (reducedMotion.matches || userPaused || event.pointerType === 'touch') return;
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pointer.x = ((event.clientX - rect.left) / rect.width - 0.5) * 0.27;
    pointer.y = ((event.clientY - rect.top) / rect.height - 0.5) * 0.19;
  }
  function onPointerLeave() { pointer.x = 0; pointer.y = 0; }
  function onToggle() { userPaused = !userPaused; reconcileAnimation(); }
  function onMotionPreference() {
    if (reducedMotion.matches) {
      pointer.x = 0; pointer.y = 0; pointer.currentX = 0; pointer.currentY = 0;
    }
    reconcileAnimation();
  }

  const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  resizeObserver?.observe(canvas);
  if (!resizeObserver) window.addEventListener('resize', resize, { passive: true });
  const intersectionObserver = typeof IntersectionObserver !== 'undefined'
    ? new IntersectionObserver(([entry]) => {
      if (!entry || destroyed) return;
      inViewport = entry.isIntersecting;
      reconcileAnimation();
    }, { threshold: 0.01 }) : null;
  intersectionObserver?.observe(canvas);
  stage.addEventListener('pointermove', onPointerMove, { passive: true });
  stage.addEventListener('pointerleave', onPointerLeave, { passive: true });
  toggleButton?.addEventListener('click', onToggle);
  document.addEventListener('visibilitychange', reconcileAnimation);
  if (reducedMotion.addEventListener) reducedMotion.addEventListener('change', onMotionPreference);
  else reducedMotion.addListener?.(onMotionPreference);

  resize();
  reconcileAnimation();

  return {
    setLookupPending(pending) {
      if (destroyed) return;
      lookupPending = Boolean(pending);
      if (!lookupPending) { pendingAge = 0; pendingEnergy = 0; }
      // Do not schedule another loop or redraw a user-paused/reduced canvas.
      diagnostics(true);
    },
    pause() { userPaused = true; reconcileAnimation(); },
    resume() { userPaused = false; reconcileAnimation(); },
    destroy() {
      destroyed = true;
      if (animationFrame) cancelAnimationFrame(animationFrame);
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      if (!resizeObserver) window.removeEventListener('resize', resize);
      stage.removeEventListener('pointermove', onPointerMove);
      stage.removeEventListener('pointerleave', onPointerLeave);
      toggleButton?.removeEventListener('click', onToggle);
      document.removeEventListener('visibilitychange', reconcileAnimation);
      if (reducedMotion.removeEventListener) reducedMotion.removeEventListener('change', onMotionPreference);
      else reducedMotion.removeListener?.(onMotionPreference);
      stage.classList.remove('sphere-ready');
      for (const key of ['ready', 'renderCount', 'renderMs', 'dpr', 'motionState', 'lookupEnergy']) delete canvas.dataset[key];
      if (fallback) fallback.hidden = fallbackWasHidden;
      surface.width = 0; surface.height = 0;
      context.clearRect(0, 0, canvas.width, canvas.height);
    },
  };
}

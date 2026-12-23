import { state } from '../state.js';

export const TOUCH_FX_MODES = [
  { id: 'off', label: 'Off' },
  { id: 'stars', label: 'Estrelas' },
  { id: 'trail', label: 'Traço' },
  { id: 'sparks', label: 'Faíscas' },
  { id: 'ripples', label: 'Ondas' }
];

export const TOUCH_FX_COLORS = [
  { id: 'accent', label: 'Tema' },
  { id: 'rainbow', label: 'Arco-íris' },
  { id: 'gold', label: 'Ouro' },
  { id: 'ice', label: 'Gelo' }
];

export const TOUCH_FX_INTENSITIES = [
  { id: 'subtle', label: 'Sutil', mult: 0.65 },
  { id: 'normal', label: 'Médio', mult: 1.0 },
  { id: 'vivid', label: 'Vivo', mult: 1.45 }
];

let canvas = null;
let ctx = null;
let dpr = 1;
let rafId = 0;
let initialized = false;
let hueTick = 0;

const particles = [];
const trailPoints = [];
const ripples = [];
let lastSpawnX = -999;
let lastSpawnY = -999;
let lastSpawnTime = 0;

function getCfg() {
  const fx = state.ui?.touchFx || {};
  return {
    mode: fx.mode || 'stars',
    color: fx.color || 'accent',
    intensity: fx.intensity || 'normal'
  };
}

function getIntensityMult(intensity) {
  return TOUCH_FX_INTENSITIES.find(i => i.id === intensity)?.mult || 1;
}

function resolveColor(colorMode, offset = 0) {
  if (colorMode === 'rainbow') {
    const h = (hueTick + offset * 28) % 360;
    return `hsl(${h}, 92%, 68%)`;
  }
  if (colorMode === 'gold') {
    const palette = ['#fbbf24', '#fde047', '#f59e0b', '#fef08a'];
    return palette[Math.abs(Math.floor(offset)) % palette.length];
  }
  if (colorMode === 'ice') {
    const palette = ['#38bdf8', '#7dd3fc', '#a5f3fc', '#e0f2fe'];
    return palette[Math.abs(Math.floor(offset)) % palette.length];
  }
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
  return accent || '#40eac4';
}

function resizeCanvas() {
  if (!canvas) return;
  dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function startLoop() {
  if (rafId) return;
  rafId = requestAnimationFrame(tick);
}

function spawnStar(x, y, mult, colorMode, isTap = false) {
  const count = isTap ? Math.max(2, Math.round(5 * mult)) : Math.max(1, Math.round(1.6 * mult));
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * Math.random());
    const speed = (isTap ? 1.4 : 0.7) + Math.random() * (isTap ? 2.4 : 1.5);
    particles.push({
      kind: 'star',
      x: x + (Math.random() - 0.5) * 8,
      y: y + (Math.random() - 0.5) * 8,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - (isTap ? 1.6 : 0.9),
      gravity: 0.065,
      size: (3.2 + Math.random() * 4.2) * Math.min(1.25, mult),
      rot: Math.random() * Math.PI,
      vrot: (Math.random() - 0.5) * 0.16,
      alpha: 0.95,
      decay: 0.02 + Math.random() * 0.014,
      points: Math.random() > 0.45 ? 4 : 5,
      color: resolveColor(colorMode, i + particles.length)
    });
  }
}

function spawnSpark(x, y, mult, colorMode, isTap = false) {
  const count = isTap ? Math.max(3, Math.round(7 * mult)) : Math.max(1, Math.round(2 * mult));
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = (isTap ? 1.5 : 0.5) + Math.random() * 2.2;
    particles.push({
      kind: 'spark',
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 0.35,
      gravity: 0.03,
      size: (1.8 + Math.random() * 2.6) * Math.min(1.25, mult),
      alpha: 0.92,
      decay: 0.026 + Math.random() * 0.016,
      color: resolveColor(colorMode, i + particles.length)
    });
  }
}

function spawnRipple(x, y, mult, colorMode) {
  ripples.push({
    x,
    y,
    r: 4,
    maxR: 38 * mult,
    alpha: 0.7,
    color: resolveColor(colorMode, ripples.length)
  });
}

function spawnTrail(x, y, mult, colorMode) {
  trailPoints.push({
    x,
    y,
    life: 1,
    width: 3.4 * mult,
    color: resolveColor(colorMode, trailPoints.length)
  });
  if (trailPoints.length > 36) trailPoints.shift();
}

function handlePoint(x, y, isTap = false) {
  if (!canvas || !ctx) return;
  if (state.ui?.animations === false) return;
  const { mode, color, intensity } = getCfg();
  if (!mode || mode === 'off') return;

  const now = performance.now();
  const dist = Math.hypot(x - lastSpawnX, y - lastSpawnY);
  if (!isTap && dist < 8 && now - lastSpawnTime < 28) return;

  lastSpawnX = x;
  lastSpawnY = y;
  lastSpawnTime = now;
  hueTick = (hueTick + 7) % 360;

  const mult = getIntensityMult(intensity);

  if (mode === 'stars') spawnStar(x, y, mult, color, isTap);
  else if (mode === 'sparks') spawnSpark(x, y, mult, color, isTap);
  else if (mode === 'trail') spawnTrail(x, y, mult, color);
  else if (mode === 'ripples') {
    if (isTap || dist >= 26) spawnRipple(x, y, mult, color);
  }

  // Cap para garantir 60fps constantes no Android
  if (particles.length > 90) particles.splice(0, particles.length - 90);
  if (ripples.length > 16) ripples.splice(0, ripples.length - 16);

  startLoop();
}

function drawStar(c, x, y, r, points, rot) {
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.beginPath();
  const inner = r * (points === 4 ? 0.34 : 0.45);
  for (let i = 0; i < points * 2; i++) {
    const rad = i % 2 === 0 ? r : inner;
    const a = (i * Math.PI) / points;
    const px = Math.cos(a) * rad;
    const py = Math.sin(a) * rad;
    if (i === 0) c.moveTo(px, py);
    else c.lineTo(px, py);
  }
  c.closePath();
  c.fill();
  c.restore();
}

function tick() {
  rafId = 0;
  if (!ctx || !canvas) return;
  ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

  // 1. Traço contínuo
  if (trailPoints.length > 1) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 1; i < trailPoints.length; i++) {
      const p0 = trailPoints[i - 1];
      const p1 = trailPoints[i];
      const segDist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      if (segDist < 120) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, p1.life * 0.78);
        ctx.strokeStyle = p1.color;
        ctx.lineWidth = Math.max(0.8, p1.width * p1.life);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
        ctx.restore();
      }
    }
  }
  for (let i = trailPoints.length - 1; i >= 0; i--) {
    trailPoints[i].life -= 0.055;
    if (trailPoints[i].life <= 0) trailPoints.splice(i, 1);
  }

  // 2. Partículas (estrelas / faíscas)
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.vy += p.gravity;
    p.vx *= 0.985;
    p.alpha -= p.decay;
    if (p.rot !== undefined) p.rot += p.vrot;

    if (p.alpha <= 0.02) {
      particles.splice(i, 1);
      continue;
    }

    ctx.save();
    ctx.globalAlpha = Math.max(0, p.alpha);
    ctx.fillStyle = p.color;
    if (p.kind === 'star') {
      drawStar(ctx, p.x, p.y, p.size, p.points, p.rot);
    } else {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 3. Ondas (ripples)
  for (let i = ripples.length - 1; i >= 0; i--) {
    const r = ripples[i];
    r.r += (r.maxR - r.r) * 0.14 + 0.9;
    r.alpha -= 0.032;
    if (r.alpha <= 0.02 || r.r >= r.maxR) {
      ripples.splice(i, 1);
      continue;
    }
    ctx.save();
    ctx.globalAlpha = Math.max(0, r.alpha);
    ctx.strokeStyle = r.color;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  if (particles.length || trailPoints.length || ripples.length) {
    startLoop();
  }
}

export function burstTouchFxDemo() {
  const cx = window.innerWidth * 0.5;
  const cy = window.innerHeight * 0.45;
  const { mode, color, intensity } = getCfg();
  if (!mode || mode === 'off') return;
  const mult = getIntensityMult(intensity);
  if (mode === 'trail') {
    for (let i = 0; i < 12; i++) {
      const a = (i / 11) * Math.PI * 1.4;
      spawnTrail(cx + Math.cos(a) * 54, cy + Math.sin(a) * 28, mult, color);
    }
  } else {
    handlePoint(cx, cy, true);
  }
  startLoop();
}

export function applyTouchFxPreferences() {
  if (!canvas) return;
  const { mode } = getCfg();
  const active = mode !== 'off' && state.ui?.animations !== false;
  canvas.classList.toggle('hidden', !active);
  if (!active) {
    particles.length = 0;
    trailPoints.length = 0;
    ripples.length = 0;
    if (ctx) ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  }
}

export function initTouchFx() {
  if (initialized || typeof document === 'undefined') return;
  initialized = true;
  canvas = document.getElementById('touch-fx-canvas');
  if (!canvas) return;
  ctx = canvas.getContext('2d');
  resizeCanvas();
  applyTouchFxPreferences();

  window.addEventListener('resize', resizeCanvas, { passive: true });

  document.addEventListener('touchstart', (e) => {
    const t = e.touches?.[0];
    if (t) handlePoint(t.clientX, t.clientY, true);
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    const t = e.touches?.[0];
    if (t) handlePoint(t.clientX, t.clientY, false);
  }, { passive: true });

  let mouseDown = false;
  document.addEventListener('mousedown', (e) => {
    mouseDown = true;
    handlePoint(e.clientX, e.clientY, true);
  }, { passive: true });

  document.addEventListener('mousemove', (e) => {
    if (mouseDown) handlePoint(e.clientX, e.clientY, false);
  }, { passive: true });

  document.addEventListener('mouseup', () => { mouseDown = false; }, { passive: true });
}

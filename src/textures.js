import * as THREE from 'three';

// Small seeded random so generated textures look the same on every reload.
function rng(seed) {
  let s = (seed * 9301 + 49297) % 233280 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

// Draw wood grain inside a rectangle: long wavy lines running along x.
function drawGrain(g, r, x, y, w, h, darkRGB, lines) {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  for (let i = 0; i < lines; i++) {
    const y0 = y + r() * h;
    const amp = 1 + r() * h * 0.06;
    const freq = (0.5 + r() * 2) / w;
    const phase = r() * Math.PI * 2;
    g.strokeStyle = `rgba(${darkRGB},${0.05 + r() * 0.16})`;
    g.lineWidth = 0.6 + r() * 2.2;
    g.beginPath();
    for (let px = x; px <= x + w; px += 12) {
      const py = y0 + Math.sin((px - x) * freq * Math.PI * 2 + phase) * amp + (r() - 0.5) * 0.8;
      px === x ? g.moveTo(px, py) : g.lineTo(px, py);
    }
    g.stroke();
  }
  g.restore();
}

/** Light oak plank floor: long narrow boards, staggered, with soft grain and fine seams. */
export function makeFloorTexture() {
  const S = 2048; // covers 2.4 m × 2.4 m of floor
  const PLANK_H = 128; // ≈ 15 cm wide boards
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const r = rng(5);
  for (let y = 0; y < S; y += PLANK_H) {
    let x = -Math.floor(r() * 900);
    while (x < S) {
      const len = 700 + r() * 1100; // ≈ 0.8–2.1 m
      const l = 61 + r() * 8, sat = 38 + r() * 12, hue = 31 + r() * 6;
      g.fillStyle = `hsl(${hue}, ${sat}%, ${l}%)`;
      g.fillRect(x, y, len, PLANK_H);
      // gentle light/dark streaks along the board
      const band = g.createLinearGradient(0, y, 0, y + PLANK_H);
      band.addColorStop(0, `rgba(255,255,255,${r() * 0.12})`);
      band.addColorStop(0.5, `rgba(120,80,40,${r() * 0.08})`);
      band.addColorStop(1, `rgba(255,255,255,${r() * 0.1})`);
      g.fillStyle = band;
      g.fillRect(x, y, len, PLANK_H);
      drawGrain(g, r, x, y, len, PLANK_H, '120,80,45', 16);
      // end seam
      g.fillStyle = 'rgba(70,45,25,0.35)';
      g.fillRect(x, y, 2, PLANK_H);
      x += len;
    }
    // long seam between rows
    g.fillStyle = 'rgba(70,45,25,0.4)';
    g.fillRect(0, y, S, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const WOOD_TONES = {
  oak:      { base: [33, 45, 52], dark: '90,55,25' },
  maple:    { base: [34, 48, 64], dark: '125,85,45' },
  walnut:   { base: [25, 35, 26], dark: '30,18,10' },
  honey:    { base: [36, 58, 50], dark: '110,65,20' },
  mahogany: { base: [12, 45, 28], dark: '40,12,6' },
};

/** Wood-grain texture for frame mouldings (grain runs along x). */
export function makeWoodTexture(tone = 'oak', seed = 1) {
  const { base: [hue, sat, light], dark } = WOOD_TONES[tone] || WOOD_TONES.oak;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d');
  const r = rng(seed * 17 + 3);
  g.fillStyle = `hsl(${hue}, ${sat}%, ${light}%)`;
  g.fillRect(0, 0, c.width, c.height);
  // broad colour variation
  for (let i = 0; i < 8; i++) {
    const y = r() * c.height, h = 10 + r() * 50;
    g.fillStyle = `hsla(${hue}, ${sat}%, ${light + (r() - 0.5) * 14}%, 0.35)`;
    g.fillRect(0, y, c.width, h);
  }
  drawGrain(g, r, 0, 0, c.width, c.height, dark, 70);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Soft limewash / plaster wall: near-white with gentle cloudy variation and a
 * fine grain. Used as both the color map and the bump map, so it catches light.
 * Tiles seamlessly (blotches wrap around the edges).
 */
export function makePlasterTexture() {
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const r = rng(23);
  g.fillStyle = 'rgb(247,246,242)';
  g.fillRect(0, 0, S, S);

  // Cloudy trowel marks: drawn small (fast) and scaled up, which softens them for free.
  // Drawn 9 times offset so the texture tiles seamlessly.
  const SM = 256, k = SM / S;
  const small = document.createElement('canvas');
  small.width = small.height = SM;
  const sg = small.getContext('2d');
  const blob = (x, y, rad, color) => {
    const ry = rad * (0.4 + r() * 0.5), rot = r() * Math.PI;
    for (const ox of [-SM, 0, SM]) for (const oy of [-SM, 0, SM]) {
      sg.fillStyle = color;
      sg.beginPath();
      sg.ellipse(x + ox, y + oy, rad, ry, rot, 0, Math.PI * 2);
      sg.fill();
    }
  };
  sg.filter = 'blur(7px)';
  for (let i = 0; i < 70; i++) {
    const dark = r() < 0.55;
    blob(r() * SM, r() * SM, (40 + r() * 170) * k, dark ? `rgba(214,210,202,${0.03 + r() * 0.045})` : `rgba(255,255,255,${0.3 + r() * 0.3})`);
  }
  g.imageSmoothingEnabled = true;
  g.drawImage(small, 0, 0, S, S);
  // Fine sweeping strokes
  for (let i = 0; i < 260; i++) {
    const x = r() * S, y = r() * S, len = 30 + r() * 140, a = r() * Math.PI;
    g.strokeStyle = r() < 0.5 ? `rgba(205,201,193,${0.035 + r() * 0.05})` : `rgba(255,255,255,${0.2 + r() * 0.2})`;
    g.lineWidth = 2 + r() * 6;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a) * len * 0.5 + (r() - 0.5) * 30, y + Math.sin(a) * len * 0.5 + (r() - 0.5) * 30, x + Math.cos(a) * len, y + Math.sin(a) * len);
    g.stroke();
  }
  // Grain
  g.filter = 'none';
  for (let i = 0; i < 25000; i++) {
    const v = r() < 0.5 ? '0,0,0' : '255,255,255';
    g.fillStyle = `rgba(${v},${0.01 + r() * 0.018})`;
    g.fillRect(r() * S, r() * S, 1.2, 1.2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Soft-edged rectangle, used for patches of sunlight on the floor. */
export function makeLightPoolTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const g = c.getContext('2d');
  g.filter = 'blur(10px)';
  const grad = g.createLinearGradient(0, 0, 0, c.height);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(1, 'rgba(255,255,255,0.25)');
  g.fillStyle = grad;
  g.fillRect(20, 16, c.width - 40, c.height - 40);
  return new THREE.CanvasTexture(c);
}

const PALETTES = [
  ['#e63946', '#f1faee', '#a8dadc', '#457b9d', '#1d3557'],
  ['#264653', '#2a9d8f', '#e9c46a', '#f4a261', '#e76f51'],
  ['#0b132b', '#1c2541', '#3a506b', '#5bc0be', '#ffffff'],
  ['#ffbe0b', '#fb5607', '#ff006e', '#8338ec', '#3a86ff'],
  ['#2b2d42', '#8d99ae', '#edf2f4', '#ef233c', '#d90429'],
  ['#606c38', '#283618', '#fefae0', '#dda15e', '#bc6c25'],
];
const ASPECTS = [3 / 4, 1, 4 / 3, 2 / 3, 3 / 2];

/** Abstract generated painting, shown if an image file can't be loaded. */
export function makePlaceholderPainting(seed) {
  const r = rng(seed + 1);
  const aspect = ASPECTS[seed % ASPECTS.length];
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = Math.round(768 / aspect);
  const g = c.getContext('2d');
  const pal = PALETTES[seed % PALETTES.length];
  const pick = () => pal[Math.floor(r() * pal.length)];

  g.fillStyle = pick();
  g.fillRect(0, 0, c.width, c.height);
  const style = seed % 3;
  for (let i = 0; i < 14; i++) {
    g.globalAlpha = 0.55 + r() * 0.45;
    g.fillStyle = pick();
    const x = r() * c.width, y = r() * c.height, s = 60 + r() * 300;
    g.beginPath();
    if (style === 0) g.arc(x, y, s / 2, 0, Math.PI * 2);
    else if (style === 1) g.rect(x - s / 2, y - s / 4, s, s / 2);
    else { g.moveTo(x, y - s / 2); g.lineTo(x + s / 2, y + s / 2); g.lineTo(x - s / 2, y + s / 2); g.closePath(); }
    g.fill();
  }
  g.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { texture: tex, aspect };
}

/**
 * Spotlight body: wraps around the cylinder (v runs along its length, back → front).
 * Slightly darker toward the back, a band of fine cooling ribs, and a faint
 * powder-coat speckle, so the white cylinders show shading and form.
 */
export function makeFixtureTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256; // y = along the body
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, c.height, 0, 0); // canvas bottom = back of the light
  grad.addColorStop(0, '#c9c7c2');
  grad.addColorStop(0.35, '#e6e4e0');
  grad.addColorStop(1, '#f7f6f3');
  g.fillStyle = grad;
  g.fillRect(0, 0, c.width, c.height);
  // cooling ribs near the back
  for (let y = c.height * 0.7; y < c.height * 0.95; y += 7) {
    g.fillStyle = 'rgba(0,0,0,0.13)';
    g.fillRect(0, y, c.width, 2);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.fillRect(0, y + 2, c.width, 1);
  }
  // powder-coat speckle
  const r = rng(41);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(0,0,0,${0.03 + r() * 0.05})`;
    g.fillRect(r() * c.width, r() * c.height, 1, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Soft oval of warm light, brightest a little above centre — a fake spotlight on the wall. */
// The glow a ceiling spotlight throws on the wall: an oval that fades out very
// gradually (no visible rim). Drawn white; the material tints it warm.
export function makeSpotPoolTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 320;
  const g = c.getContext('2d');
  g.translate(c.width / 2, c.height / 2);
  g.scale(1, c.height / c.width); // oval
  const R = c.width / 2;
  const grad = g.createRadialGradient(0, 0, 0, 0, 0, R);
  // smooth bell-shaped falloff, (1 - r²)²: broad bright middle, long gentle fade, zero slope at the edge
  for (let i = 0; i <= 24; i++) {
    const r = i / 24;
    const a = 0.9 * Math.pow(1 - r * r, 2);
    grad.addColorStop(r, `rgba(255,255,255,${a.toFixed(4)})`);
  }
  g.fillStyle = grad;
  g.beginPath();
  g.arc(0, 0, R, 0, Math.PI * 2);
  g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Soft blurred rectangle, used as the shadow a canvas casts on the wall. */
export function makeSoftShadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  // solid centre covers most of the plane so it always reaches past the painting's edges
  g.filter = 'blur(9px)';
  g.fillStyle = 'rgba(0,0,0,0.9)';
  g.fillRect(16, 16, c.width - 32, c.height - 32);
  return new THREE.CanvasTexture(c);
}

// Brushed metal: base silver, fine horizontal streaks, then a soft diagonal sheen.
// Drawn once and shared by every plaque.
let metalCache = null;
function brushedMetal(w, h) {
  if (metalCache) return metalCache;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  const r = rng(99);
  g.fillStyle = '#e4e6e9';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 1400; i++) {
    const y = r() * h;
    const shade = r() < 0.5 ? 255 : 90;
    g.strokeStyle = `rgba(${shade},${shade},${shade},${0.04 + r() * 0.08})`;
    g.lineWidth = 0.6 + r() * 1.4;
    const x = r() * w * 0.6;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + w * (0.3 + r() * 0.7), y + (r() - 0.5) * 1.5);
    g.stroke();
  }
  const sheen = g.createLinearGradient(0, h, w, 0);
  sheen.addColorStop(0, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.55, 'rgba(255,255,255,0.35)');
  sheen.addColorStop(1, 'rgba(255,255,255,0.05)');
  g.fillStyle = sheen;
  g.fillRect(0, 0, w, h);
  return (metalCache = c);
}

const PLAQUE_FONT = `Jost, "Century Gothic", Futura, "Avenir Next", "Helvetica Neue", Arial, sans-serif`;

/**
 * Brushed-aluminium wall plaque:
 *   Title          (bold)
 *   Artist, Year
 *   Medium         (if given)
 */
export function makePlaqueTexture(art, anisotropy = 1) {
  const c = document.createElement('canvas');
  c.width = 960;
  c.height = 720; // same proportions as the plaque (0.36 × 0.27 m)
  const g = c.getContext('2d');
  const r = rng(art.title ? art.title.length * 31 : 3);

  g.drawImage(brushedMetal(c.width, c.height), 0, 0);

  // Text, top-left aligned like a museum label
  const pad = 64;
  const maxW = c.width - pad * 2;
  let size = 128;
  let lines;
  do {
    g.font = `bold ${size}px ${PLAQUE_FONT}`;
    lines = wrap(g, art.title || 'Untitled', maxW);
    size -= 4;
  } while (lines.length > 2 && size > 76);
  size += 4;

  g.fillStyle = '#141414';
  g.textBaseline = 'top';
  let y = pad;
  for (const line of lines) {
    g.fillText(line, pad, y);
    y += size * 1.12;
  }
  y += 22;

  const bodySize = 72;
  g.font = `${bodySize}px ${PLAQUE_FONT}`;
  const byline = [art.artist, art.year].filter(Boolean).join(', ');
  for (const text of [byline, art.medium].filter(Boolean)) {
    for (const line of wrap(g, text, maxW)) {
      g.fillText(line, pad, y);
      y += bodySize * 1.25;
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

function wrap(g, text, maxW) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (g.measureText(test).width > maxW && line) {
      lines.push(line);
      line = word;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

/** Burgundy upholstery buttoned in a diamond pattern (for the bench cushions). */
export function makeTuftedTexture() {
  const W = 1152, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#7b2c36';
  g.fillRect(0, 0, W, H);
  // fine fabric speckle
  const r = rng(11);
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(255,220,225,0.05)' : 'rgba(30,0,5,0.07)';
    g.fillRect(r() * W, r() * H, 1.5, 1.5);
  }
  // button grid: two staggered rows
  const cols = 10, dx = W / cols, rows = [H * 0.3, H * 0.7];
  const buttons = [];
  rows.forEach((y, ri) => {
    for (let i = 0; i <= cols; i++) buttons.push([(i + (ri ? 0.5 : 0)) * dx, y]);
  });
  // puffy highlights between the buttons
  for (let i = 0; i <= cols; i++) {
    for (const [x, y] of [[(i + 0.25) * dx, H * 0.5], [(i + 0.75) * dx, H * 0.12], [(i + 0.75) * dx, H * 0.88]]) {
      const grd = g.createRadialGradient(x, y, 0, x, y, dx * 0.45);
      grd.addColorStop(0, 'rgba(255,200,205,0.16)');
      grd.addColorStop(1, 'rgba(255,200,205,0)');
      g.fillStyle = grd;
      g.fillRect(x - dx, y - dx, dx * 2, dx * 2);
    }
  }
  // diagonal pleats running between neighbouring buttons
  g.lineCap = 'round';
  for (const [x, y] of buttons) {
    for (const [ox, oy] of [[dx / 2, rows[1] - rows[0]], [-dx / 2, rows[1] - rows[0]]]) {
      g.strokeStyle = 'rgba(40,5,10,0.28)';
      g.lineWidth = 3;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + ox, y + oy); g.stroke();
      g.strokeStyle = 'rgba(255,210,215,0.08)';
      g.lineWidth = 2;
      g.beginPath(); g.moveTo(x + 2, y + 1); g.lineTo(x + ox + 2, y + oy + 1); g.stroke();
    }
  }
  // the dimples and buttons themselves
  for (const [x, y] of buttons) {
    const dim = g.createRadialGradient(x, y, 0, x, y, 26);
    dim.addColorStop(0, 'rgba(30,0,6,0.55)');
    dim.addColorStop(1, 'rgba(30,0,6,0)');
    g.fillStyle = dim;
    g.beginPath(); g.arc(x, y, 26, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#5e1f28';
    g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,220,225,0.35)';
    g.beginPath(); g.arc(x - 1.5, y - 1.5, 2.2, 0, Math.PI * 2); g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

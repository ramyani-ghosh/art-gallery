import * as THREE from 'three';

// Small seeded random so generated textures look the same on every reload.
function rng(seed) {
  let s = (seed * 9301 + 49297) % 233280 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Pale polished-concrete floor with soft mottling. */
export function makeFloorTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d');
  const r = rng(11);
  g.fillStyle = '#c9c7c2';
  g.fillRect(0, 0, c.width, c.height);
  // big soft clouds
  g.filter = 'blur(40px)';
  for (let i = 0; i < 40; i++) {
    const l = 80 + r() * 10;
    g.fillStyle = `hsla(40, 5%, ${l}%, 0.35)`;
    g.beginPath();
    g.arc(r() * c.width, r() * c.height, 60 + r() * 160, 0, Math.PI * 2);
    g.fill();
  }
  // fine speckle
  g.filter = 'none';
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'}, ${0.03 + r() * 0.05})`;
    g.fillRect(r() * c.width, r() * c.height, 1.5, 1.5);
  }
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

  // Cloudy trowel marks, drawn 9 times offset so the texture tiles seamlessly
  const blob = (x, y, rad, color) => {
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      g.fillStyle = color;
      g.beginPath();
      g.ellipse(x + ox, y + oy, rad, rad * (0.4 + r() * 0.5), r() * Math.PI, 0, Math.PI * 2);
      g.fill();
    }
  };
  g.filter = 'blur(28px)';
  for (let i = 0; i < 70; i++) {
    const dark = r() < 0.55;
    blob(r() * S, r() * S, 40 + r() * 170, dark ? `rgba(214,210,202,${0.03 + r() * 0.045})` : `rgba(255,255,255,${0.3 + r() * 0.3})`);
  }
  // Fine sweeping strokes
  g.filter = 'blur(2px)';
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
  for (let i = 0; i < 60000; i++) {
    const v = r() < 0.5 ? '0,0,0' : '255,255,255';
    g.fillStyle = `rgba(${v},${0.025 + r() * 0.04})`;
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

/** Soft blurred rectangle, used as the shadow a canvas casts on the wall. */
export function makeSoftShadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.filter = 'blur(12px)';
  g.fillStyle = 'rgba(0,0,0,0.9)';
  g.fillRect(30, 30, c.width - 60, c.height - 60);
  return new THREE.CanvasTexture(c);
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

  // Brushed metal: base grey, fine horizontal streaks, then a soft diagonal sheen
  g.fillStyle = '#cfd1d4';
  g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < 1400; i++) {
    const y = r() * c.height;
    const shade = r() < 0.5 ? 255 : 90;
    g.strokeStyle = `rgba(${shade},${shade},${shade},${0.04 + r() * 0.08})`;
    g.lineWidth = 0.6 + r() * 1.4;
    const x = r() * c.width * 0.6;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + c.width * (0.3 + r() * 0.7), y + (r() - 0.5) * 1.5);
    g.stroke();
  }
  const sheen = g.createLinearGradient(0, c.height, c.width, 0);
  sheen.addColorStop(0, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.55, 'rgba(255,255,255,0.28)');
  sheen.addColorStop(1, 'rgba(255,255,255,0.05)');
  g.fillStyle = sheen;
  g.fillRect(0, 0, c.width, c.height);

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

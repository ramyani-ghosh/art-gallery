// A hardback book that lies on a podium and opens with turning, curling pages.
//
// Local coordinates (before the book's group is rotated into place):
//   the spine runs along z at x = 0, and the closed book lies to the right (+x),
//   so turning a page swings it over the spine to the left (-x). y is up.
//   The top of the pages points to -z.
import * as THREE from 'three';

export const PAGE_W = 0.315, PAGE_H = 0.42;             // one page (3:4)
// the boards stick out past the pages (the "squares"), so leather shows all round
export const COVER_W = PAGE_W + 0.022, COVER_H = PAGE_H + 0.03;
const BOARD = 0.005;   // cover board thickness
// The paper is always this thick in total (however many drawings there are), so
// the book looks like a substantial volume; it's shared out between the pages.
const BLOCK_T = 0.04;  // the whole stack of pages
const PAD = 0.004;     // the thinnest a side's stack ever gets (a few blank sheets)
const SEGS = 24;       // how finely a page bends
const TURN_TIME = 0.95, COVER_TIME = 1.15;
const PX_W = 768, PX_H = 1024; // page texture size

const FONT = 'Jost, "Century Gothic", Futura, "Avenir Next", "Helvetica Neue", Arial, sans-serif';
// Captions are handwritten: the fine "Annie Use Your Telescope" on bigger screens;
// phones get the sturdier Kalam, which stays readable when the book is small
const IS_PHONE = Math.min(window.screen.width, window.screen.height) < 600;
const HAND_FONT = IS_PHONE ? 'Kalam' : '"Annie Use Your Telescope"';
const HAND_SIZE = IS_PHONE ? 40 : 46;
const HAND = `${HAND_FONT}, "Patrick Hand", "Segoe Print", "Bradley Hand", cursive`;
const PAPER = '#f7f2e6';
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// Pages are drawn on a 768×1024 layout, rendered sharper on big / high-density
// screens (phones keep the lighter textures to save memory).
const PAGE_K = Math.min(window.screen.width, window.screen.height) * Math.min(window.devicePixelRatio || 1, 2) > 1000 ? 1.5 : 1;
function pageCanvas() {
  const c = canvas(Math.round(PX_W * PAGE_K), Math.round(PX_H * PAGE_K));
  const g = c.getContext('2d');
  g.scale(PAGE_K, PAGE_K);
  g.imageSmoothingQuality = 'high';
  return { c, g };
}

function canvas(w = PX_W, h = PX_H) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

// Cream drawing paper: soft cloudy mottling, fine tooth and the odd fibre
function paper(g, w, h, seed = 1) {
  g.fillStyle = PAPER;
  g.fillRect(0, 0, w, h);
  let s = seed * 7919;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 26; i++) {
    const x = r() * w, y = r() * h, rad = (0.08 + r() * 0.22) * Math.max(w, h);
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    grd.addColorStop(0, r() < 0.5 ? 'rgba(170,145,100,0.06)' : 'rgba(255,255,250,0.18)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  for (let i = 0; i < (w * h) / 90; i++) {
    g.fillStyle = r() < 0.55 ? `rgba(120,100,70,${0.04 + r() * 0.05})` : 'rgba(255,255,255,0.3)';
    g.fillRect(r() * w, r() * h, 1 + r(), 1 + r());
  }
  g.lineCap = 'round';
  for (let i = 0; i < (w * h) / 9000; i++) {
    const x = r() * w, y = r() * h, a = r() * Math.PI * 2, l = 3 + r() * 9;
    g.strokeStyle = `rgba(140,120,90,${0.06 + r() * 0.08})`;
    g.lineWidth = 0.6;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + r() * 4 - 2, y + r() * 4 - 2, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
}

// Grey paper tooth for the pages' bump map (tiled), so light rakes across the grain
function paperBumpTile() {
  const c = canvas(256, 256);
  const g = c.getContext('2d');
  g.fillStyle = '#808080';
  g.fillRect(0, 0, 256, 256);
  let s = 31;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 9000; i++) {
    const v = Math.floor(90 + r() * 80);
    g.fillStyle = `rgba(${v},${v},${v},0.5)`;
    g.fillRect(r() * 256, r() * 256, 1 + r() * 1.5, 1 + r() * 1.5);
  }
  return c;
}

// Shade the strip next to the spine, like the curve into a real book's gutter
function gutter(g, w, h, spineOnLeft) {
  const gw = w * 0.14;
  const grd = spineOnLeft ? g.createLinearGradient(0, 0, gw, 0) : g.createLinearGradient(w, 0, w - gw, 0);
  grd.addColorStop(0, 'rgba(55,40,20,0.42)');
  grd.addColorStop(0.08, 'rgba(55,40,20,0.24)');
  grd.addColorStop(0.35, 'rgba(55,40,20,0.08)');
  grd.addColorStop(1, 'rgba(55,40,20,0)');
  g.fillStyle = grd;
  spineOnLeft ? g.fillRect(0, 0, gw, h) : g.fillRect(w - gw, 0, gw, h);
}

function toTexture(c, aniso) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
}

// The back of a page is seen mirrored (it has been flipped over the spine),
// so its picture is drawn mirrored to read the right way round.
function mirrored(c) {
  const m = canvas(c.width, c.height);
  const g = m.getContext('2d');
  g.translate(c.width, 0);
  g.scale(-1, 1);
  g.drawImage(c, 0, 0);
  return m;
}

// The inside of the front cover (the underside of a box face) shows its
// texture turned half way round, so the title page is drawn pre-rotated.
function rotated(c) {
  const m = canvas(c.width, c.height);
  const g = m.getContext('2d');
  g.translate(c.width, c.height);
  g.rotate(Math.PI);
  g.drawImage(c, 0, 0);
  return m;
}

/**
 * Inside of a board: the leather turned over its edges, with the endpaper (or
 * title page) pasted down where the pages lie. Drawn as seen from above when the
 * board lies flat, spine on the left (back board) or right (front board).
 */
function drawInnerBoard(content, spineOnRight) {
  const W = Math.round(PX_W * PAGE_K * COVER_W / PAGE_W), H = Math.round(PX_H * PAGE_K * COVER_H / PAGE_H);
  const c = canvas(W, H);
  const g = c.getContext('2d');
  leather(g, W, H, 7);
  const pw = PX_W * PAGE_K, ph = PX_H * PAGE_K;
  const x = spineOnRight ? W - pw : 0, y = (H - ph) / 2;
  g.shadowColor = 'rgba(0,0,0,0.45)';
  g.shadowBlur = 6;
  g.drawImage(content, x, y, pw, ph);
  g.shadowColor = 'transparent';
  return c;
}

/** One page: paper, the drawing centred with a margin, and a page number. */
function drawPage(img, number, spineOnLeft, note, caption) {
  const { c, g } = pageCanvas();
  paper(g, PX_W, PX_H, number + 3);
  const m = PX_W * 0.09;
  if (img) {
    const bw = PX_W - 2 * m, bh = PX_H - 2 * m - 90; // room for the caption underneath
    const s = Math.min(bw / img.width, bh / img.height);
    const w = img.width * s, h = img.height * s;
    // 'multiply' lets white paper in a scanned drawing take on the page's colour
    g.globalCompositeOperation = 'multiply';
    g.drawImage(img, (PX_W - w) / 2, m + (bh - h) / 2, w, h);
    g.globalCompositeOperation = 'source-over';
    if (caption) {
      // the sketch's name, centred just below it
      g.fillStyle = '#1a1814';
      g.font = `400 ${HAND_SIZE}px ${HAND}`; // handwritten, like a note pencilled under the drawing
      g.textAlign = 'center';
      g.fillText(caption, PX_W / 2, m + (bh + h) / 2 + 52, PX_W - 2 * m);
    }
  } else if (note) {
    g.fillStyle = '#9b9384';
    g.font = `300 34px ${FONT}`;
    g.textAlign = 'center';
    g.fillText(note, PX_W / 2, PX_H / 2);
  }
  if (number) {
    g.fillStyle = '#aaa395';
    g.font = `400 22px ${FONT}`;
    g.textAlign = 'center';
    g.fillText(String(number), PX_W / 2, PX_H - m * 0.55);
  }
  gutter(g, PX_W, PX_H, spineOnLeft);
  return c;
}

// Brown leather: mottled tone, a fine pebbled grain and tiny creases.
// `bump` draws the same pattern in grey for the bump map (so the grain catches light).
const LEATHER = '#4b2a1b';
function leather(g, w, h, seed = 5, bump = false) {
  let st = seed * 4271;
  const r = () => ((st = (st * 16807) % 2147483647) / 2147483647);
  g.fillStyle = bump ? '#808080' : LEATHER;
  g.fillRect(0, 0, w, h);
  // soft mottling (darker and lighter patches, like hide)
  for (let i = 0; i < 40; i++) {
    const x = r() * w, y = r() * h, rad = (0.1 + r() * 0.25) * Math.max(w, h);
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    const dark = r() < 0.5;
    grd.addColorStop(0, bump ? 'rgba(128,128,128,0)' : dark ? 'rgba(20,8,4,0.18)' : 'rgba(140,85,55,0.12)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // pebble grain: lots of tiny raised bumps with darker gaps between them
  const n = Math.round((w * h) / 22);
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, rr = 0.8 + r() * 1.8;
    g.fillStyle = bump ? `rgba(255,255,255,${0.25 + r() * 0.25})` : `rgba(150,95,65,${0.06 + r() * 0.08})`;
    g.beginPath(); g.ellipse(x, y, rr, rr * (0.6 + r() * 0.5), r() * Math.PI, 0, Math.PI * 2); g.fill();
    g.fillStyle = bump ? 'rgba(0,0,0,0.3)' : 'rgba(15,5,2,0.12)';
    g.fillRect(x + rr, y + rr * 0.6, 1, 1);
  }
  // little creases
  g.lineCap = 'round';
  for (let i = 0; i < (w * h) / 2500; i++) {
    const x = r() * w, y = r() * h, a = r() * Math.PI, l = 4 + r() * 14;
    g.strokeStyle = bump ? 'rgba(0,0,0,0.35)' : 'rgba(15,5,2,0.22)';
    g.lineWidth = 0.8;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + r() * 3, y + Math.sin(a) * l * 0.5 + r() * 3, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
}

function leatherTile(size = 256, bump = false) {
  const c = canvas(size, size);
  leather(c.getContext('2d'), size, size, 9, bump);
  return c;
}

function drawCover(title, author, bump = false) {
  const c = canvas(PX_W, Math.round((PX_W * COVER_H) / COVER_W));
  const g = c.getContext('2d');
  const w = c.width, h = c.height;
  leather(g, w, h, 3, bump);
  // a slight sheen across the board
  if (!bump) {
    const sheen = g.createLinearGradient(0, 0, w, h);
    sheen.addColorStop(0, 'rgba(255,220,190,0.07)');
    sheen.addColorStop(0.5, 'rgba(255,220,190,0)');
    sheen.addColorStop(1, 'rgba(0,0,0,0.12)');
    g.fillStyle = sheen;
    g.fillRect(0, 0, w, h);
  }
  // hinge groove near the spine
  g.fillStyle = bump ? 'rgba(0,0,0,0.6)' : 'rgba(10,4,2,0.4)';
  g.fillRect(w * 0.055, 0, 4, h);
  // gold-stamped frame and lettering (pressed in, so dark in the bump map)
  const ink = bump ? 'rgba(40,40,40,1)' : '#c9a25e';
  g.strokeStyle = ink;
  g.lineWidth = 2.5;
  g.strokeRect(w * 0.14, h * 0.1, w * 0.76, h * 0.8);
  g.lineWidth = 1;
  g.strokeRect(w * 0.155, h * 0.112, w * 0.73, h * 0.776);
  g.textAlign = 'center';
  g.fillStyle = ink;
  const words = title.split(' ');
  const main = words.slice(0, -1).join(' ') || title;
  const last = words.length > 1 ? words[words.length - 1] : '';
  g.font = `400 ${Math.round(w * 0.1)}px ${FONT}`;
  g.fillText(main.toUpperCase().split('').join(' '), w * 0.52, h * 0.43);
  if (last) {
    g.font = `300 ${Math.round(w * 0.075)}px ${FONT}`;
    g.fillText(last, w * 0.52, h * 0.52);
  }
  g.font = `400 ${Math.round(w * 0.032)}px ${FONT}`;
  g.fillText(author.toUpperCase().split('').join(' '), w * 0.52, h * 0.82);
  return c;
}

/** The last page: blank paper with "The End" in the middle. */
function drawEndPage(spineOnLeft) {
  const { c, g } = pageCanvas();
  paper(g, PX_W, PX_H, 77);
  g.textAlign = 'center';
  g.fillStyle = '#2a2722';
  g.font = `italic 300 46px ${FONT}`;
  g.fillText('The End', PX_W / 2, PX_H * 0.48);
  g.fillStyle = '#c4bdae';
  g.fillRect(PX_W / 2 - 20, PX_H * 0.48 + 30, 40, 1.5);
  gutter(g, PX_W, PX_H, spineOnLeft);
  return c;
}

/** Inside of the front cover: a simple title page. */
function drawTitlePage(title, subtitle, author) {
  const { c, g } = pageCanvas();
  paper(g, PX_W, PX_H, 99);
  g.textAlign = 'center';
  g.fillStyle = '#26241f';
  g.font = `300 64px ${FONT}`;
  g.fillText(title, PX_W / 2, PX_H * 0.44);
  g.fillStyle = '#7d776a';
  if (subtitle) {
    g.font = `italic 300 30px ${FONT}`;
    g.fillText(subtitle, PX_W / 2, PX_H * 0.44 + 56);
  }
  g.fillStyle = '#c4bdae';
  g.fillRect(PX_W / 2 - 24, PX_H * 0.58, 48, 1.5);
  g.fillStyle = '#5c574d';
  g.font = `400 24px ${FONT}`;
  g.fillText(author.toUpperCase().split('').join(' '), PX_W / 2, PX_H * 0.64);
  gutter(g, PX_W, PX_H, false);
  return c;
}

export class Book {
  /**
   * @param info  { title, subtitle, pages: [url, …] }
   * @param opts  { author, aniso, fontsReady }
   */
  constructor(info, { author = '', aniso = 1, fontsReady = Promise.resolve() } = {}) {
    this.info = info;
    this.author = author;
    this.aniso = aniso;
    this.urls = info.pages || [];
    // captions: each file's name without its extension, e.g. "Day 1 - Ring"
    this.captions = (info.captions || []).map((c) => c.replace(/\.[a-z0-9]+$/i, ''));
    this.count = this.urls.length; // number of drawings
    // leaves (sheets): two drawings each; at least two so an empty book still opens
    // (plus one last page that says "The End")
    this.L = Math.max(2, Math.ceil((this.count + 1) / 2));
    this.group = new THREE.Group();
    this.root = new THREE.Group(); // slides so the closed book (or the open spread) is centred
    this.group.add(this.root);
    this.meshes = [];
    this.turned = 0; // how many leaves (incl. the front cover) lie on the left

    // leather for the boards' edges and the spine (the front gets its own stamped texture)
    const leatherMap = toTexture(leatherTile(), aniso);
    leatherMap.wrapS = leatherMap.wrapT = THREE.RepeatWrapping;
    const leatherBump = new THREE.CanvasTexture(leatherTile(256, true));
    leatherBump.wrapS = leatherBump.wrapT = THREE.RepeatWrapping;
    // materials that glow a little more at night (so the book stays readable): [material, day, night]
    this.glow = [];
    const glows = (mat, day, night) => { this.glow.push([mat, day, night]); return mat; };
    const cloth = glows(new THREE.MeshStandardMaterial({
      map: leatherMap, bumpMap: leatherBump, bumpScale: 0.6, roughness: 0.55,
      emissive: 0xffffff, emissiveMap: leatherMap, emissiveIntensity: 0,
    }), 0, 0.3);
    // page edges: fine lines of stacked paper
    const edgeTex = (() => {
      const c = canvas(8, 128);
      const g = c.getContext('2d');
      g.fillStyle = '#f1eadb';
      g.fillRect(0, 0, 8, 128);
      for (let y = 0; y < 128; y += 3) {
        g.fillStyle = `rgba(150,130,100,${0.12 + ((y * 7) % 5) * 0.03})`;
        g.fillRect(0, y, 8, 1);
      }
      return toTexture(c, aniso);
    })();
    const edgeMat = new THREE.MeshStandardMaterial({ map: edgeTex, roughness: 0.95, emissive: 0xffffff, emissiveMap: edgeTex, emissiveIntensity: 0.25 });
    this.paperTex = (() => {
      const c = canvas(64, 85);
      paper(c.getContext('2d'), 64, 85);
      return toTexture(c, aniso);
    })();
    // paper: lit (so the curve into the spine shades naturally) with a fine tooth
    const paperBump = new THREE.CanvasTexture(paperBumpTile());
    paperBump.wrapS = paperBump.wrapT = THREE.RepeatWrapping;
    paperBump.repeat.set(3, 4);
    const pageMat = (map) => glows(new THREE.MeshStandardMaterial({
      map, roughness: 0.92, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.4,
      bumpMap: paperBump, bumpScale: 0.35,
    }), 0.4, 0.9);
    // inside of the boards (leather turn-ins + pasted-down paper)
    const boardMat = (map) => glows(new THREE.MeshStandardMaterial({
      map, roughness: 0.75, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.3,
    }), 0.3, 0.8);

    // back cover (stays put under the right-hand pages)
    const endpaper = (() => { const { c, g } = pageCanvas(); paper(g, PX_W, PX_H, 41); gutter(g, PX_W, PX_H, true); return c; })();
    const backInner = boardMat(toTexture(drawInnerBoard(endpaper, false), aniso));
    const back = new THREE.Mesh(new THREE.BoxGeometry(COVER_W, BOARD, COVER_H), [cloth, cloth, backInner, cloth, cloth, cloth]);
    back.position.set(COVER_W / 2, BOARD / 2, 0);
    this.root.add(back);

    // the page blocks under each side (their thickness follows how many pages lie there)
    const blockGeo = new THREE.BoxGeometry(PAGE_W - 0.003, 1, PAGE_H - 0.003);
    blockGeo.translate(0, 0.5, 0);
    // sides show the stacked page edges; the top is a plain sheet of paper
    const blockMats = [edgeMat, edgeMat, pageMat(this.paperTex), edgeMat, edgeMat, edgeMat];
    this.rightBlock = new THREE.Mesh(blockGeo, blockMats);
    this.leftBlock = new THREE.Mesh(blockGeo, blockMats);
    this.rightBlock.position.set(PAGE_W / 2 + 0.001, BOARD, 0);
    this.leftBlock.position.set(-PAGE_W / 2 - 0.001, BOARD, 0);
    this.root.add(this.rightBlock, this.leftBlock);
    // spine (only seen while the book is closed)
    const closedH = BOARD + PAD + BLOCK_T + BOARD + 0.0005;
    this.spine = new THREE.Mesh(new THREE.BoxGeometry(BOARD * 1.4, closedH, COVER_H), cloth);
    this.spine.position.set(-BOARD * 0.5, closedH / 2, 0);
    this.root.add(this.spine);

    // front cover: a rigid board on a hinge at the spine
    this.coverTex = toTexture(drawCover(info.title || '', author), aniso);
    this.titleTex = toTexture(rotated(drawInnerBoard(drawTitlePage(info.title || '', info.subtitle || '', author), true)), aniso);
    this.coverBump = new THREE.CanvasTexture(drawCover(info.title || '', author, true));
    const coverFace = glows(new THREE.MeshStandardMaterial({
      map: this.coverTex, bumpMap: this.coverBump, bumpScale: 0.8, roughness: 0.5,
      emissive: 0xffffff, emissiveMap: this.coverTex, emissiveIntensity: 0,
    }), 0, 0.45);
    const coverMats = [cloth, cloth, coverFace, boardMat(this.titleTex), cloth, cloth];
    const cover = new THREE.Mesh(new THREE.BoxGeometry(COVER_W, BOARD, COVER_H), coverMats);
    cover.position.x = COVER_W / 2;
    const hinge = new THREE.Group();
    hinge.add(cover);
    this.root.add(hinge);
    this.cover = { hinge, angle: 0, anim: null };
    fontsReady.then(() => {
      // redraw once the web font has arrived
      this.coverTex.image = drawCover(info.title || '', author);
      this.coverTex.needsUpdate = true;
      this.coverBump.image = drawCover(info.title || '', author, true);
      this.coverBump.needsUpdate = true;
      this.titleTex.image = rotated(drawInnerBoard(drawTitlePage(info.title || '', info.subtitle || '', author), true));
      this.titleTex.needsUpdate = true;
    });

    // the pages: each leaf is a bendable sheet with a front and a back face
    this.leaves = [];
    for (let k = 1; k <= this.L; k++) {
      const geo = this.makeLeafGeometry();
      const front = new THREE.Mesh(geo, pageMat(this.paperTex));
      const backFace = new THREE.Mesh(geo, pageMat(this.paperTex));
      front.material.side = THREE.FrontSide;
      backFace.material.side = THREE.BackSide;
      this.root.add(front, backFace);
      const leaf = { k, geo, front, back: backFace, angle: 0, anim: null };
      this.leaves.push(leaf);
      this.bendLeaf(leaf, 0, 1);
    }
    this.placeCover(0);
    this.updateBlocks();
    this.root.position.x = -COVER_W / 2;

    this.group.traverse((m) => { if (m.isMesh) this.meshes.push(m); });
  }

  /** Last value `turned` can take: the spread that shows the final drawing. */
  get maxTurned() { return this.count ? this.locate(this.count).turned : 2; } // the spread with "The End"
  /** Where drawing i (0-based) appears: which spread, and which side. */
  locate(i) { return { turned: 1 + Math.ceil(i / 2), side: i % 2 ? 'left' : 'right' }; }

  /** Load the drawings (once). Pages show blank paper until each arrives. */
  loadPages() {
    if (this.loaded) return;
    this.loaded = true;
    const set = (leaf, face, c) => {
      const mat = leaf[face].material;
      const tex = toTexture(c, this.aniso);
      // read up close and a little shrunk: skip mipmaps, which would blur the ink lines
      tex.generateMipmaps = false;
      tex.minFilter = THREE.LinearFilter;
      mat.map = mat.emissiveMap = tex;
      mat.needsUpdate = true;
    };
    if (!this.count) {
      set(this.leaves[0], 'front', drawPage(null, 0, true, 'Drawings coming soon'));
      return;
    }
    this.urls.forEach((url, i) => {
      const leaf = this.leaves[Math.floor(i / 2)];
      const isFront = i % 2 === 0; // fronts are right-hand pages (spine on their left)
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        const draw = () => {
          const c = drawPage(img, i + 1, isFront, null, this.captions[i]);
          set(leaf, isFront ? 'front' : 'back', isFront ? c : mirrored(c));
        };
        // make sure the handwriting font has arrived before writing the caption
        document.fonts.load(`400 ${HAND_SIZE}px ${HAND_FONT}`).then(draw, draw);
      };
      img.src = url;
    });
    // the closing page, straight after the last drawing
    const i = this.count, isFront = i % 2 === 0;
    const end = drawEndPage(isFront);
    set(this.leaves[Math.floor(i / 2)], isFront ? 'front' : 'back', isFront ? end : mirrored(end));
  }

  makeLeafGeometry() {
    const n = (SEGS + 1) * 2;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const uv = new Float32Array(n * 2);
    const idx = [];
    for (let i = 0; i <= SEGS; i++) {
      const a = i * 2; // a: top edge (-z), a+1: bottom edge (+z)
      uv.set([i / SEGS, 1, i / SEGS, 0], a * 2);
      if (i < SEGS) {
        const b = a + 2;
        // wound so the front faces up (+y) while the page lies flat on the right
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    return geo;
  }

  // How high a leaf rests on each side (so stacked pages never overlap)
  get leafT() { return BLOCK_T / this.L; }
  restRight(k) { return BOARD + PAD + (this.L - k + 1) * this.leafT; }
  restLeft(k) { return BOARD + PAD + k * this.leafT; }
  get closedTop() { return BOARD + PAD + BLOCK_T; }

  /** Shape leaf k for a turn angle (0 = lying right, π = lying left), curling against the motion. */
  bendLeaf(leaf, angle, dir) {
    const f = angle / Math.PI;
    const hy = THREE.MathUtils.lerp(this.restRight(leaf.k), this.restLeft(leaf.k), f);
    // the free edge trails behind the turn; strongest mid-turn
    const curl = 0.85 * Math.sin(angle) * dir;
    const lift = Math.sin(angle) * 0.004; // a little lift off the stack while moving
    const pos = leaf.geo.attributes.position;
    const du = PAGE_W / SEGS;
    let x = 0, y = hy + lift;
    for (let i = 0; i <= SEGS; i++) {
      pos.setXYZ(i * 2, x, y, -PAGE_H / 2);
      pos.setXYZ(i * 2 + 1, x, y, PAGE_H / 2);
      const u = (i + 0.5) / SEGS;
      // an open book's pages rise out of the fold at the spine, then flatten out
      // (only once the cover is open — a shut book's pages lie flat)
      const bow = 0.34 * this.openness * Math.cos(angle) * Math.exp(-(u * PAGE_W) / 0.03);
      const phi = angle - curl * Math.pow(u, 1.6) + bow;
      x += Math.cos(phi) * du;
      y += Math.sin(phi) * du;
    }
    pos.needsUpdate = true;
    leaf.geo.computeVertexNormals();
    leaf.geo.computeBoundingSphere();
  }

  /** 0 with the cover shut, 1 once it lies open. */
  get openness() { return THREE.MathUtils.smoothstep(this.cover.angle, Math.PI * 0.4, Math.PI * 0.95); }

  placeCover(angle) {
    const f = angle / Math.PI;
    const closedY = this.closedTop + BOARD / 2 + 0.0005;
    this.cover.hinge.position.y = THREE.MathUtils.lerp(closedY, BOARD / 2, f);
    this.cover.hinge.rotation.z = angle;
  }

  updateBlocks() {
    // pages lying on each side right now (the cover isn't a page)
    // (only pages lying flat count, so a stack never rises over the page on top of it)
    const onLeft = this.leaves.filter((l) => l.angle > Math.PI - 0.01).length;
    const onRight = this.leaves.filter((l) => l.angle < 0.01).length;
    this.rightBlock.scale.y = PAD + onRight * this.leafT - 0.0006;
    this.leftBlock.scale.y = PAD + onLeft * this.leafT - 0.0006;
    // (with nothing turned yet, the inside of the cover — the title page — is what shows)
    this.leftBlock.visible = onLeft > 0;
    // the cloth spine closes the gap at the left edge while the book is shut
    this.spine.visible = this.cover.angle < 0.35;
  }

  /** Turn so that `n` leaves (front cover first) lie on the left. 0 closes the book. */
  setTurned(n) {
    n = THREE.MathUtils.clamp(n, 0, this.maxTurned);
    const prev = this.turned;
    if (n === prev) return;
    this.turned = n;
    const now = performance.now();
    const all = [this.cover, ...this.leaves];
    // leaves that change side; several at once go one after another
    const changing = [];
    all.forEach((leaf, j) => {
      const target = j < n ? Math.PI : 0;
      if (Math.abs((leaf.anim ? leaf.anim.to : leaf.angle) - target) > 1e-3) changing.push([leaf, target, j]);
    });
    if (n < prev) changing.reverse(); // closing: the top of the left pile goes first
    const gap = changing.length > 3 ? 0.9 / changing.length : 0.18;
    changing.forEach(([leaf, target, j], order) => {
      leaf.anim = {
        from: leaf.angle, to: target,
        start: now + order * gap * 1000,
        dur: (j === 0 ? COVER_TIME : TURN_TIME) * (changing.length > 3 ? 0.75 : 1),
      };
    });
  }

  /** Is anything still moving? */
  get busy() { return [this.cover, ...this.leaves].some((l) => l.anim); }

  /** 0 = daytime, 1 = night: at night the pages and cover glow softly, like under a reading lamp. */
  setNight(f) {
    for (const [mat, day, night] of this.glow) mat.emissiveIntensity = day + (night - day) * f;
  }

  update() {
    const now = performance.now();
    let moved = false;
    const coverMoving = !!this.cover.anim;
    for (const leaf of [this.cover, ...this.leaves]) {
      const a = leaf.anim;
      if (!a) continue;
      const t = THREE.MathUtils.clamp((now - a.start) / 1000 / a.dur, 0, 1);
      leaf.angle = a.from + (a.to - a.from) * easeInOut(t);
      if (leaf === this.cover) this.placeCover(leaf.angle);
      else this.bendLeaf(leaf, leaf.angle, Math.sign(a.to - a.from) || 1);
      if (t >= 1) leaf.anim = null;
      moved = true;
    }
    if (moved) this.updateBlocks();
    // as the cover opens or shuts, the resting pages curve up out of the fold (or flatten)
    if (coverMoving) for (const leaf of this.leaves) if (!leaf.anim) this.bendLeaf(leaf, leaf.angle, 1);
    // centre the closed book, or the open spread, on the podium
    const open = Math.min(this.cover.angle / (Math.PI * 0.5), 1);
    this.root.position.x = -COVER_W / 2 * (1 - easeInOut(open));
  }

  /**
   * A point on the book's top in world space, for framing the camera:
   * 'closed' (the cover), 'spread' (both pages), 'left' / 'right' (one page).
   */
  focus(kind) {
    const x = { closed: 0, spread: 0, left: -PAGE_W / 2, right: PAGE_W / 2 }[kind];
    return this.group.localToWorld(new THREE.Vector3(x, this.closedTop, 0));
  }
  /** World direction of the top of the pages (screen-up in the top view). */
  upDirection() {
    return new THREE.Vector3(0, 0, -1).transformDirection(this.group.matrixWorld);
  }
}

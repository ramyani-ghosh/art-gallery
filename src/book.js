// A hardback book that lies on a podium and opens with turning, curling pages.
//
// Local coordinates (before the book's group is rotated into place):
//   the spine runs along z at x = 0, and the closed book lies to the right (+x),
//   so turning a page swings it over the spine to the left (-x). y is up.
//   The top of the pages points to -z.
import * as THREE from 'three';

export const PAGE_W = 0.315, PAGE_H = 0.42;             // one page (3:4)
export const COVER_W = PAGE_W + 0.012, COVER_H = PAGE_H + 0.02;
const BOARD = 0.005;   // cover board thickness
// The paper is always this thick in total (however many drawings there are), so
// the book looks like a substantial volume; it's shared out between the pages.
const BLOCK_T = 0.04;  // the whole stack of pages
const PAD = 0.004;     // the thinnest a side's stack ever gets (a few blank sheets)
const SEGS = 24;       // how finely a page bends
const TURN_TIME = 0.95, COVER_TIME = 1.15;
const PX_W = 768, PX_H = 1024; // page texture size

const FONT = 'Jost, "Century Gothic", Futura, "Avenir Next", "Helvetica Neue", Arial, sans-serif';
const PAPER = '#f7f2e6';
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function canvas(w = PX_W, h = PX_H) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function paper(g, w, h, seed = 1) {
  g.fillStyle = PAPER;
  g.fillRect(0, 0, w, h);
  // faint grain and a soft shadow toward the spine side is added per page
  let s = seed * 7919;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 2500; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(120,100,70,0.05)' : 'rgba(255,255,255,0.25)';
    g.fillRect(r() * w, r() * h, 1.2, 1.2);
  }
}

// Shade the strip next to the spine, like the curve into a real book's gutter
function gutter(g, w, h, spineOnLeft) {
  const gw = w * 0.09;
  const grd = spineOnLeft ? g.createLinearGradient(0, 0, gw, 0) : g.createLinearGradient(w, 0, w - gw, 0);
  grd.addColorStop(0, 'rgba(60,45,25,0.22)');
  grd.addColorStop(1, 'rgba(60,45,25,0)');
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

/** One page: paper, the drawing centred with a margin, and a page number. */
function drawPage(img, number, spineOnLeft, note) {
  const c = canvas();
  const g = c.getContext('2d');
  paper(g, PX_W, PX_H, number + 3);
  const m = PX_W * 0.09;
  if (img) {
    const bw = PX_W - 2 * m, bh = PX_H - 2 * m - 50;
    const s = Math.min(bw / img.width, bh / img.height);
    const w = img.width * s, h = img.height * s;
    // 'multiply' lets white paper in a scanned drawing take on the page's colour
    g.globalCompositeOperation = 'multiply';
    g.drawImage(img, (PX_W - w) / 2, m + (bh - h) / 2, w, h);
    g.globalCompositeOperation = 'source-over';
  } else if (note) {
    g.fillStyle = '#9b9384';
    g.font = `300 34px ${FONT}`;
    g.textAlign = 'center';
    g.fillText(note, PX_W / 2, PX_H / 2);
  }
  if (number) {
    g.fillStyle = '#8f887b';
    g.font = `400 22px ${FONT}`;
    g.textAlign = 'center';
    g.fillText(String(number), PX_W / 2, PX_H - m * 0.55);
  }
  gutter(g, PX_W, PX_H, spineOnLeft);
  return c;
}

function drawCover(title, author) {
  const c = canvas(PX_W, Math.round((PX_W * COVER_H) / COVER_W));
  const g = c.getContext('2d');
  const w = c.width, h = c.height;
  // deep ink-blue bookcloth with a fine woven texture
  g.fillStyle = '#1d2230';
  g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 3) {
    g.fillStyle = y % 6 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.12)';
    g.fillRect(0, y, w, 1);
  }
  for (let x = 0; x < w; x += 3) {
    g.fillStyle = x % 6 ? 'rgba(255,255,255,0.02)' : 'rgba(0,0,0,0.1)';
    g.fillRect(x, 0, 1, h);
  }
  // spine hinge line
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.fillRect(w * 0.055, 0, 3, h);
  // a thin silver frame and the title, blind-stamped look
  g.strokeStyle = 'rgba(214,217,222,0.55)';
  g.lineWidth = 2;
  g.strokeRect(w * 0.14, h * 0.1, w * 0.76, h * 0.8);
  g.textAlign = 'center';
  g.fillStyle = '#e4e6ea';
  const words = title.split(' ');
  const main = words.slice(0, -1).join(' ') || title;
  const last = words.length > 1 ? words[words.length - 1] : '';
  g.font = `300 ${Math.round(w * 0.105)}px ${FONT}`;
  g.fillText(main.toUpperCase().split('').join(' '), w * 0.52, h * 0.43);
  if (last) {
    g.font = `300 ${Math.round(w * 0.075)}px ${FONT}`;
    g.fillText(last, w * 0.52, h * 0.52);
  }
  g.fillStyle = 'rgba(228,230,234,0.7)';
  g.font = `400 ${Math.round(w * 0.032)}px ${FONT}`;
  g.fillText(author.toUpperCase().split('').join(' '), w * 0.52, h * 0.82);
  return c;
}

/** Inside of the front cover: a simple title page. */
function drawTitlePage(title, subtitle, author) {
  const c = canvas();
  const g = c.getContext('2d');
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
    this.count = this.urls.length; // number of drawings
    // leaves (sheets): two drawings each; at least two so an empty book still opens
    this.L = Math.max(2, Math.ceil(this.count / 2));
    this.group = new THREE.Group();
    this.root = new THREE.Group(); // slides so the closed book (or the open spread) is centred
    this.group.add(this.root);
    this.meshes = [];
    this.turned = 0; // how many leaves (incl. the front cover) lie on the left

    const cloth = new THREE.MeshStandardMaterial({ color: 0x1d2230, roughness: 0.85 });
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
    const pageMat = (map) => new THREE.MeshStandardMaterial({
      map, roughness: 0.95, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.7,
    });

    // back cover (stays put under the right-hand pages)
    const back = new THREE.Mesh(new THREE.BoxGeometry(COVER_W, BOARD, COVER_H), [cloth, cloth, pageMat(this.paperTex), cloth, cloth, cloth]);
    back.position.set(COVER_W / 2, BOARD / 2, 0);
    this.root.add(back);

    // the page blocks under each side (their thickness follows how many pages lie there)
    const blockGeo = new THREE.BoxGeometry(PAGE_W - 0.003, 1, PAGE_H - 0.003);
    blockGeo.translate(0, 0.5, 0);
    this.rightBlock = new THREE.Mesh(blockGeo, edgeMat);
    this.leftBlock = new THREE.Mesh(blockGeo, edgeMat);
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
    this.titleTex = toTexture(rotated(drawTitlePage(info.title || '', info.subtitle || '', author)), aniso);
    const coverMats = [cloth, cloth, new THREE.MeshStandardMaterial({ map: this.coverTex, roughness: 0.8 }), pageMat(this.titleTex), cloth, cloth];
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
      this.titleTex.image = rotated(drawTitlePage(info.title || '', info.subtitle || '', author));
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
  get maxTurned() { return this.count ? 1 + Math.ceil((this.count - 1) / 2) : 2; }
  /** Where drawing i (0-based) appears: which spread, and which side. */
  locate(i) { return { turned: 1 + Math.ceil(i / 2), side: i % 2 ? 'left' : 'right' }; }

  /** Load the drawings (once). Pages show blank paper until each arrives. */
  loadPages() {
    if (this.loaded) return;
    this.loaded = true;
    const set = (leaf, face, c) => {
      const mat = leaf[face].material;
      mat.map = mat.emissiveMap = toTexture(c, this.aniso);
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
        const c = drawPage(img, i + 1, isFront);
        set(leaf, isFront ? 'front' : 'back', isFront ? c : mirrored(c));
      };
      img.src = url;
    });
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
      const phi = angle - curl * Math.pow(u, 1.6);
      x += Math.cos(phi) * du;
      y += Math.sin(phi) * du;
    }
    pos.needsUpdate = true;
    leaf.geo.computeVertexNormals();
    leaf.geo.computeBoundingSphere();
  }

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
    this.leftBlock.visible = this.cover.angle > Math.PI * 0.9;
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

  update() {
    const now = performance.now();
    let moved = false;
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

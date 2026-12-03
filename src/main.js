import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { rooms, artworks, roomSize, galleryInfo } from './artworks.js';
import { makeFixtureTexture, makeSpotPoolTexture, makeWoodTexture, makePlasterTexture, makeFloorTexture, makeLightPoolTexture, makePlaceholderPainting, makePlaqueTexture, makeSoftShadowTexture } from './textures.js';

const $ = (id) => document.getElementById(id);

const { width: MIN_RW, depth: RD, height: H } = roomSize;
const N = rooms.length;
const WALL_T = 0.3;                 // thickness of the walls between rooms
const DOOR_W = 2.4, DOOR_H = 3.3;   // doorway size
const SPACE_PER_PAINTING = 3.6;     // metres of wall each painting (+ plaque) gets

// Each room is at least MIN_RW wide, and grows so its paintings aren't crowded.
const DOOR_SEG = RD / 2 - (DOOR_W / 2 + 0.35) - 0.4; // usable wall beside a doorway
const RWs = rooms.map((room, i) => {
  const side = (isOuter) => (isOuter ? RD - 0.8 : 2 * DOOR_SEG);
  const sides = side(i === 0) + side(i === N - 1);
  const needed = room.artworks.length * SPACE_PER_PAINTING - sides + 1.6; // south wall
  return Math.max(MIN_RW, Math.ceil(needed));
});
const EYE_HEIGHT = 1.65;
const HANG_HEIGHT = 1.6; // center of each artwork
const WALL_MARGIN = 0.7; // how close you can walk to a wall

// Rooms sit side by side along x. Room i's center:
const roomCX = (i) => RWs.slice(0, i).reduce((x, w) => x + w + WALL_T, 0) + RWs[i] / 2 - RWs[0] / 2;
const TOTAL_W = RWs.reduce((a, b) => a + b, 0) + (N - 1) * WALL_T;
const MID_X = -RWs[0] / 2 + TOTAL_W / 2;

// ── Renderer, scene, camera ──────────────────────────────────
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5)); // sharp enough, much cheaper on retina screens
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1; // +20%
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false; // nothing moves, so draw shadows once (see end of file)
document.body.appendChild(renderer.domElement);
const maxAniso = renderer.capabilities.getMaxAnisotropy();

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xe9e8e4);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.3;

const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 150);
camera.rotation.order = 'YXZ'; // yaw, then pitch
camera.position.set(roomCX(0), EYE_HEIGHT, RD / 2 - 1.5);

// ── Materials ────────────────────────────────────────────────
// Walls: white plaster. Each surface gets its own copy of the texture so the
// pattern stays the same size (about 3 m per tile) whatever its size.
const plasterTex = makePlasterTexture();
function makeWallMat(len, height) {
  const map = plasterTex.clone();
  map.repeat.set(len / 3, height / 3);
  map.anisotropy = maxAniso;
  map.needsUpdate = true;
  // A little self-glow lifts the walls to a clean white without blowing out the floor
  return new THREE.MeshStandardMaterial({
    color: 0xfffaf2, map, bumpMap: map, bumpScale: 0.35, roughness: 0.8, // warm white, soft sheen
    emissive: 0xfff4e6, emissiveMap: map, emissiveIntensity: 0.22,
  });
}
const trimMat = new THREE.MeshStandardMaterial({ color: 0xf8f7f3, roughness: 0.9 });
const brassMat = new THREE.MeshStandardMaterial({ color: 0xb8955e, metalness: 0.4, roughness: 0.45 });

// ── Floor + ceiling (one piece spanning every room) ──────────
const floorTex = makeFloorTexture();
floorTex.repeat.set(TOTAL_W / 2.4, RD / 2.4); // texture = 2.4 m of floor
floorTex.anisotropy = maxAniso;
const floor = new THREE.Mesh(new THREE.PlaneGeometry(TOTAL_W, RD), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.42 }));
floor.rotation.x = -Math.PI / 2;
floor.position.x = MID_X;
floor.receiveShadow = true;
scene.add(floor);

const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(TOTAL_W, RD), new THREE.MeshStandardMaterial({ color: 0xf7f6f2, roughness: 1, emissive: 0xffffff, emissiveIntensity: 0.15 }));
ceiling.rotation.x = Math.PI / 2;
ceiling.position.set(MID_X, H, 0);
scene.add(ceiling);

// ── Walls ────────────────────────────────────────────────────
// A wall face is described by its center, length and inward normal (nx, nz).
// `place(t, o)` → world [x, z] for a point `t` along the face, `o` out from it.
// (+t is to your right when you stand facing the wall.)
function wallFace(cx, cz, len, nx, nz) {
  return {
    cx, cz, len, nx, nz,
    rotY: Math.atan2(nx, nz),
    place: (t, o) => [cx + nz * t + nx * o, cz - nx * t + nz * o],
  };
}

function addOnWall(wall, mesh, t, out, y) {
  const [x, z] = wall.place(t, out);
  mesh.position.set(x, y, z);
  mesh.rotation.y = wall.rotY;
  scene.add(mesh);
  return mesh;
}

// Wooden baseboard: light maple, grain running along its length,
// with a thin dark reveal line where it meets the wall.
const BASE_H = 0.16, BASE_D = 0.025;
const baseboardTex = makeWoodTexture('maple', 7);
function baseboardMat(len) {
  const map = baseboardTex.clone();
  map.repeat.set(len / 0.9, 1); // one texture tile per 90 cm
  map.anisotropy = maxAniso;
  map.needsUpdate = true;
  return new THREE.MeshStandardMaterial({ map, roughness: 0.5 });
}
const revealMat = new THREE.MeshStandardMaterial({ color: 0x3b342d, roughness: 0.9 });

// Baseboard along the floor and a cornice line near the top of a wall face
function addTrim(wall, t0, t1, { cornice = true } = {}) {
  const len = t1 - t0, mid = (t0 + t1) / 2;
  addOnWall(wall, new THREE.Mesh(new THREE.BoxGeometry(len, BASE_H, BASE_D), baseboardMat(len)), mid, BASE_D / 2, BASE_H / 2);
  addOnWall(wall, new THREE.Mesh(new THREE.BoxGeometry(len, 0.012, BASE_D + 0.002), revealMat), mid, BASE_D / 2, BASE_H + 0.006);
  if (cornice) addOnWall(wall, new THREE.Mesh(new THREE.BoxGeometry(len, 0.06, 0.06), trimMat), mid, 0.03, H - 0.55);
}

// A plain flat wall face
function addPlainWall(wall) {
  addOnWall(wall, new THREE.Mesh(new THREE.PlaneGeometry(wall.len, H), makeWallMat(wall.len, H)), 0, 0, H / 2);
  addTrim(wall, -wall.len / 2, wall.len / 2);
}


// A thick wall between two rooms with a doorway in the middle. Returns its two faces.
function addDoorwayWall(xMid) {
  const sideLen = (RD - DOOR_W) / 2;
  const box = (w, h, d, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), makeWallMat(Math.max(w, d), h));
    m.position.set(x, y, z);
    scene.add(m);
  };
  box(WALL_T, H, sideLen, xMid, H / 2, -(DOOR_W / 2 + sideLen / 2));
  box(WALL_T, H, sideLen, xMid, H / 2, DOOR_W / 2 + sideLen / 2);
  box(WALL_T, H - DOOR_H, DOOR_W, xMid, (H + DOOR_H) / 2, 0); // above the door

  const faces = [wallFace(xMid - WALL_T / 2, 0, RD, -1, 0), wallFace(xMid + WALL_T / 2, 0, RD, 1, 0)];
  for (const f of faces) {
    // trim on both sides of the opening, plus a slim casing around it
    addTrim(f, -RD / 2, -DOOR_W / 2, { cornice: false });
    addTrim(f, DOOR_W / 2, RD / 2, { cornice: false });
    addOnWall(f, new THREE.Mesh(new THREE.BoxGeometry(RD, 0.06, 0.06), trimMat), 0, 0.03, H - 0.55);
    for (const side of [-1, 1]) {
      addOnWall(f, new THREE.Mesh(new THREE.BoxGeometry(0.09, DOOR_H + 0.09, 0.025), trimMat), side * (DOOR_W / 2 + 0.045), 0.012, (DOOR_H + 0.09) / 2);
    }
    addOnWall(f, new THREE.Mesh(new THREE.BoxGeometry(DOOR_W + 0.18, 0.09, 0.025), trimMat), 0, 0.012, DOOR_H + 0.045);
  }
  return faces;
}

// ── Windows + daylight ───────────────────────────────────────
const WIN_W = 1.7, WIN_BOTTOM = 0.5, WIN_TOP = H - 0.75, WIN_H = WIN_TOP - WIN_BOTTOM;
const glassMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
const poolMat = new THREE.MeshBasicMaterial({
  map: makeLightPoolTexture(), color: 0xfff3dc, transparent: true, opacity: 0.3,
  blending: THREE.AdditiveBlending, depthWrite: false,
});

// Returns any stretches of this wall left free for paintings.
function addWindows(wall, solidMiddle = 0) {
  // an even number, so the middle of the wall falls between two windows
  const count = Math.max(2, 2 * Math.round(wall.len / 7));
  const spacing = wall.len / count;
  const tAt = (i) => -wall.len / 2 + spacing * (i + 0.5);
  // the middle `solidMiddle` windows become plain wall
  const solid = Math.min(solidMiddle - (solidMiddle % 2), count);
  const lo = count / 2 - solid / 2, hi = count / 2 + solid / 2 - 1;
  const artSegs = [];
  if (solid > 0) {
    const corner = 0.4;
    const left = lo > 0 ? tAt(lo - 1) + WIN_W / 2 + 0.3 : -wall.len / 2 + corner;
    const right = hi < count - 1 ? tAt(hi + 1) - WIN_W / 2 - 0.3 : wall.len / 2 - corner;
    artSegs.push({ wall, a: right, b: left }); // right-to-left, like the others
  }
  for (let i = 0; i < count; i++) {
    if (i >= lo && i <= hi) continue;
    const t = tAt(i);
    const yMid = WIN_BOTTOM + WIN_H / 2;
    addOnWall(wall, new THREE.Mesh(new THREE.PlaneGeometry(WIN_W, WIN_H), glassMat), t, 0.005, yMid);
    const bar = (w, h, dx, y) => addOnWall(wall, new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.04), brassMat), t + dx, 0.02, y);
    bar(0.05, WIN_H, 0, yMid);
    bar(0.06, WIN_H + 0.06, -WIN_W / 2, yMid);
    bar(0.06, WIN_H + 0.06, WIN_W / 2, yMid);
    for (let k = 0; k <= 4; k++) bar(WIN_W, 0.05, 0, WIN_BOTTOM + (k * WIN_H) / 4);
    // patch of sunlight on the floor in front of it
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(WIN_W * 1.3, 4.5), poolMat);
    pool.rotation.x = -Math.PI / 2;
    const [px, pz] = wall.place(t + 0.6, 2.4);
    pool.position.set(px, 0.006, pz);
    scene.add(pool);
  }
  return artSegs;
}

// Sun coming in through the windows (casts the bench shadows)
const sun = new THREE.DirectionalLight(0xfff1dd, 1.05);
sun.position.set(MID_X - 5, 7, -RD / 2 - 4);
sun.target.position.set(MID_X, 0, 0);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -TOTAL_W / 2 - 2, right: TOTAL_W / 2 + 2, top: RD / 2 + 2, bottom: -RD / 2 - 2, near: 1, far: 60 });
sun.shadow.bias = -0.0005;
sun.shadow.radius = 4;
scene.add(sun, sun.target);

// General sky light so nothing goes too dark
scene.add(new THREE.HemisphereLight(0xfffaf2, 0xd9cdb8, 1.25));

// ── Benches ──────────────────────────────────────────────────
const benchSeatMat = new THREE.MeshStandardMaterial({ color: 0xf5f4f0, roughness: 0.7 });
const benchLegMat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.5 });
const benchBoxes = [];
function addBench(x, z) {
  const bench = new THREE.Group();
  const seat = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 0.6), benchSeatMat);
  seat.position.y = 0.42;
  bench.add(seat);
  for (const sx of [-1.1, 1.1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, 0.56), benchLegMat);
    leg.position.set(sx, 0.18, 0);
    bench.add(leg);
  }
  bench.traverse((m) => (m.castShadow = true));
  bench.position.set(x, 0, z);
  scene.add(bench);
  benchBoxes.push(new THREE.Box2(new THREE.Vector2(x - 1.55, z - 0.65), new THREE.Vector2(x + 1.55, z + 0.65)));
}

// ── Where you're allowed to walk ─────────────────────────────
// Inside any room (keeping off the walls) or through a doorway.
const walkable = [];
const doorXs = []; // x of each doorway wall, for routing click-to-walk through doors
const _v2 = new THREE.Vector2();
const isFree = (x, z) =>
  walkable.some((r) => r.containsPoint(_v2.set(x, z))) && !benchBoxes.some((b) => b.containsPoint(_v2.set(x, z)));
const insetRect = (x0, x1, z0, z1, m) => new THREE.Box2(new THREE.Vector2(x0 + m, z0 + m), new THREE.Vector2(x1 - m, z1 - m));

// ── Painting + plaque settings ───────────────────────────────
const textureLoader = new THREE.TextureLoader();
const clickables = []; // paintings + plaques you can click to walk up to
const plaques = [];    // so they can grow in viewing mode
const PLAQUE_W = 0.36, PLAQUE_H = 0.27, PLAQUE_D = 0.006, PLAQUE_GAP = 0.34, PLAQUE_Y = 1.35;
const PLAQUE_ZOOM = 1.9; // how much a plaque grows when you click its painting
const PLAQUE_FOOTPRINT = PLAQUE_GAP + PLAQUE_W * PLAQUE_ZOOM; // wall space the plaque needs
const plaqueCoreMat = new THREE.MeshStandardMaterial({ color: 0x1e1e1e, roughness: 0.6 }); // dark edge, like the real thing
const CANVAS_DEPTH = 0.045; // stretched canvas thickness
const CANVAS_STANDOFF = 0.03; // gap between the canvas back and the wall (shadow + trim fit behind)
const canvasEdgeMat = new THREE.MeshStandardMaterial({ color: 0xf7f5ef, roughness: 0.95 });
const canvasShadowTex = makeSoftShadowTexture();
const spotPoolMat = new THREE.MeshBasicMaterial({
  map: makeSpotPoolTexture(), transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false,
});
const ARTIST = galleryInfo.artist || '';
// Plaque text is drawn onto a texture, so wait for the web font first (max 3 s)
const fontsReady = Promise.race([
  Promise.all(['700 100px Jost', '400 100px Jost'].map((f) => document.fonts.load(f))),
  new Promise((r) => setTimeout(r, 3000)),
]).catch(() => {});

// ── Wooden frames (watercolours only) ───────────────────────
// Watercolours are framed; everything else hangs as a stretched canvas.
// Set "frame": true/false on an entry in artworks.json to override.
const isFramed = (art) => art.frame ?? /water ?colou?r/i.test(art.medium || '');

const woodMat = (tone, seed) => {
  const map = makeWoodTexture(tone, seed);
  map.repeat.set(1 / 0.6, 1 / 0.6); // one texture tile per 60 cm of moulding
  map.anisotropy = maxAniso;
  return new THREE.MeshStandardMaterial({ map, roughness: 0.55 });
};
const WOODS = {
  oak: woodMat('oak', 1),
  walnut: woodMat('walnut', 2),
  honey: woodMat('honey', 3),
  mahogany: woodMat('mahogany', 4),
};
const giltMat = new THREE.MeshStandardMaterial({ color: 0xcaa560, metalness: 0.75, roughness: 0.35 });
const matBoardMat = new THREE.MeshStandardMaterial({ color: 0xf6f1e6, roughness: 0.95 });
const frameBackMat = new THREE.MeshStandardMaterial({ color: 0x2a2520, roughness: 1 });
const MAT_W = 0.07;          // cream mat border around the paper
const FRAME_STANDOFF = 0.03;

// Each style is a stack of rounded rings (outermost first). `inset` is how far in
// from the frame's outer edge a ring starts, `band` its width, `depth` how far it
// stands out, `bevel` how rounded its edges are.
const FRAME_STYLES = [
  { wood: 'oak', width: 0.035, rings: [ // slim rounded oak
    { inset: 0, band: 0.035, depth: 0.035, bevel: 0.01 },
    { inset: 0.022, band: 0.013, depth: 0.042, bevel: 0.005 },
  ] },
  { wood: 'walnut', width: 0.025, rings: [ // very slim walnut with a gilt lip
    { inset: 0, band: 0.025, depth: 0.035, bevel: 0.007 },
    { inset: 0.018, band: 0.007, depth: 0.04, bevel: 0.003, gilt: true },
  ] },
  { wood: 'honey', width: 0.045, rings: [ // honey wood, rounded centre, gilt inner edge
    { inset: 0, band: 0.045, depth: 0.03, bevel: 0.008 },
    { inset: 0.01, band: 0.026, depth: 0.045, bevel: 0.011 },
    { inset: 0.036, band: 0.009, depth: 0.038, bevel: 0.004, gilt: true },
  ] },
  { wood: 'mahogany', width: 0.04, rings: [ // slim stepped mahogany
    { inset: 0, band: 0.04, depth: 0.03, bevel: 0.006 },
    { inset: 0.012, band: 0.028, depth: 0.04, bevel: 0.006 },
    { inset: 0.026, band: 0.014, depth: 0.05, bevel: 0.006 },
  ] },
];

// One mitered side of a ring: a trapezoid (outer edge L long) extruded with rounded edges.
// Built with its length along x so the wood grain runs along the moulding.
function framePiece(L, band, depth, bevel, material) {
  const bs = bevel * 0.9;
  const s = new THREE.Shape();
  s.moveTo(-L / 2 + 2.414 * bs, bs);
  s.lineTo(L / 2 - 2.414 * bs, bs);
  s.lineTo(L / 2 - band - 0.414 * bs, band - bs);
  s.lineTo(-L / 2 + band + 0.414 * bs, band - bs);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(depth - 2 * bevel, 0.001),
    bevelEnabled: true, bevelThickness: bevel, bevelSize: bs, bevelSegments: 5, curveSegments: 1,
  });
  g.translate(0, 0, bevel);
  const m = new THREE.Mesh(g, material);
  m.castShadow = false;
  return m;
}

function buildFrame(outerW, outerH, style) {
  const frame = new THREE.Group();
  for (const r of style.rings) {
    const w = outerW - 2 * r.inset, h = outerH - 2 * r.inset;
    const mat = r.gilt ? giltMat : WOODS[style.wood];
    for (const [L, x, y, rz] of [
      [w, 0, -h / 2, 0],             // bottom
      [w, 0, h / 2, Math.PI],        // top
      [h, -w / 2, 0, -Math.PI / 2],  // left
      [h, w / 2, 0, Math.PI / 2],    // right
    ]) {
      const piece = framePiece(L, r.band, r.depth, r.bevel, mat);
      piece.position.set(x, y, 0);
      piece.rotation.z = rz;
      frame.add(piece);
    }
  }
  return frame;
}
let frameCount = 0;

// ── Ceiling track lights ─────────────────────────────────────
// A slim dark track runs along the ceiling parallel to each hung wall, with one
// row of three white spotlights per painting angled down at it (the source of its light pool).
const TRACK_OUT = 1.8;   // how far the track sits from the wall
const trackMat = new THREE.MeshStandardMaterial({ color: 0xf1f0ec, roughness: 0.55 }); // white, like the ceiling
// Matte white with a little shading baked in (darker toward the back, fine cooling
// ribs) so the cylinders read as solid objects rather than flat white shapes
const fixtureTex = makeFixtureTexture();
fixtureTex.anisotropy = maxAniso;
const fixtureMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: fixtureTex, roughness: 0.6 });
const fixtureRimMat = new THREE.MeshStandardMaterial({ color: 0x9a9893, roughness: 0.5 });
const lensMat = new THREE.MeshBasicMaterial({ color: 0xfff1d6 }); // warm glow
const fixtureBody = new THREE.CylinderGeometry(0.1, 0.1, 0.4, 24);
fixtureBody.rotateX(Math.PI / 2); // point along +z so lookAt() aims it
fixtureBody.translate(0, 0, 0.11);
const fixtureLens = new THREE.CircleGeometry(0.085, 24);
fixtureLens.translate(0, 0, 0.311);
const fixtureStem = new THREE.CylinderGeometry(0.016, 0.016, 0.26, 8);
const fixtureYoke = new THREE.SphereGeometry(0.045, 12, 8);
// thin grey rim around the lens, and a slightly darker back cap
const fixtureRim = new THREE.TorusGeometry(0.092, 0.009, 8, 28);
fixtureRim.translate(0, 0, 0.308);
const fixtureCap = new THREE.CircleGeometry(0.1, 24);
fixtureCap.rotateY(Math.PI);
fixtureCap.translate(0, 0, -0.09);

// ── Build every room ─────────────────────────────────────────
rooms.forEach((room, i) => {
  const cx = roomCX(i);
  const RW = RWs[i];
  const first = i === 0, last = i === N - 1;

  const north = wallFace(cx, -RD / 2, RW, 0, 1);   // windows
  const south = wallFace(cx, RD / 2, RW, 0, -1);
  addPlainWall(north);
  addPlainWall(south);
  const northArt = addWindows(north, room.settings.wallInsteadOfWindows || 0);

  // West side: an outer wall for the first room; otherwise the doorway wall
  // was already built by the previous room.
  const west = wallFace(cx - RW / 2, 0, RD, 1, 0);
  if (first) addPlainWall(west);
  const east = wallFace(cx + RW / 2, 0, RD, -1, 0);
  if (last) addPlainWall(east);
  else addDoorwayWall(cx + RW / 2 + WALL_T / 2);


  addBench(cx, -1.9); // between the windows and the path through the doorways

  const bounds = insetRect(cx - RW / 2, cx + RW / 2, -RD / 2, RD / 2, WALL_MARGIN);
  walkable.push(bounds);
  if (!last) {
    const xb = cx + RW / 2 + WALL_T / 2;
    doorXs.push(xb);
    walkable.push(new THREE.Box2(
      new THREE.Vector2(xb - WALL_T / 2 - WALL_MARGIN - 0.05, -DOOR_W / 2 + 0.35),
      new THREE.Vector2(xb + WALL_T / 2 + WALL_MARGIN + 0.05, DOOR_W / 2 - 0.35)
    ));
  }

  // Wall stretches that can hold art, in the order paintings are hung:
  // west wall → back (south) wall → east wall. Each runs right-to-left.
  const corner = 0.4;
  const sideSegs = (wall, isOuter) => (isOuter
    ? [[RD / 2 - corner, -RD / 2 + corner]]
    : [[RD / 2 - corner, RD / 2 - corner - DOOR_SEG], [-RD / 2 + corner + DOOR_SEG, -RD / 2 + corner]]);
  const segments = [
    ...sideSegs(west, first).map(([a, b]) => ({ wall: west, a, b })),
    { wall: south, a: RW / 2 - corner, b: -RW / 2 + corner },
    ...sideSegs(east, last).map(([a, b]) => ({ wall: east, a, b })),
    ...northArt,
  ];
  hangRoom(room, segments, bounds);
});

// Share a room's paintings across its wall stretches in proportion to length
function addTrack(wall, t0, t1) {
  const len = Math.abs(t1 - t0);
  addOnWall(wall, new THREE.Mesh(new THREE.BoxGeometry(len, 0.035, 0.045), trackMat), (t0 + t1) / 2, TRACK_OUT, H - 0.0175);
}

function addSpotFixture(wall, t, target) {
  const [x, z] = wall.place(t, TRACK_OUT);
  const stem = new THREE.Mesh(fixtureStem, trackMat);
  stem.position.set(x, H - 0.13, z);
  scene.add(stem);
  const head = new THREE.Group();
  head.position.set(x, H - 0.28, z);
  head.add(new THREE.Mesh(fixtureYoke, trackMat));
  head.add(new THREE.Mesh(fixtureBody, fixtureMat));
  head.add(new THREE.Mesh(fixtureLens, lensMat));
  head.add(new THREE.Mesh(fixtureRim, fixtureRimMat));
  head.add(new THREE.Mesh(fixtureCap, fixtureRimMat));
  head.lookAt(target);
  scene.add(head);
}

function hangRoom(room, segments, bounds) {
  const list = room.artworks;
  if (!list.length) return;
  const lens = segments.map((s) => Math.abs(s.a - s.b));
  // How many paintings each wall stretch holds: one per ~3.3 m (at least one).
  // Paintings then fill the stretches in the order they're listed in artworks.json.
  const counts = lens.map((l) => Math.max(1, Math.floor(l / 3.3)));
  let total = counts.reduce((a, b) => a + b, 0);
  while (total > list.length) {
    // Too many spots: drop one from the most crowded stretch that has more than one;
    // if every stretch has just one, leave the shortest stretch empty.
    let pick = -1;
    counts.forEach((c, i) => {
      if (c > 1 && (pick < 0 || lens[i] / c < lens[pick] / counts[pick])) pick = i;
    });
    if (pick < 0) counts.forEach((c, i) => { if (c > 0 && (pick < 0 || lens[i] <= lens[pick])) pick = i; });
    counts[pick]--; total--;
  }
  while (total < list.length) {
    // Not enough spots: add one where it leaves the most wall per painting.
    let best = 0;
    lens.forEach((l, i) => { if (l / (counts[i] + 1) > lens[best] / (counts[best] + 1)) best = i; });
    counts[best]++; total++;
  }
  let n = 0;
  segments.forEach((seg, s) => {
    if (!counts[s]) return;
    const spacing = lens[s] / counts[s];
    const dir = Math.sign(seg.b - seg.a);
    const ts = [];
    for (let k = 0; k < counts[s]; k++) {
      // The plaque sits to the right (+t), so shift the painting left by half the
      // (enlarged) plaque's footprint: the pair is centred and clears columns/doorways.
      const t = seg.a + dir * spacing * (k + 0.5) - PLAQUE_FOOTPRINT / 2;
      // leave room beside each piece for its plaque
      hangArtwork(list[n++], seg.wall, t, THREE.MathUtils.clamp(spacing - PLAQUE_FOOTPRINT - 0.5, 1.3, 2.4), 2.0, bounds);
      ts.push(t);
    }
    // one ceiling track over this stretch, a little longer than its paintings
    addTrack(seg.wall, Math.min(...ts) - 0.7, Math.max(...ts) + 0.7);
  });
}

function hangArtwork(art, wall, t, maxW, maxH, bounds) {
  const group = addOnWall(wall, new THREE.Group(), t, 0, HANG_HEIGHT); // group's z=0 is the wall surface
  // a row of three spotlights over each painting, all aimed at it
  for (const dt of [-0.45, 0, 0.45]) addSpotFixture(wall, t + dt, group.position);

  // Pool of light on the wall above/around the piece (a cheap stand-in for a spotlight)
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.4), spotPoolMat);
  pool.position.set(0, 0.55, 0.021);
  pool.renderOrder = 1;
  group.add(pool);

  const framed = isFramed(art);
  const style = framed ? FRAME_STYLES[frameCount++ % FRAME_STYLES.length] : null;
  const border = framed ? style.width + MAT_W : 0; // frame + mat around the image

  const build = (texture, aspect) => {
    // Fit the whole piece (frame included) inside maxW × maxH
    const availW = maxW - 2 * border, availH = maxH - 2 * border;
    let w = availW, h = w / aspect;
    if (h > availH) { h = availH; w = h * aspect; }
    const outerW = w + 2 * border, outerH = h + 2 * border;

    // Shadow on the wall behind the piece, cast down and to the right by the spotlight.
    // Two layers: a wide soft one, plus a tighter dark one right at the edge.
    const addShadow = (grow, dx, dy, opacity, z) => {
      const s = new THREE.Mesh(
        new THREE.PlaneGeometry(outerW + grow, outerH + grow),
        new THREE.MeshBasicMaterial({ map: canvasShadowTex, transparent: true, opacity, depthWrite: false })
      );
      s.position.set(dx, dy, z);
      s.renderOrder = 2; // after the light pool, so the glow doesn't wash it out
      group.add(s);
    };
    // Daylight comes from the window wall, so shadows fall away from it.
    // In this wall's own left/right terms, "away from the windows" is -nx.
    const away = -wall.nx;
    addShadow(0.35, 0.13 * away, -0.1, 0.24, 0.022); // wide, soft
    addShadow(0.08, 0.045 * away, -0.035, 0.2, 0.023); // tight contact shadow

    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = maxAniso;
    let target; // the mesh you click, and that the camera centers on

    if (framed) {
      // Dark backing, cream mat, the watercolour paper, then the wooden frame on top
      const back = new THREE.Mesh(new THREE.PlaneGeometry(outerW - 0.01, outerH - 0.01), frameBackMat);
      back.position.z = FRAME_STANDOFF;
      group.add(back);
      const mat = new THREE.Mesh(new THREE.PlaneGeometry(w + 2 * MAT_W + 0.01, h + 2 * MAT_W + 0.01), matBoardMat);
      mat.position.z = FRAME_STANDOFF + 0.012;
      group.add(mat);
      const paper = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9, emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: 0.12 }));
      paper.position.z = FRAME_STANDOFF + 0.0125;
      group.add(paper);
      const frame = buildFrame(outerW, outerH, style);
      frame.position.z = FRAME_STANDOFF;
      group.add(frame);
      target = back;
    } else {
      // Gallery-wrapped canvas: a thin box with the painting on the front and plain canvas edges
      const front = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.85, emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: 0.12 });
      // BoxGeometry faces: +x, -x, +y, -y, +z (front), -z (back)
      const canvas = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, CANVAS_DEPTH),
        [canvasEdgeMat, canvasEdgeMat, canvasEdgeMat, canvasEdgeMat, front, canvasEdgeMat]
      );
      canvas.position.z = CANVAS_STANDOFF + CANVAS_DEPTH / 2;
      group.add(canvas);
      target = canvas;
    }

    // Brushed-metal plaque to the right, a little below the painting's center
    const plaqueFace = new THREE.MeshStandardMaterial({ color: 0xe6e8eb, metalness: 0.15, roughness: 0.4 });
    fontsReady.then(() => {
      plaqueFace.map = makePlaqueTexture({ ...art, artist: art.artist || ARTIST }, maxAniso);
      plaqueFace.color.set(0xffffff);
      plaqueFace.needsUpdate = true;
    });
    const plaque = new THREE.Mesh(
      new THREE.BoxGeometry(PLAQUE_W, PLAQUE_H, PLAQUE_D),
      [plaqueCoreMat, plaqueCoreMat, plaqueCoreMat, plaqueCoreMat, plaqueFace, plaqueCoreMat]
    );
    plaque.userData.left = outerW / 2 + PLAQUE_GAP; // its left edge stays put when it grows
    plaque.position.set(plaque.userData.left + PLAQUE_W / 2, PLAQUE_Y - HANG_HEIGHT, 0.004 + PLAQUE_D / 2);
    group.add(plaque);
    plaques.push(plaque);

    // What the "click to view" camera needs to frame this piece (enlarged plaque included)
    const view = {
      artW: outerW,
      artH: outerH,
      width: outerW + 2 * (PLAQUE_GAP + PLAQUE_W * PLAQUE_ZOOM),
      height: outerH,
      rotY: wall.rotY,
      center: target,
      plaque,
      bounds,
      art,
    };
    target.userData.view = plaque.userData.view = view;
    clickables.push(target, plaque);
  };

  const placeholder = () => {
    const { texture, aspect } = makePlaceholderPainting(artworks.indexOf(art));
    build(texture, aspect);
  };
  if (!art.src) return placeholder();
  textureLoader.load(
    art.src,
    (tex) => build(tex, tex.image.width / tex.image.height),
    undefined,
    () => { console.warn(`Could not load ${art.src}, using a placeholder.`); placeholder(); }
  );
}

// ── Looking around: click/touch and drag ─────────────────────
let yaw = 0, pitch = 0;
let dragging = null;
const el = renderer.domElement;
el.addEventListener('pointerdown', (e) => {
  dragging = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
  el.setPointerCapture(e.pointerId);
});
el.addEventListener('pointermove', (e) => {
  if (!dragging || e.pointerId !== dragging.id) {
    // Not dragging: show a pointer hand when hovering a painting
    if (e.pointerType === 'mouse') {
      const art = pickArt(e);
      const spot = art ? null : pickFloor(e);
      el.style.cursor = art || spot ? 'pointer' : '';
      floorMarker.visible = !!spot;
      if (spot) floorMarker.position.set(spot.x, 0.012, spot.z);
    }
    return;
  }
  const dx = e.clientX - dragging.x, dy = e.clientY - dragging.y;
  dragging.moved += Math.abs(dx) + Math.abs(dy);
  dragging.x = e.clientX;
  dragging.y = e.clientY;
  if (dragging.moved < 6) return; // still might be a click
  flight = null; // dragging takes over from a click-to-view glide
  activePlaque = null; // and leaves viewing mode
  el.classList.add('dragging');
  const speed = e.pointerType === 'touch' ? 0.006 : 0.004;
  yaw -= dx * speed; // "grab the scene" style: drag right → view swings left
  pitch -= dy * speed;
  pitch = THREE.MathUtils.clamp(pitch, -1.2, 1.2);
});
el.addEventListener('pointerup', (e) => {
  const wasClick = dragging && dragging.moved < 6;
  dragging = null;
  el.classList.remove('dragging');
  if (wasClick) {
    const hit = pickArt(e);
    if (hit) flyTo(hit.userData.view);
    else {
      const spot = pickFloor(e);
      if (spot) walkTo(spot);
    }
  }
});
el.addEventListener('pointercancel', () => { dragging = null; el.classList.remove('dragging'); });

// ── Click a painting → glide to the best spot to view it ─────
const clickRay = new THREE.Raycaster();
function pickArt(e) {
  const ndc = new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  clickRay.setFromCamera(ndc, camera);
  return clickRay.intersectObjects(clickables, false)[0]?.object ?? null;
}

// ── Click the floor → walk there ─────────────────────────────
const floorMarker = new THREE.Mesh(
  new THREE.RingGeometry(0.22, 0.3, 40),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false })
);
floorMarker.rotation.x = -Math.PI / 2;
floorMarker.visible = false;
scene.add(floorMarker);
el.addEventListener('pointerleave', () => (floorMarker.visible = false));

// Where on the floor is the pointer? (null if it's on a wall, painting, etc., or too far)
function pickFloor(e) {
  const ndc = new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  clickRay.setFromCamera(ndc, camera);
  const hit = clickRay.intersectObjects(scene.children, false)[0];
  if (!hit || hit.object !== floor || hit.distance > 30) return null;
  return isFree(hit.point.x, hit.point.z) ? hit.point : null;
}

function walkTo(point) {
  // Route through doorways when the spot is in another room
  const path = [camera.position.clone()];
  const x0 = camera.position.x, x1 = point.x;
  const doors = doorXs.filter((x) => (x - x0) * (x - x1) < 0).sort((a, b) => (x1 > x0 ? a - b : b - a));
  for (const xb of doors) {
    const side = Math.sign(x1 - x0);
    path.push(new THREE.Vector3(xb - side * (WALL_T / 2 + 0.9), EYE_HEIGHT, 0));
    path.push(new THREE.Vector3(xb + side * (WALL_T / 2 + 0.9), EYE_HEIGHT, 0));
  }
  path.push(new THREE.Vector3(point.x, EYE_HEIGHT, point.z));
  let length = 0;
  for (let i = 1; i < path.length; i++) length += path[i].distanceTo(path[i - 1]);
  flight = {
    from: { pos: path[0], yaw, pitch },
    to: { pos: path[path.length - 1], yaw, pitch: 0 },
    path, length,
    t: 0,
    start: performance.now(),
    duration: THREE.MathUtils.clamp(0.5 + length * 0.18, 0.7, 4),
    plaque: null,
  };
  activePlaque = null;
  velocity.set(0, 0, 0);
  floorMarker.visible = false;
}

// Point a fraction `s` (0–1) of the way along a path
function alongPath(path, length, s, out) {
  let d = s * length;
  for (let i = 1; i < path.length; i++) {
    const seg = path[i].distanceTo(path[i - 1]);
    if (d <= seg || i === path.length - 1) return out.lerpVectors(path[i - 1], path[i], seg ? Math.min(d / seg, 1) : 1);
    d -= seg;
  }
  return out.copy(path[path.length - 1]);
}

let flight = null;
let activePlaque = null; // the plaque enlarged in viewing mode
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// Where things sit on a portrait phone screen (pixels from the top)
const CARD_H = 72; // approx height of the details card (three lines)
function phoneLayout() {
  const joy = $('joystick');
  const joyTop = joy.classList.contains('hidden') ? window.innerHeight - 20 : joy.getBoundingClientRect().top;
  const cardBottom = joyTop - 14;          // card sits just above the joystick
  const paintBottom = cardBottom - CARD_H - 26; // gap between painting and card
  return { cardBottom, paintTop: 78, paintBottom };
}

// Phones / narrow screens get a closer viewing mode with an on-screen details card
// (also landscape phones: short screens with a touch joystick)
const isCompact = () => window.innerWidth < 700 || camera.aspect < 0.9 || (isTouch && window.innerHeight < 500);

function flyTo(view) {
  const center = view.center.getWorldPosition(new THREE.Vector3());
  const vFov = THREE.MathUtils.degToRad(camera.fov);
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
  // Desktop: painting + enlarged plaque fill ~60% of the screen.
  // Phone: the painting alone fills most of the screen, keeping clear of the
  // details card and the joystick (top/bottom in portrait, sides in landscape).
  const compact = isCompact();
  const landscape = camera.aspect > 1;
  const w = compact ? view.artW : view.width, h = compact ? view.artH : view.height;
  // Portrait phone: the painting sits in the space between the menu buttons and
  // the details card (which sits just above the joystick), with a gap below it.
  const portraitPhone = compact && !landscape;
  const layout = phoneLayout();
  const fillW = compact ? (landscape ? 0.5 : 0.9) : 0.6;
  const fillH = compact ? (landscape ? 0.8 : ((layout.paintBottom - layout.paintTop) / window.innerHeight) * 0.96) : 0.6;
  const dist = Math.max(
    h / fillH / (2 * Math.tan(vFov / 2)),
    w / fillW / (2 * Math.tan(hFov / 2)),
    compact ? 0.6 : 1.5
  );
  const normal = new THREE.Vector3(Math.sin(view.rotY), 0, Math.cos(view.rotY));
  const to = center.clone().addScaledVector(normal, dist);
  to.x = THREE.MathUtils.clamp(to.x, view.bounds.min.x, view.bounds.max.x);
  to.z = THREE.MathUtils.clamp(to.z, view.bounds.min.y, view.bounds.max.y);
  to.y = EYE_HEIGHT;
  if (portraitPhone) {
    // Lower the camera (no tilt, so no keystoning) until the painting's centre lands
    // in the middle of that space rather than the middle of the screen.
    const midY = (layout.paintTop + layout.paintBottom) / 2 / window.innerHeight; // 0 = top
    const ndcY = 1 - 2 * midY;
    to.y = Math.max(0.5, center.y - ndcY * dist * Math.tan(vFov / 2));
  }
  activePlaque = null; // the plaque grows once we arrive (see updateFlight)

  // Face the wall square-on, turning whichever way is shorter
  const wrap = (a) => ((((a + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
  const toYaw = yaw + wrap(-view.rotY - yaw);
  const toPitch = portraitPhone ? 0 : -Math.atan2(center.y - EYE_HEIGHT, to.distanceTo(new THREE.Vector3(center.x, EYE_HEIGHT, center.z)));

  const travel = camera.position.distanceTo(to);
  flight = {
    from: { pos: camera.position.clone(), yaw, pitch },
    to: { pos: to, yaw: toYaw, pitch: toPitch },
    t: 0,
    start: performance.now(),
    duration: THREE.MathUtils.clamp(0.7 + travel * 0.12, 0.8, 2.2),
    plaque: view.plaque,
  };
  velocity.set(0, 0, 0);
}

function updateFlight() {
  // timed by the clock (not frames), so it always lands on time
  flight.t = Math.min((performance.now() - flight.start) / 1000 / flight.duration, 1);
  const s = easeInOut(flight.t);
  if (flight.path) alongPath(flight.path, flight.length, s, camera.position);
  else camera.position.lerpVectors(flight.from.pos, flight.to.pos, s);
  yaw = THREE.MathUtils.lerp(flight.from.yaw, flight.to.yaw, s);
  pitch = THREE.MathUtils.lerp(flight.from.pitch, flight.to.pitch, s);
  camera.rotation.set(-pitch, -yaw, 0);
  if (flight.t >= 1) {
    activePlaque = flight.plaque; // arrived: viewing mode, plaque grows
    flight = null;
  }
}

// ── Walking: keyboard + on-screen arrows share one set of keys ─
const keys = new Set();
const isTyping = () => document.activeElement?.tagName === 'INPUT';
window.addEventListener('keydown', (e) => { if (!isTyping()) keys.add(e.code); });
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

// ── Touch joystick: on touch screens it replaces the arrow pad ─
const joy = { x: 0, y: 0 }; // -1..1; y is forward
const isTouch = window.matchMedia('(pointer: coarse)').matches;
document.body.classList.toggle('touch', isTouch); // picks the touch or computer help text
// Phones: start on the window side of Room 1 (just past the bench), facing the back
// wall, so the first view is art (on a narrow portrait screen, facing the windows
// shows nothing but glass)
if (isTouch || window.innerWidth < 700) {
  camera.position.set(roomCX(0), EYE_HEIGHT, -0.6);
  yaw = Math.PI;
}
if (isTouch) {
  $('dpad').classList.add('hidden');
  $('joystick').classList.remove('hidden');
}
{
  const pad = $('joystick'), knob = $('joy-knob');
  let id = null;
  const update = (e) => {
    const r = pad.getBoundingClientRect();
    const R = r.width / 2 - 22; // how far the knob can travel
    let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy);
    if (d > R) { dx *= R / d; dy *= R / d; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    // small dead zone so a resting thumb doesn't drift
    const m = Math.min(d / R, 1), dead = 0.12;
    const k = m < dead ? 0 : (m - dead) / (1 - dead) / (m || 1);
    joy.x = (dx / R) * k;
    joy.y = (-dy / R) * k;
  };
  const end = () => {
    id = null; joy.x = joy.y = 0;
    knob.style.transform = '';
    pad.classList.remove('active');
  };
  pad.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    id = e.pointerId;
    try { pad.setPointerCapture(id); } catch { /* some browsers refuse; moves still arrive */ }
    pad.classList.add('active');
    update(e);
  });
  pad.addEventListener('pointermove', (e) => { if (e.pointerId === id) update(e); });
  pad.addEventListener('pointerup', end);
  pad.addEventListener('pointercancel', end);
  pad.addEventListener('lostpointercapture', end);
}

for (const btn of document.querySelectorAll('#dpad button')) {
  const code = btn.dataset.key;
  const press = (e) => { e.preventDefault(); keys.add(code); btn.classList.add('pressed'); btn.setPointerCapture(e.pointerId); };
  const release = () => { keys.delete(code); btn.classList.remove('pressed'); };
  btn.addEventListener('pointerdown', press);
  btn.addEventListener('pointerup', release);
  btn.addEventListener('pointercancel', release);
  btn.addEventListener('lostpointercapture', release);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
}

const velocity = new THREE.Vector3();
const ACCEL = 28, DAMPING = 9, TURN_SPEED = 1.6;
let bobPhase = 0;
const k = (...codes) => (codes.some((c) => keys.has(c)) ? 1 : 0);

function move(dt) {
  const fwd = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown');
  const strafe = k('KeyD') - k('KeyA');
  const turn = k('ArrowRight') - k('ArrowLeft');
  const boost = k('ShiftLeft', 'ShiftRight') ? 2 : 1;

  // Gliding to a painting? Any walk/turn key cancels it.
  const joyMoving = Math.abs(joy.x) + Math.abs(joy.y) > 0;
  if (fwd || strafe || turn || joyMoving) { flight = null; activePlaque = null; } // walking leaves viewing mode
  if (flight) return updateFlight();

  yaw += turn * TURN_SPEED * dt;

  // yaw grows as you turn right; camera.rotation.y = -yaw
  const forward = new THREE.Vector3(Math.sin(yaw), 0, -Math.cos(yaw));
  const right = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw));
  const wish = forward.multiplyScalar(fwd + joy.y).add(right.multiplyScalar(strafe + joy.x));
  if (wish.lengthSq() > 1) wish.normalize(); // the joystick can ask for less than full speed
  velocity.addScaledVector(wish, ACCEL * boost * dt);
  velocity.multiplyScalar(Math.exp(-DAMPING * dt));

  const p = camera.position;
  const prev = p.clone();
  p.addScaledVector(velocity, dt);

  // Stay inside the rooms / doorways and slide around benches
  const free = isFree;
  if (!free(p.x, p.z)) {
    if (free(prev.x, p.z)) p.x = prev.x;
    else if (free(p.x, prev.z)) p.z = prev.z;
    else { p.x = prev.x; p.z = prev.z; }
    if (!free(p.x, p.z)) velocity.set(0, 0, 0);
  }

  // Gentle head bob while walking
  const speed = Math.hypot(velocity.x, velocity.z);
  bobPhase += speed * dt * 2.2;
  const eyeY = EYE_HEIGHT + Math.sin(bobPhase) * 0.02 * Math.min(speed / 3, 1);
  // eases back up after a (lowered) phone viewing position — but not while still viewing
  if (!activePlaque) p.y += (eyeY - p.y) * Math.min(1, dt * 5);

  camera.rotation.set(-pitch, -yaw, 0);
}

// ── Viewing mode: the clicked painting's plaque grows so it's easy to read ─
let cardFor = null;
function updateViewCard() {
  const art = activePlaque && isCompact() ? activePlaque.userData.view.art : null;
  if (art === cardFor) return;
  cardFor = art;
  $('view-card').classList.toggle('hidden', !art);
  if (!art) return;
  $('view-card').style.bottom = `${window.innerHeight - phoneLayout().cardBottom}px`;
  $('view-card-title').textContent = art.title || 'Untitled';
  $('view-card-byline').textContent = [art.artist || ARTIST, art.year].filter(Boolean).join(', ');
  $('view-card-medium').textContent = art.medium || '';
}

function updatePlaques(dt) {
  updateViewCard();
  const ease = 1 - Math.exp(-8 * dt);
  for (const p of plaques) {
    const target = p === activePlaque && !isCompact() ? PLAQUE_ZOOM : 1;
    const s = THREE.MathUtils.lerp(p.scale.x, target, ease);
    p.scale.set(s, s, 1);
    p.position.x = p.userData.left + (PLAQUE_W * s) / 2;
  }
}


// ── Menu: start screen, info, help, fullscreen ───────────────
document.title = galleryInfo.title;
$('gallery-title').textContent = galleryInfo.title;
$('info-title').textContent = galleryInfo.title;
$('info-artist').textContent = galleryInfo.artist ? `Works by ${galleryInfo.artist}` : '';
$('info-about').textContent = galleryInfo.about || '';
if (galleryInfo.instagram) {
  const handle = galleryInfo.instagram.replace(/^@/, '');
  $('info-instagram').href = `https://www.instagram.com/${encodeURIComponent(handle)}/`;
  $('info-instagram').textContent = `@${handle}`;
  $('info-follow').classList.remove('hidden');
}
$('info-count').textContent = `${artworks.length} works on view` + (N > 1 ? ` across ${N} rooms` : '');

$('enter').addEventListener('click', () => $('overlay').classList.add('hidden'));

// Show painting-loading progress on the start screen (you can still enter any time)
THREE.DefaultLoadingManager.onProgress = (_url, loaded, total) => {
  $('enter').textContent = loaded < total ? `Enter gallery · loading ${loaded}/${total}` : 'Enter gallery';
};

function openPanel(which) {
  $('panel-info').classList.toggle('hidden', which !== 'info');
  $('panel-help').classList.toggle('hidden', which !== 'help');
  $('panel-backdrop').classList.remove('hidden');
  keys.clear();
}
const closePanel = () => $('panel-backdrop').classList.add('hidden');
$('btn-info').addEventListener('click', () => openPanel('info'));
$('btn-help').addEventListener('click', () => openPanel('help'));
$('panel-close').addEventListener('click', closePanel);
$('panel-backdrop').addEventListener('click', (e) => { if (e.target === e.currentTarget) closePanel(); });
window.addEventListener('keydown', (e) => { if (e.code === 'Escape') closePanel(); });

$('btn-fullscreen').addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.();
});
if (!document.documentElement.requestFullscreen) $('btn-fullscreen').classList.add('hidden'); // e.g. iPhone

// ── Loop ─────────────────────────────────────────────────────
renderer.shadowMap.needsUpdate = true; // benches are placed; draw the sun's shadows once

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  move(dt);
  updatePlaques(dt);
  renderer.render(scene, camera);
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Local development only (never in the built site): window.__gallery.goTo(x, z, yaw)
if (import.meta.env.DEV) {
  window.__gallery = {
    goTo(x, z, y = yaw, p = 0) { flight = null; camera.position.set(x, EYE_HEIGHT, z); yaw = y; pitch = p; },
    roomCX,
    camera,
    scene,
    renderer,
  };
}

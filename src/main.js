import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { artworks, room, galleryInfo } from './artworks.js';
import { makePlasterTexture, makeFloorTexture, makeLightPoolTexture, makePlaceholderPainting, makePlaqueTexture, makeSoftShadowTexture } from './textures.js';

const { width: W, depth: D, height: H } = room;
const EYE_HEIGHT = 1.65;
const HANG_HEIGHT = 1.6; // center of each artwork
const WALL_MARGIN = 0.7; // how close you can walk to a wall

// ── Renderer, scene, camera ──────────────────────────────────
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
const maxAniso = renderer.capabilities.getMaxAnisotropy();

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xe9e8e4);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.3;

const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 100);
camera.rotation.order = 'YXZ'; // yaw, then pitch
camera.position.set(0, EYE_HEIGHT, D / 2 - 2.5);

// ── Materials ────────────────────────────────────────────────
// Walls: white plaster. Each wall gets its own copy of the texture so the
// pattern stays the same size (about 3 m per tile) on long and short walls.
const plasterTex = makePlasterTexture();
function makeWallMat(len, height) {
  const map = plasterTex.clone();
  map.repeat.set(len / 3, height / 3);
  map.anisotropy = maxAniso;
  map.needsUpdate = true;
  return new THREE.MeshStandardMaterial({ color: 0xffffff, map, bumpMap: map, bumpScale: 1.2, roughness: 0.92 });
}
const trimMat = new THREE.MeshStandardMaterial({ color: 0xf8f7f3, roughness: 0.9 });
const shadowLineMat = new THREE.MeshStandardMaterial({ color: 0xbdbab2, roughness: 1 });
const brassMat = new THREE.MeshStandardMaterial({ color: 0xb8955e, metalness: 0.4, roughness: 0.45 });

// ── Room shell ───────────────────────────────────────────────
const floorTex = makeFloorTexture();
floorTex.repeat.set(W / 6, D / 6);
floorTex.anisotropy = maxAniso;
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(W, D),
  new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.35 })
);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ color: 0xf7f6f2, roughness: 1 }));
ceiling.rotation.x = Math.PI / 2;
ceiling.position.y = H;
scene.add(ceiling);

// Ceiling beams across the room
for (let i = 1; i < 4; i++) {
  const beam = new THREE.Mesh(new THREE.BoxGeometry(W, 0.4, 0.45), trimMat);
  beam.position.set(0, H - 0.2, -D / 2 + (i * D) / 4);
  scene.add(beam);
}

// Each wall: which way it faces, its length, and whether it holds windows.
// `place(t, o)` → world [x, z] for a point `t` along the wall, `o` out from it.
const walls = [
  { len: W, rotY: 0,            place: (t, o) => [t, -D / 2 + o], windows: true }, // far wall
  { len: D, rotY: -Math.PI / 2, place: (t, o) => [W / 2 - o, t] },                 // right
  { len: W, rotY: Math.PI,      place: (t, o) => [-t, D / 2 - o] },                // behind you at start
  { len: D, rotY: Math.PI / 2,  place: (t, o) => [-W / 2 + o, -t] },               // left
];

function addOnWall(wall, mesh, t, out, y) {
  const [x, z] = wall.place(t, out);
  mesh.position.set(x, y, z);
  mesh.rotation.y = wall.rotY;
  scene.add(mesh);
  return mesh;
}

for (const wall of walls) {
  addOnWall(wall, new THREE.Mesh(new THREE.PlaneGeometry(wall.len, H), makeWallMat(wall.len, H)), 0, 0, H / 2);
  // skirting, a thin dado line, and a cornice line near the top
  addOnWall(wall, new THREE.Mesh(new THREE.BoxGeometry(wall.len, 0.14, 0.03), trimMat), 0, 0.015, 0.07);
  addOnWall(wall, new THREE.Mesh(new THREE.BoxGeometry(wall.len, 0.025, 0.02), shadowLineMat), 0, 0.01, 0.95);
  addOnWall(wall, new THREE.Mesh(new THREE.BoxGeometry(wall.len, 0.06, 0.06), trimMat), 0, 0.03, H - 0.55);
}

function addPilaster(wall, t) {
  addOnWall(wall, new THREE.Mesh(new THREE.BoxGeometry(0.5, H, 0.22), trimMat), t, 0.11, H / 2);
}

// ── Windows + daylight ───────────────────────────────────────
RectAreaLightUniformsLib.init();
const windowWall = walls[0];
const WINDOW_COUNT = 5;
const WIN_W = 1.7, WIN_BOTTOM = 0.5, WIN_TOP = H - 0.75, WIN_H = WIN_TOP - WIN_BOTTOM;
const glassMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
const poolTex = makeLightPoolTexture();
const poolMat = new THREE.MeshBasicMaterial({
  map: poolTex, color: 0xfff3dc, transparent: true, opacity: 0.3,
  blending: THREE.AdditiveBlending, depthWrite: false,
});

const winSpacing = windowWall.len / WINDOW_COUNT;
for (let i = 0; i < WINDOW_COUNT; i++) {
  const t = -windowWall.len / 2 + winSpacing * (i + 0.5);
  const yMid = WIN_BOTTOM + WIN_H / 2;
  // bright glass
  addOnWall(windowWall, new THREE.Mesh(new THREE.PlaneGeometry(WIN_W, WIN_H), glassMat), t, 0.005, yMid);
  // brass frame + mullions
  const bar = (w, h, dx, y) => addOnWall(windowWall, new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.04), brassMat), t + dx, 0.02, y);
  bar(0.05, WIN_H, 0, yMid);
  bar(0.06, WIN_H + 0.06, -WIN_W / 2, yMid);
  bar(0.06, WIN_H + 0.06, WIN_W / 2, yMid);
  for (let k = 0; k <= 4; k++) bar(WIN_W, 0.05, 0, WIN_BOTTOM + (k * WIN_H) / 4);
  // patch of sunlight on the floor in front of it
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(WIN_W * 1.3, 4.5), poolMat);
  pool.rotation.x = -Math.PI / 2;
  const [px, pz] = windowWall.place(t + 0.6, 2.4);
  pool.position.set(px, 0.006, pz);
  scene.add(pool);
  if (i > 0) addPilaster(windowWall, t - winSpacing / 2);
}

// Soft light pouring in from the whole window wall
const windowLight = new THREE.RectAreaLight(0xfff8ee, 0.9, W * 0.85, WIN_H);
windowLight.position.set(0, WIN_BOTTOM + WIN_H / 2, -D / 2 + 0.1);
windowLight.lookAt(0, WIN_BOTTOM + WIN_H / 2, 0);
scene.add(windowLight);

// Sun coming in through the windows (casts the bench shadow)
const sun = new THREE.DirectionalLight(0xfff1dd, 0.9);
sun.position.set(-5, 7, -D / 2 - 4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -W / 2, right: W / 2, top: D / 2, bottom: -D / 2, near: 1, far: 40 });
sun.shadow.bias = -0.0005;
sun.shadow.radius = 4;
scene.add(sun);

// General sky light so nothing goes too dark
scene.add(new THREE.HemisphereLight(0xffffff, 0xd6d2ca, 0.8));

// ── Benches ──────────────────────────────────────────────────
const benchSeatMat = new THREE.MeshStandardMaterial({ color: 0xf5f4f0, roughness: 0.7 });
const benchLegMat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.5 });
const benchBoxes = [];
function addBench(x, z, rotY = 0) {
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
  bench.rotation.y = rotY;
  scene.add(bench);
  const hx = (rotY ? 0.3 : 1.2) + 0.35, hz = (rotY ? 1.2 : 0.3) + 0.35;
  benchBoxes.push(new THREE.Box2(new THREE.Vector2(x - hx, z - hz), new THREE.Vector2(x + hx, z + hz)));
}
addBench(-3.5, 0);
addBench(3.5, 0);

// ── Hanging the artwork ──────────────────────────────────────
// Art goes on every wall except the window wall, split by wall length.
const artWalls = walls.filter((w) => !w.windows);
const totalLen = artWalls.reduce((a, w) => a + w.len, 0);
const perWall = artWalls.map((w) => Math.round((artworks.length * w.len) / totalLen));
let diff = artworks.length - perWall.reduce((a, b) => a + b, 0);
for (let i = 0; diff !== 0; i = (i + 1) % perWall.length) {
  if (diff > 0) { perWall[i]++; diff--; } else if (perWall[i] > 0) { perWall[i]--; diff++; }
}

const textureLoader = new THREE.TextureLoader();
const artMeshes = []; // used for "what am I looking at?" raycasts
const clickables = []; // paintings + plaques you can click to walk up to
const PLAQUE_W = 0.36, PLAQUE_H = 0.27, PLAQUE_D = 0.006, PLAQUE_GAP = 0.2, PLAQUE_Y = 1.35;
const plaqueCoreMat = new THREE.MeshStandardMaterial({ color: 0x1e1e1e, roughness: 0.6 }); // dark edge, like the real thing
const CANVAS_DEPTH = 0.045; // stretched canvas thickness
const CANVAS_STANDOFF = 0.012; // gap between the canvas back and the wall
const canvasEdgeMat = new THREE.MeshStandardMaterial({ color: 0xf7f5ef, roughness: 0.95 });
const canvasShadowTex = makeSoftShadowTexture();
const ARTIST = galleryInfo.artist || '';
// Plaque text is drawn onto a texture, so wait for the web font first (max 3 s)
const fontsReady = Promise.race([
  Promise.all(['700 100px Jost', '400 100px Jost'].map((f) => document.fonts.load(f))),
  new Promise((r) => setTimeout(r, 3000)),
]).catch(() => {});

let artIndex = 0;
artWalls.forEach((wall, w) => {
  const count = perWall[w];
  const spacing = wall.len / Math.max(count, 1);
  for (let k = 0; k < count; k++) {
    const t = -wall.len / 2 + spacing * (k + 0.5);
    // leave room beside each piece for its plaque
    hangArtwork(artworks[artIndex++], wall, t, Math.min(spacing * 0.55, 2.4), 2.0);
    if (k > 0) addPilaster(wall, t - spacing / 2);
  }
});

function hangArtwork(art, wall, t, maxW, maxH) {
  const group = addOnWall(wall, new THREE.Group(), t, 0, HANG_HEIGHT); // group's z=0 is the wall surface

  // Gentle accent spotlight from the ceiling
  const [lx, lz] = wall.place(t, 1.8);
  const spot = new THREE.SpotLight(0xfff4e6, 14, 9, Math.PI / 8, 0.7, 1.5);
  spot.position.set(lx, H - 0.45, lz);
  spot.target = group;
  scene.add(spot);

  const build = (texture, aspect) => {
    let w = maxW, h = w / aspect;
    if (h > maxH) { h = maxH; w = h * aspect; }

    // Shadow on the wall behind the canvas, cast down and to the right by the spotlight.
    // Two layers: a wide soft one, plus a tighter dark one right at the edge.
    const addShadow = (grow, dx, dy, opacity, z) => {
      const s = new THREE.Mesh(
        new THREE.PlaneGeometry(w + grow, h + grow),
        new THREE.MeshBasicMaterial({ map: canvasShadowTex, transparent: true, opacity, depthWrite: false })
      );
      s.position.set(dx, dy, z);
      group.add(s);
    };
    addShadow(0.4, 0.07, -0.16, 0.85, 0.002);  // wide, soft
    addShadow(0.1, 0.03, -0.06, 0.75, 0.003);  // tight contact shadow

    // Gallery-wrapped canvas: a thin box with the painting on the front and plain canvas edges
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = maxAniso;
    const front = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.85 });
    // BoxGeometry faces: +x, -x, +y, -y, +z (front), -z (back)
    const canvas = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, CANVAS_DEPTH),
      [canvasEdgeMat, canvasEdgeMat, canvasEdgeMat, canvasEdgeMat, front, canvasEdgeMat]
    );
    canvas.position.z = CANVAS_STANDOFF + CANVAS_DEPTH / 2;
    canvas.userData.art = art;
    group.add(canvas);
    artMeshes.push(canvas);

    // Brushed-metal plaque to the right, a little below the painting's center
    const plaqueFace = new THREE.MeshStandardMaterial({ color: 0xcfd1d4, metalness: 0.25, roughness: 0.45 });
    fontsReady.then(() => {
      plaqueFace.map = makePlaqueTexture({ ...art, artist: art.artist || ARTIST }, maxAniso);
      plaqueFace.color.set(0xffffff);
      plaqueFace.needsUpdate = true;
    });
    const plaque = new THREE.Mesh(
      new THREE.BoxGeometry(PLAQUE_W, PLAQUE_H, PLAQUE_D),
      [plaqueCoreMat, plaqueCoreMat, plaqueCoreMat, plaqueCoreMat, plaqueFace, plaqueCoreMat]
    );
    plaque.position.set(w / 2 + PLAQUE_GAP + PLAQUE_W / 2, PLAQUE_Y - HANG_HEIGHT, 0.004 + PLAQUE_D / 2);
    plaque.userData.art = art;
    group.add(plaque);

    // What the "click to view" camera needs to frame this piece (plaque included)
    const view = { width: w + 2 * (PLAQUE_GAP + PLAQUE_W), height: h, rotY: wall.rotY, center: canvas };
    canvas.userData.view = plaque.userData.view = view;
    clickables.push(canvas, plaque);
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
    if (e.pointerType === 'mouse') el.style.cursor = pickArt(e) ? 'pointer' : '';
    return;
  }
  const dx = e.clientX - dragging.x, dy = e.clientY - dragging.y;
  dragging.moved += Math.abs(dx) + Math.abs(dy);
  dragging.x = e.clientX;
  dragging.y = e.clientY;
  if (dragging.moved < 6) return; // still might be a click
  flight = null; // dragging takes over from a click-to-view glide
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

let flight = null;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function flyTo(view) {
  const center = view.center.getWorldPosition(new THREE.Vector3());
  // Back off until the painting + plaque fill ~60% of the screen
  const vFov = THREE.MathUtils.degToRad(camera.fov);
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
  const FILL = 0.6;
  const dist = Math.max(
    view.height / FILL / (2 * Math.tan(vFov / 2)),
    view.width / FILL / (2 * Math.tan(hFov / 2)),
    1.5
  );
  const normal = new THREE.Vector3(Math.sin(view.rotY), 0, Math.cos(view.rotY));
  const to = center.clone().addScaledVector(normal, dist);
  to.x = THREE.MathUtils.clamp(to.x, -W / 2 + WALL_MARGIN, W / 2 - WALL_MARGIN);
  to.z = THREE.MathUtils.clamp(to.z, -D / 2 + WALL_MARGIN, D / 2 - WALL_MARGIN);
  to.y = EYE_HEIGHT;

  // Face the wall square-on, turning whichever way is shorter
  const wrap = (a) => ((((a + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
  const toYaw = yaw + wrap(-view.rotY - yaw);
  const toPitch = -Math.atan2(center.y - EYE_HEIGHT, to.distanceTo(new THREE.Vector3(center.x, EYE_HEIGHT, center.z)));

  const travel = camera.position.distanceTo(to);
  flight = {
    from: { pos: camera.position.clone(), yaw, pitch },
    to: { pos: to, yaw: toYaw, pitch: toPitch },
    t: 0,
    start: performance.now(),
    duration: THREE.MathUtils.clamp(0.7 + travel * 0.12, 0.8, 2.2),
  };
  velocity.set(0, 0, 0);
}

function updateFlight() {
  // timed by the clock (not frames), so it always lands on time
  flight.t = Math.min((performance.now() - flight.start) / 1000 / flight.duration, 1);
  const s = easeInOut(flight.t);
  camera.position.lerpVectors(flight.from.pos, flight.to.pos, s);
  yaw = THREE.MathUtils.lerp(flight.from.yaw, flight.to.yaw, s);
  pitch = THREE.MathUtils.lerp(flight.from.pitch, flight.to.pitch, s);
  camera.rotation.set(-pitch, -yaw, 0);
  if (flight.t >= 1) flight = null;
}

// ── Walking: keyboard + on-screen arrows share one set of keys ─
const keys = new Set();
const isTyping = () => document.activeElement?.tagName === 'INPUT';
window.addEventListener('keydown', (e) => { if (!isTyping()) keys.add(e.code); });
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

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
  if (flight && (fwd || strafe || turn)) flight = null;
  if (flight) return updateFlight();

  yaw += turn * TURN_SPEED * dt;

  // yaw grows as you turn right; camera.rotation.y = -yaw
  const forward = new THREE.Vector3(Math.sin(yaw), 0, -Math.cos(yaw));
  const right = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw));
  const wish = forward.multiplyScalar(fwd).add(right.multiplyScalar(strafe));
  if (wish.lengthSq() > 0) wish.normalize();
  velocity.addScaledVector(wish, ACCEL * boost * dt);
  velocity.multiplyScalar(Math.exp(-DAMPING * dt));

  const p = camera.position;
  const prev = p.clone();
  p.addScaledVector(velocity, dt);

  // Stay inside the room
  p.x = THREE.MathUtils.clamp(p.x, -W / 2 + WALL_MARGIN, W / 2 - WALL_MARGIN);
  p.z = THREE.MathUtils.clamp(p.z, -D / 2 + WALL_MARGIN, D / 2 - WALL_MARGIN);

  // Slide around benches instead of walking through them
  const inBench = (x, z) => benchBoxes.some((b) => b.containsPoint(new THREE.Vector2(x, z)));
  if (inBench(p.x, p.z)) {
    if (!inBench(prev.x, p.z)) p.x = prev.x;
    else if (!inBench(p.x, prev.z)) p.z = prev.z;
    else { p.x = prev.x; p.z = prev.z; }
  }

  // Gentle head bob while walking
  const speed = Math.hypot(velocity.x, velocity.z);
  bobPhase += speed * dt * 2.2;
  p.y = EYE_HEIGHT + Math.sin(bobPhase) * 0.02 * Math.min(speed / 3, 1);

  camera.rotation.set(-pitch, -yaw, 0);
}

// ── "What am I looking at?" label ───────────────────────────
const raycaster = new THREE.Raycaster();
raycaster.far = 5;
const center = new THREE.Vector2(0, 0);
const $ = (id) => document.getElementById(id);
let currentArt = null;

function updateLabel() {
  raycaster.setFromCamera(center, camera);
  const hit = raycaster.intersectObjects(artMeshes, false)[0];
  const art = hit ? hit.object.userData.art : null;
  if (art === currentArt) return;
  currentArt = art;
  if (!art) return $('label').classList.add('hidden');
  $('label-title').textContent = art.title || 'Untitled';
  $('label-meta').textContent = [art.medium, art.year].filter(Boolean).join(', ');
  $('label-desc').textContent = art.description || '';
  $('label').classList.remove('hidden');
}

// ── Menu: start screen, info, help, fullscreen ───────────────
document.title = galleryInfo.title;
$('gallery-title').textContent = galleryInfo.title;
$('info-title').textContent = galleryInfo.title;
$('info-artist').textContent = galleryInfo.artist ? `Works by ${galleryInfo.artist}` : '';
$('info-about').textContent = galleryInfo.about || '';
$('info-count').textContent = `${artworks.length} works on view`;

$('enter').addEventListener('click', () => $('overlay').classList.add('hidden'));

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
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  move(dt);
  updateLabel();
  renderer.render(scene, camera);
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

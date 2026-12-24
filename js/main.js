import * as THREE from 'three';

// ---------- Settings ----------
const ROOM = { size: 5, height: 3, wall: 0.15 };
const HALF = ROOM.size / 2;
const DOOR = { minX: 1.45, maxX: 2.35, height: 2.15 };
const PLAYER = { eye: 1.65, radius: 0.25, speed: 1.8 };
const LOOK = { mouse: 0.0022, touch: 0.005, maxPitch: 1.45 };
const STICK_RANGE = 45; // px of knob travel

const container = document.getElementById('game');
const overlay = document.getElementById('overlay');
const statusText = document.getElementById('status');
const startButton = document.getElementById('start');
const touchControls = document.getElementById('touch-controls');

function showError(message) {
  overlay.hidden = false;
  touchControls.hidden = true;
  statusText.textContent = message;
}

// ---------- Renderer and scene ----------
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
} catch (error) {
  showError('WebGL is unavailable. Enable hardware acceleration or try another browser.');
  throw error;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
container.appendChild(renderer.domElement);
const canvas = renderer.domElement;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);

const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 30);
camera.rotation.order = 'YXZ'; // yaw first, then pitch

// ---------- Level building ----------
const colliders = []; // floor-plan rectangles: { minX, maxX, minZ, maxZ }

const material = (color, roughness = 0.9, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

const mats = {
  wall: material(0x5a5d63),
  floor: material(0x35333a),
  ceiling: material(0x46484e),
  burgundy: material(0x4a1622),
  iron: material(0x50545c, 0.5, 0.6),
  mattress: material(0x77736d),
  pillow: material(0x8d8a85),
  wood: material(0x3a2a26),
};

// Adds a box sized w×h×d, centred on (x, y, z).
function box(w, h, d, x, y, z, mat) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

function addCollider(x, z, w, d) {
  colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
}

function buildRoom() {
  const { size, height: h, wall: t } = ROOM;
  const edge = HALF + t / 2;

  box(size, 0.1, size, 0, -0.05, 0, mats.floor);
  box(size, 0.1, size, 0, h + 0.05, 0, mats.ceiling).castShadow = false;

  box(t, h, size + t * 2, -edge, h / 2, 0, mats.wall); // left
  box(t, h, size + t * 2, edge, h / 2, 0, mats.wall);  // right
  box(size, h, t, 0, h / 2, edge, mats.wall);          // back

  // Front wall: two segments and a lintel around the door opening
  const leftW = DOOR.minX + HALF;
  const rightW = HALF - DOOR.maxX;
  const doorW = DOOR.maxX - DOOR.minX;
  const doorX = (DOOR.minX + DOOR.maxX) / 2;
  box(leftW, h, t, -HALF + leftW / 2, h / 2, -edge, mats.wall);
  box(rightW, h, t, HALF - rightW / 2, h / 2, -edge, mats.wall);
  box(doorW, h - DOOR.height, t, doorX, (h + DOOR.height) / 2, -edge, mats.wall);

  // Door frame
  for (const x of [DOOR.minX - 0.04, DOOR.maxX + 0.04]) {
    box(0.08, DOOR.height, 0.04, x, DOOR.height / 2, -HALF + 0.02, mats.burgundy);
  }
  box(doorW + 0.16, 0.08, 0.04, doorX, DOOR.height + 0.04, -HALF + 0.02, mats.burgundy);

  // A short, dim stub of corridor seen through the doorway (not walkable)
  box(doorW, 0.1, t, doorX, -0.05, -edge, mats.floor); // threshold
  box(1.8, 0.1, 0.85, doorX, -0.05, -3.07, mats.floor);
  box(1.8, 2.8, 0.05, doorX, 1.4, -3.5, mats.wall);
}

// Door left ajar. It is hinged on the corridor face of the wall and swings
// outwards, so it never enters the room and needs no collider of its own.
function buildDoor() {
  const width = 0.88, height = 2.12, thick = 0.045;

  const door = new THREE.Group(); // the group's origin is the hinge line
  door.position.set(DOOR.minX + 0.01, 0, -HALF - ROOM.wall);
  door.rotation.y = THREE.MathUtils.degToRad(20);
  scene.add(door);

  const paint = material(0x626a6c, 0.75, 0.15);
  const glass = material(0x07090c, 0.3, 0.2);
  const part = (w, h, d, x, y, z, mat) => door.add(box(w, h, d, x, y, z, mat));

  part(width, height, thick, width / 2, 0.01 + height / 2, thick / 2, paint);
  // Details on the room-facing side
  part(0.26, 0.38, 0.01, width / 2, 1.56, thick + 0.005, mats.iron);   // window frame
  part(0.2, 0.32, 0.01, width / 2, 1.56, thick + 0.012, glass);        // viewing window
  part(width - 0.1, 0.22, 0.008, width / 2, 0.15, thick + 0.004, mats.iron); // kick plate
  part(0.03, 0.03, 0.05, width - 0.09, 1.02, thick + 0.025, mats.iron); // handle stem
  part(0.13, 0.03, 0.025, width - 0.135, 1.02, thick + 0.06, mats.iron); // lever
}

function buildBed() {
  const x = -2.03, z = -0.95, w = 0.9, len = 2.0;

  for (const sx of [-1, 1]) {
    box(0.05, 0.08, len, x + sx * (w / 2 - 0.025), 0.42, z, mats.iron); // side rails
  }
  // Head (towards the front wall) and foot railings
  for (const [endZ, top] of [[z - len / 2 + 0.025, 1.1], [z + len / 2 - 0.025, 0.8]]) {
    for (const sx of [-1, 1]) {
      box(0.05, top, 0.05, x + sx * (w / 2 - 0.025), top / 2, endZ, mats.iron); // posts
    }
    box(w, 0.05, 0.05, x, top, endZ, mats.iron);
    box(w, 0.05, 0.05, x, 0.42, endZ, mats.iron);
    for (let i = -2; i <= 2; i++) {
      box(0.025, top - 0.42, 0.025, x + i * 0.14, (top + 0.42) / 2, endZ, mats.iron);
    }
  }
  box(w - 0.08, 0.14, len - 0.08, x, 0.52, z, mats.mattress);
  box(0.6, 0.1, 0.35, x, 0.64, z - len / 2 + 0.3, mats.pillow);

  addCollider(x, z, w, len);
}

function buildTable() {
  const x = -2.23, z = -2.23, s = 0.45;
  box(s, 0.05, s, x, 0.6, z, mats.wood);
  box(s - 0.06, 0.03, s - 0.06, x, 0.22, z, mats.wood);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box(0.04, 0.58, 0.04, x + sx * 0.19, 0.29, z + sz * 0.19, mats.wood);
    }
  }
  addCollider(x, z, s, s);
}

function buildLights() {
  scene.add(new THREE.HemisphereLight(0x9fb0c8, 0x241418, 1.8));

  const lamp = new THREE.PointLight(0xc4d6ff, 18, 12, 2);
  lamp.position.set(0, 2.7, 0);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(1024, 1024);
  lamp.shadow.bias = -0.002;
  scene.add(lamp);

  const corridor = new THREE.PointLight(0x8a1f38, 3, 3, 2);
  corridor.position.set(1.9, 1.9, -3.05);
  scene.add(corridor);

  const fixture = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.04, 0.15),
    new THREE.MeshBasicMaterial({ color: 0xb8c8e6 })
  );
  fixture.position.set(0, ROOM.height - 0.02, 0);
  scene.add(fixture);
}

// ---------- Player state ----------
const player = { x: 0, z: 1.8, yaw: 0, pitch: -0.1 };
const keys = new Set();
const stick = { id: null, originX: 0, originY: 0, x: 0, y: 0 };
const look = { id: null, x: 0, y: 0 };
let mode = 'paused'; // 'paused' | 'desktop' | 'touch'

const clamp = THREE.MathUtils.clamp;

function turn(dx, dy, sensitivity) {
  player.yaw -= dx * sensitivity;
  player.pitch = clamp(player.pitch - dy * sensitivity, -LOOK.maxPitch, LOOK.maxPitch);
}

function isBlocked(x, z) {
  const limit = HALF - PLAYER.radius;
  if (Math.abs(x) > limit || Math.abs(z) > limit) return true;
  return colliders.some((c) => {
    const dx = x - clamp(x, c.minX, c.maxX);
    const dz = z - clamp(z, c.minZ, c.maxZ);
    return dx * dx + dz * dz < PLAYER.radius ** 2;
  });
}

function update(dt) {
  if (mode === 'paused') return;

  const pressed = (a, b) => (keys.has(a) || keys.has(b) ? 1 : 0);
  let forward = pressed('KeyW', 'ArrowUp') - pressed('KeyS', 'ArrowDown') - stick.y;
  let strafe = pressed('KeyD', 'ArrowRight') - pressed('KeyA', 'ArrowLeft') + stick.x;

  const length = Math.hypot(forward, strafe);
  if (length > 1) { forward /= length; strafe /= length; }

  const sin = Math.sin(player.yaw);
  const cos = Math.cos(player.yaw);
  const step = PLAYER.speed * dt;
  const nextX = player.x + (-sin * forward + cos * strafe) * step;
  const nextZ = player.z + (-cos * forward - sin * strafe) * step;

  // Test each axis separately so the player slides along obstacles
  if (!isBlocked(nextX, player.z)) player.x = nextX;
  if (!isBlocked(player.x, nextZ)) player.z = nextZ;
}

// ---------- Input ----------
const knob = document.getElementById('knob');
const stickBase = document.getElementById('stick');
const moveZone = document.getElementById('move-zone');
const lookZone = document.getElementById('look-zone');

function resetStick() {
  stick.id = null;
  stick.x = stick.y = 0;
  knob.style.transform = '';
}

function resetInput() {
  keys.clear();
  resetStick();
  look.id = null;
}

function setMode(next) {
  mode = next;
  resetInput();
  overlay.hidden = mode !== 'paused';
  touchControls.hidden = mode !== 'touch';
  if (mode === 'paused') {
    statusText.textContent = 'Paused';
    startButton.textContent = 'Resume';
  }
}

function lockFailed() {
  statusText.textContent = 'Mouse capture failed. Wait a second, then click again.';
}

function bindInput() {
  let pointerType = 'mouse';
  startButton.addEventListener('pointerdown', (e) => { pointerType = e.pointerType; });
  startButton.addEventListener('click', () => {
    if (pointerType === 'touch' || pointerType === 'pen') {
      setMode('touch');
    } else if (canvas.requestPointerLock) {
      canvas.requestPointerLock()?.catch?.(lockFailed);
    } else {
      showError('This browser does not support mouse capture.');
    }
  });

  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement === canvas) setMode('desktop');
    else if (mode === 'desktop') setMode('paused');
  });
  document.addEventListener('pointerlockerror', lockFailed);

  document.addEventListener('mousemove', (e) => {
    if (mode !== 'desktop') return;
    // Clamp to suppress the occasional large jump some browsers report
    turn(clamp(e.movementX, -200, 200), clamp(e.movementY, -200, 200), LOOK.mouse);
  });
  window.addEventListener('keydown', (e) => {
    if (mode !== 'desktop') return;
    keys.add(e.code);
    if (e.code.startsWith('Arrow')) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', resetInput);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && mode !== 'paused') {
      if (document.pointerLockElement) document.exitPointerLock();
      setMode('paused');
    }
  });

  // Joystick: the origin is the centre of the visible base
  function moveStick(e) {
    if (e.pointerId !== stick.id) return;
    const dx = e.clientX - stick.originX;
    const dy = e.clientY - stick.originY;
    const scale = Math.min(1, STICK_RANGE / (Math.hypot(dx, dy) || 1));
    stick.x = (dx * scale) / STICK_RANGE;
    stick.y = (dy * scale) / STICK_RANGE;
    knob.style.transform = `translate(${dx * scale}px, ${dy * scale}px)`;
  }
  moveZone.addEventListener('pointerdown', (e) => {
    if (stick.id !== null) return;
    moveZone.setPointerCapture(e.pointerId);
    // A touch on the base uses its centre; elsewhere starts where the thumb lands
    const r = stickBase.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const onBase = Math.hypot(e.clientX - cx, e.clientY - cy) <= r.width / 2;
    stick.id = e.pointerId;
    stick.originX = onBase ? cx : e.clientX;
    stick.originY = onBase ? cy : e.clientY;
    moveStick(e);
  });
  moveZone.addEventListener('pointermove', moveStick);

  lookZone.addEventListener('pointerdown', (e) => {
    if (look.id !== null) return;
    lookZone.setPointerCapture(e.pointerId);
    Object.assign(look, { id: e.pointerId, x: e.clientX, y: e.clientY });
  });
  lookZone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== look.id) return;
    turn(e.clientX - look.x, e.clientY - look.y, LOOK.touch);
    look.x = e.clientX;
    look.y = e.clientY;
  });

  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    moveZone.addEventListener(type, (e) => { if (e.pointerId === stick.id) resetStick(); });
    lookZone.addEventListener(type, (e) => { if (e.pointerId === look.id) look.id = null; });
  }
  document.addEventListener('contextmenu', (e) => e.preventDefault());
}

// ---------- Resize and main loop ----------
function resize() {
  const width = container.clientWidth || window.innerWidth;
  const height = container.clientHeight || window.innerHeight;
  camera.aspect = width / height;
  camera.fov = camera.aspect < 1 ? 80 : 70; // wider view in portrait
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
}

let lastTime = 0;
function frame(time) {
  const dt = Math.min((time - lastTime) / 1000, 0.05); // avoid jumps after stalls
  lastTime = time;
  update(dt);
  camera.position.set(player.x, PLAYER.eye, player.z);
  camera.rotation.set(player.pitch, player.yaw, 0);
  renderer.render(scene, camera);
}

try {
  buildRoom();
  buildDoor();
  buildBed();
  buildTable();
  buildLights();
  bindInput();
  window.addEventListener('resize', resize);
  resize();

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    renderer.setAnimationLoop(null);
    mode = 'paused';
    startButton.disabled = true;
    if (document.pointerLockElement) document.exitPointerLock();
    showError('The graphics context was lost. Reload the page.');
  });

  renderer.setAnimationLoop(frame);
  statusText.textContent = '';
  startButton.disabled = false;
} catch (error) {
  console.error(error);
  showError('The room failed to load. Reload the page, or check the console for details.');
}

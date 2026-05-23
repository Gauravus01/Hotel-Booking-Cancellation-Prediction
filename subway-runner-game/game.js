import * as THREE from 'three';

// ============================================================
//  CONFIG
// ============================================================
const LANES = [-2, 0, 2];
const PLAYER_HEIGHT = 1.6;
const PLAYER_RADIUS = 0.4;

const JUMP_HEIGHT = 2.6;
const JUMP_DURATION = 0.75;
const SLIDE_DURATION = 0.85;

const INITIAL_SPEED = 14;     // world units per second
const MAX_SPEED = 38;
const SPEED_RAMP = 0.45;      // added per second

const CHUNK_LENGTH = 40;
const NUM_CHUNKS = 6;
const RECYCLE_BUFFER = 18;
const LANE_LERP = 14;
const COIN_VALUE = 5;

// ============================================================
//  STATE
// ============================================================
const state = {
  mode: 'idle',           // 'idle' | 'running' | 'over'
  scene: null,
  camera: null,
  renderer: null,
  clock: null,

  player: null,
  playerLane: 1,
  targetX: 0,
  jumpT: 0,               // remaining jump time in seconds
  slideT: 0,

  speed: INITIAL_SPEED,
  distance: 0,
  coins: 0,

  chunks: [],
  nextChunkZ: 0,

  sun: null,
  sunTarget: null,
};

// ============================================================
//  INIT
// ============================================================
function init() {
  state.scene = new THREE.Scene();
  state.scene.background = new THREE.Color(0x9bd9ff);
  state.scene.fog = new THREE.Fog(0x9bd9ff, 45, 110);

  state.camera = new THREE.PerspectiveCamera(
    72,
    window.innerWidth / window.innerHeight,
    0.1,
    200
  );
  state.camera.position.set(0, 4.2, -8);
  state.camera.lookAt(0, 1.3, 5);

  state.renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
  });
  state.renderer.setSize(window.innerWidth, window.innerHeight);
  state.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  state.renderer.shadowMap.enabled = true;
  state.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.getElementById('game-container').appendChild(state.renderer.domElement);

  // Lighting
  state.scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 0.75));

  const sun = new THREE.DirectionalLight(0xffffff, 0.95);
  sun.position.set(10, 25, -8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const d = 22;
  sun.shadow.camera.left = -d;
  sun.shadow.camera.right = d;
  sun.shadow.camera.top = d * 1.5;
  sun.shadow.camera.bottom = -d * 0.5;
  sun.shadow.camera.near = 0.5;
  sun.shadow.camera.far = 80;
  state.scene.add(sun);

  state.sunTarget = new THREE.Object3D();
  state.scene.add(state.sunTarget);
  sun.target = state.sunTarget;
  state.sun = sun;

  buildPlayer();
  buildInitialWorld();
  bindInput();

  state.clock = new THREE.Clock();

  document.getElementById('start-btn').onclick = startRun;
  document.getElementById('restart-btn').onclick = startRun;
  window.addEventListener('resize', onResize);

  loop();
}

// ============================================================
//  PLAYER
// ============================================================
function buildPlayer() {
  const g = new THREE.Group();

  const bodyGeom = new THREE.CapsuleGeometry(
    PLAYER_RADIUS,
    PLAYER_HEIGHT - 2 * PLAYER_RADIUS,
    6,
    14
  );
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xff5533, roughness: 0.55 });
  const body = new THREE.Mesh(bodyGeom, bodyMat);
  body.castShadow = true;
  g.add(body);

  const headGeom = new THREE.SphereGeometry(0.34, 18, 14);
  const headMat = new THREE.MeshStandardMaterial({ color: 0xffd6b8, roughness: 0.65 });
  const head = new THREE.Mesh(headGeom, headMat);
  head.position.y = PLAYER_HEIGHT / 2 + 0.18;
  head.castShadow = true;
  g.add(head);

  // Cap
  const capMat = new THREE.MeshStandardMaterial({ color: 0x222244, roughness: 0.5 });
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.18, 16), capMat);
  cap.position.y = head.position.y + 0.32;
  cap.castShadow = true;
  g.add(cap);

  // Visor
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.05, 0.4), capMat);
  visor.position.set(0, head.position.y + 0.22, 0.3);
  g.add(visor);

  g.position.set(0, PLAYER_HEIGHT / 2, 0);
  state.player = g;
  state.scene.add(g);
}

// ============================================================
//  WORLD / CHUNKS
// ============================================================
function buildInitialWorld() {
  state.nextChunkZ = -CHUNK_LENGTH; // first chunk slightly behind player
  for (let i = 0; i < NUM_CHUNKS; i++) {
    spawnChunk(i === 0); // first chunk is safe
  }
}

function spawnChunk(safe = false) {
  const zStart = state.nextChunkZ;
  state.nextChunkZ += CHUNK_LENGTH;

  const group = new THREE.Group();
  group.position.z = zStart;
  state.scene.add(group);

  // Ground
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x3a3f4b, roughness: 0.95 });
  const ground = new THREE.Mesh(new THREE.BoxGeometry(8, 0.5, CHUNK_LENGTH), groundMat);
  ground.position.set(0, -0.25, CHUNK_LENGTH / 2);
  ground.receiveShadow = true;
  group.add(ground);

  // Lane lines (dashed)
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const lx of [-1, 1]) {
    for (let i = 0; i < 10; i++) {
      const seg = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 2), lineMat);
      seg.rotation.x = -Math.PI / 2;
      seg.position.set(lx, 0.01, i * 4 + 1);
      group.add(seg);
    }
  }

  // Side curbs
  const curbMat = new THREE.MeshStandardMaterial({ color: 0x666b78, roughness: 0.8 });
  for (const cx of [-4.2, 4.2]) {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, CHUNK_LENGTH), curbMat);
    curb.position.set(cx, 0.25, CHUNK_LENGTH / 2);
    curb.receiveShadow = true;
    group.add(curb);
  }

  // Side decorations
  for (let i = 0; i < 7; i++) {
    const z = Math.random() * CHUNK_LENGTH;
    if (Math.random() > 0.25) addBuilding(group, -6 - Math.random() * 6, z);
    if (Math.random() > 0.25) addBuilding(group, 6 + Math.random() * 6, z);
  }

  const chunk = { group, zStart, obstacles: [], coins: [] };
  if (!safe) populateChunk(chunk);
  state.chunks.push(chunk);
}

function addBuilding(group, x, z) {
  const w = 2 + Math.random() * 3;
  const h = 4 + Math.random() * 12;
  const d = 2 + Math.random() * 3;
  const colors = [0xc46e4a, 0x8a9bb4, 0x6c7d8e, 0xb8a06a, 0x9b6b6b, 0x556b8a];
  const mat = new THREE.MeshStandardMaterial({
    color: colors[Math.floor(Math.random() * colors.length)],
    roughness: 0.92,
  });
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  b.position.set(x, h / 2, z);
  b.castShadow = true;
  b.receiveShadow = true;
  group.add(b);

  // Window strip suggestion
  if (h > 6 && Math.random() > 0.4) {
    const winMat = new THREE.MeshBasicMaterial({
      color: 0xffeeaa,
      opacity: 0.45,
      transparent: true,
    });
    const win = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.7, h * 0.7), winMat);
    const facingPlayer = x > 0 ? -1 : 1;
    win.position.set(x - facingPlayer * (d / 2 + 0.01), h * 0.5, z);
    win.rotation.y = facingPlayer * Math.PI / 2;
    group.add(win);
  }
}

function populateChunk(chunk) {
  const slots = 5;
  const slotZ = CHUNK_LENGTH / slots;

  for (let s = 0; s < slots; s++) {
    const baseZ = s * slotZ + slotZ * 0.5;

    // Decide obstacle count for this slot, ensuring at least one lane stays open
    const occupy = [false, false, false];
    const obstacleCount = Math.random() < 0.55 ? (Math.random() < 0.5 ? 1 : 2) : 0;

    for (let i = 0; i < obstacleCount; i++) {
      const free = [];
      for (let l = 0; l < 3; l++) if (!occupy[l]) free.push(l);
      if (free.length <= 1) break; // always keep one lane open

      const lane = free[Math.floor(Math.random() * free.length)];
      occupy[lane] = true;

      const r = Math.random();
      let type;
      if (r < 0.4) type = 'low';
      else if (r < 0.75) type = 'high';
      else type = 'full';

      const obs = makeObstacle(type, lane, baseZ);
      chunk.group.add(obs.mesh);
      chunk.obstacles.push(obs);
    }

    // Coins in any lane that's free this slot
    if (Math.random() < 0.55) {
      const free = [];
      for (let l = 0; l < 3; l++) if (!occupy[l]) free.push(l);
      if (free.length > 0) {
        const lane = free[Math.floor(Math.random() * free.length)];
        const arc = Math.random() < 0.3;
        for (let c = 0; c < 5; c++) {
          const cz = baseZ - 2 + c * 1;
          const cy = arc ? 0.6 + 1.4 * Math.sin((c / 4) * Math.PI) : 1;
          const coin = makeCoin(lane, cz, cy);
          chunk.group.add(coin.mesh);
          chunk.coins.push(coin);
        }
      }
    }
  }
}

function makeObstacle(type, lane, z) {
  const x = LANES[lane];
  let mesh;

  if (type === 'low') {
    // Jump over
    const mat = new THREE.MeshStandardMaterial({ color: 0xff8833, roughness: 0.5 });
    mesh = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.6, 0.6), mat);
    mesh.position.set(x, 0.3, z);

    // Hazard stripes
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0x222222 });
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.21, 0.08, 0.61), stripeMat);
    stripe.position.y = 0.08;
    mesh.add(stripe);
    const stripe2 = stripe.clone();
    stripe2.position.y = -0.12;
    mesh.add(stripe2);
  } else if (type === 'high') {
    // Slide under
    const mat = new THREE.MeshStandardMaterial({ color: 0xcc3344, roughness: 0.4 });
    mesh = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.4, 0.5), mat);
    mesh.position.set(x, 1.7, z);

    // Support poles
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x444444 });
    const pole = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.7, 0.15), poleMat);
    pole.position.set(-0.6, -0.85, 0);
    mesh.add(pole);
    const pole2 = pole.clone();
    pole2.position.x = 0.6;
    mesh.add(pole2);
  } else {
    // Full block - must lane change (small train car)
    const mat = new THREE.MeshStandardMaterial({
      color: 0x4477aa,
      roughness: 0.4,
      metalness: 0.3,
    });
    mesh = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.2, 4), mat);
    mesh.position.set(x, 1.1, z);

    // Window strip
    const winMat = new THREE.MeshStandardMaterial({
      color: 0x223344,
      emissive: 0x112233,
    });
    const win = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.5, 3), winMat);
    win.position.y = 0.4;
    mesh.add(win);
  }

  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return { mesh, type, lane, z, hit: false };
}

function makeCoin(lane, z, y = 1) {
  const geom = new THREE.TorusGeometry(0.28, 0.1, 10, 18);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffd84a,
    metalness: 0.6,
    roughness: 0.3,
    emissive: 0x553300,
  });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.set(LANES[lane], y, z);
  mesh.rotation.y = Math.PI / 2;
  mesh.castShadow = true;
  return { mesh, lane, z, y, collected: false };
}

// ============================================================
//  INPUT
// ============================================================
function bindInput() {
  window.addEventListener('keydown', (e) => {
    if (state.mode !== 'running') return;
    switch (e.code) {
      case 'ArrowLeft':
      case 'KeyA':
        switchLane(-1);
        e.preventDefault();
        break;
      case 'ArrowRight':
      case 'KeyD':
        switchLane(1);
        e.preventDefault();
        break;
      case 'ArrowUp':
      case 'KeyW':
      case 'Space':
        startJump();
        e.preventDefault();
        break;
      case 'ArrowDown':
      case 'KeyS':
        startSlide();
        e.preventDefault();
        break;
    }
  });

  // Touch
  let tStart = null;
  const SWIPE_MIN = 30;
  const canvas = state.renderer.domElement;

  canvas.addEventListener('touchstart', (e) => {
    tStart = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      t: performance.now(),
    };
  }, { passive: true });

  canvas.addEventListener('touchend', (e) => {
    if (!tStart || state.mode !== 'running') {
      tStart = null;
      return;
    }
    const dx = e.changedTouches[0].clientX - tStart.x;
    const dy = e.changedTouches[0].clientY - tStart.y;
    const adx = Math.abs(dx);
    const ady = Math.abs(dy);

    if (Math.max(adx, ady) < SWIPE_MIN) {
      // Tap = jump
      startJump();
    } else if (adx > ady) {
      switchLane(dx > 0 ? 1 : -1);
    } else {
      if (dy < 0) startJump();
      else startSlide();
    }
    tStart = null;
  }, { passive: true });
}

function switchLane(dir) {
  const next = Math.max(0, Math.min(2, state.playerLane + dir));
  if (next !== state.playerLane) {
    state.playerLane = next;
    state.targetX = LANES[next];
  }
}

function startJump() {
  if (state.jumpT > 0 || state.slideT > 0) return;
  state.jumpT = JUMP_DURATION;
}

function startSlide() {
  if (state.slideT > 0 || state.jumpT > 0) return;
  state.slideT = SLIDE_DURATION;
}

// ============================================================
//  GAME FLOW
// ============================================================
function startRun() {
  document.getElementById('start-screen').classList.add('hidden');
  document.getElementById('gameover-screen').classList.add('hidden');

  state.mode = 'running';
  state.speed = INITIAL_SPEED;
  state.distance = 0;
  state.coins = 0;
  state.playerLane = 1;
  state.targetX = 0;
  state.jumpT = 0;
  state.slideT = 0;
  state.player.position.set(0, PLAYER_HEIGHT / 2, 0);
  state.player.scale.set(1, 1, 1);

  // Wipe and rebuild world
  for (const c of state.chunks) state.scene.remove(c.group);
  state.chunks = [];
  buildInitialWorld();

  updateHUD();
}

function endRun() {
  if (state.mode !== 'running') return;
  state.mode = 'over';
  const score = Math.floor(state.distance + state.coins * COIN_VALUE);
  document.getElementById('final-score').textContent = score;
  document.getElementById('final-coins').textContent = state.coins;
  document.getElementById('final-distance').textContent = Math.floor(state.distance);
  document.getElementById('gameover-screen').classList.remove('hidden');
}

// ============================================================
//  MAIN LOOP
// ============================================================
function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(state.clock.getDelta(), 0.05);

  if (state.mode === 'running') {
    update(dt);
  } else {
    // Idle / game-over: gentle camera drift over the scene
    const t = performance.now() * 0.0002;
    state.camera.position.x = Math.sin(t) * 2;
    state.camera.position.y = 4.2;
    state.camera.position.z = -8;
    state.camera.lookAt(0, 1.3, 5);

    // Spin coins for visual life
    for (const chunk of state.chunks) {
      for (const c of chunk.coins) {
        if (!c.collected) c.mesh.rotation.x += dt * 2;
      }
    }
  }

  state.renderer.render(state.scene, state.camera);
}

function update(dt) {
  // Speed ramp
  state.speed = Math.min(MAX_SPEED, state.speed + SPEED_RAMP * dt);

  // Move player forward
  state.player.position.z += state.speed * dt;
  state.distance += state.speed * dt;

  // Lane lerp
  const dx = state.targetX - state.player.position.x;
  state.player.position.x += dx * Math.min(1, LANE_LERP * dt);

  // Jump arc (parabolic)
  if (state.jumpT > 0) {
    const elapsed = JUMP_DURATION - state.jumpT;
    const t = elapsed / JUMP_DURATION; // 0..1
    const y = 4 * JUMP_HEIGHT * t * (1 - t);
    state.player.position.y = PLAYER_HEIGHT / 2 + y;
    state.jumpT -= dt;
    if (state.jumpT <= 0) {
      state.jumpT = 0;
      state.player.position.y = PLAYER_HEIGHT / 2;
    }
  }

  // Slide
  if (state.slideT > 0) {
    state.player.scale.y = 0.5;
    state.player.position.y = (PLAYER_HEIGHT / 2) * 0.5;
    state.slideT -= dt;
    if (state.slideT <= 0) {
      state.slideT = 0;
      state.player.scale.y = 1;
      state.player.position.y = PLAYER_HEIGHT / 2;
    }
  }

  // Camera follow
  const px = state.player.position.x;
  const pz = state.player.position.z;
  state.camera.position.x += (px * 0.4 - state.camera.position.x) * Math.min(1, 5 * dt);
  state.camera.position.y = 4.2;
  state.camera.position.z = pz - 8;
  state.camera.lookAt(px * 0.4, 1.3, pz + 5);

  // Sun follow (so shadow camera stays around player)
  state.sunTarget.position.set(px, 0, pz);
  state.sun.position.set(px + 10, 25, pz - 8);

  // Animate coins
  for (const chunk of state.chunks) {
    for (const c of chunk.coins) {
      if (!c.collected) c.mesh.rotation.x += dt * 4;
    }
  }

  // Recycle chunks behind player
  while (
    state.chunks.length &&
    state.chunks[0].zStart + CHUNK_LENGTH < pz - RECYCLE_BUFFER
  ) {
    const c = state.chunks.shift();
    state.scene.remove(c.group);
    spawnChunk(false);
  }

  checkCollisions();
  updateHUD();
}

// ============================================================
//  COLLISIONS (lane-based, simpler than full AABB)
// ============================================================
function checkCollisions() {
  const pz = state.player.position.z;
  const py = state.player.position.y;
  const lane = state.playerLane;
  const isJumping = state.jumpT > 0;
  const isSliding = state.slideT > 0;

  for (const chunk of state.chunks) {
    for (const obs of chunk.obstacles) {
      if (obs.hit) continue;
      const ozWorld = chunk.zStart + obs.z;
      if (Math.abs(ozWorld - pz) < 0.9 && obs.lane === lane) {
        let dead = false;
        if (obs.type === 'low') {
          // Need to be high enough off the ground - jumping through the obstacle's vertical extent
          if (py < 1.4) dead = true;
        } else if (obs.type === 'high') {
          if (!isSliding) dead = true;
        } else {
          dead = true;
        }
        if (dead) {
          obs.hit = true;
          endRun();
          return;
        }
      }
    }

    for (const c of chunk.coins) {
      if (c.collected) continue;
      const czWorld = chunk.zStart + c.z;
      if (Math.abs(czWorld - pz) < 0.6 && c.lane === lane) {
        const dy = Math.abs(py - c.y);
        if (dy < 1.0) {
          c.collected = true;
          c.mesh.visible = false;
          state.coins++;
        }
      }
    }
  }
}

function updateHUD() {
  const score = Math.floor(state.distance + state.coins * COIN_VALUE);
  document.getElementById('score').textContent = `SCORE: ${score}`;
  document.getElementById('coins').textContent = `COINS: ${state.coins}`;
}

function onResize() {
  state.camera.aspect = window.innerWidth / window.innerHeight;
  state.camera.updateProjectionMatrix();
  state.renderer.setSize(window.innerWidth, window.innerHeight);
}

// Boot
init();

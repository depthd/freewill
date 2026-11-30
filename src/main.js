import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildCourtyard, TILES_PER_SIDE, WALK_LIMIT, COURT_SIZE } from './courtyard.js';
import { buildLandscape } from './landscape.js';
import './style.css';

const byId = id => document.getElementById(id);
const viewer = byId('viewer');
const host = byId('canvas-host');
const intro = byId('intro');
const overviewButton = byId('overview');
const walkButton = byId('walk');
const status = byId('status');
const help = byId('instructions');
const fullscreen = byId('fullscreen');

byId('help').addEventListener('click', () => help.showModal());
byId('close-help').addEventListener('click', () => help.close());
fullscreen.hidden = !document.fullscreenEnabled;
fullscreen.addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch (error) {
    console.warn('Fullscreen is unavailable', error);
  }
});
document.addEventListener('fullscreenchange', () => {
  const title = document.fullscreenElement ? 'Выйти из полноэкранного режима' : 'На весь экран';
  fullscreen.title = title;
  fullscreen.setAttribute('aria-label', title);
  fullscreen.querySelector('use').setAttribute('href', document.fullscreenElement ? '#i-shrink' : '#i-expand');
});

const movementKeys = new Set([
  'KeyW', 'ArrowUp', 'KeyA', 'ArrowLeft', 'KeyS', 'ArrowDown', 'KeyD', 'ArrowRight',
]);
const touchControls = byId('touch-controls');
const crosshair = byId('crosshair');
const player = new THREE.Vector3();
const direction = new THREE.Vector3();
const eyeHeight = 1.65;
const lookOrder = 'YXZ';
const mapCanvas = byId('map');
const mapInterior = 122;
const map = mapCanvas.getContext('2d');

const mapBase = document.createElement('canvas');
mapBase.width = mapBase.height = mapCanvas.width;

function drawMapBase() {
  const map = mapBase.getContext('2d');
  const size = mapCanvas.width;
  const inner = mapInterior;
  const margin = (size - inner) / 2;
  map.clearRect(0, 0, size, size);
  map.fillStyle = '#d9c691';
  map.font = '800 15px Manrope, sans-serif';
  map.textAlign = 'center';
  map.fillText('С', size / 2, 24);

  const tile = inner / TILES_PER_SIDE;
  for (let z = 0; z < TILES_PER_SIDE; z++) {
    for (let x = 0; x < TILES_PER_SIDE; x++) {
      map.fillStyle = (z + x) % 2 ? '#a59f8043' : '#a59f8028';
      map.fillRect(margin + x * tile, margin + z * tile, tile - .5, tile - .5);
    }
  }
  map.strokeStyle = '#e2cb94a9';
  map.lineWidth = 2;
  map.strokeRect(margin, margin, inner, inner);
  map.fillStyle = '#d4c398';
  for (let i = 0; i <= 3; i++) {
    const post = margin + i * inner / 3;
    for (const edge of [margin, margin + inner]) {
      map.fillRect(post - 3, edge - 3, 6, 6);
      map.fillRect(edge - 3, post - 3, 6, 6);
    }
  }
}

drawMapBase();
document.fonts.ready.then(drawMapBase);

function drawMap(position, yaw, walking) {
  const size = mapCanvas.width;
  map.clearRect(0, 0, size, size);
  map.drawImage(mapBase, 0, 0);
  const scale = mapInterior / COURT_SIZE;
  const radius = Math.max(Math.abs(position.x), Math.abs(position.z));
  const compression = walking ? 1 : Math.min(1, (COURT_SIZE / 2 + 1.5) / Math.max(radius, .1));
  map.save();
  map.translate(size / 2 + position.x * scale * compression, size / 2 + position.z * scale * compression);
  map.rotate(-yaw);
  map.beginPath();
  map.moveTo(0, -9);
  map.lineTo(6, 6);
  map.lineTo(0, 3.2);
  map.lineTo(-6, 6);
  map.closePath();
  map.fillStyle = '#fff0bc';
  map.strokeStyle = '#282b1e';
  map.stroke();
  map.fill();
  map.restore();
}

async function startScene() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.65));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  const canvas = renderer.domElement;
  host.append(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(46, 1, .055, 400);
  const orbit = new OrbitControls(camera, canvas);
  orbit.enablePan = false;
  orbit.enableDamping = true;
  orbit.dampingFactor = .09;
  orbit.minDistance = 13;
  orbit.maxDistance = 58;
  orbit.minPolarAngle = .34;
  orbit.maxPolarAngle = 1.45;

  const loader = new THREE.TextureLoader();
  const [stoneColor, stoneNormal] = await Promise.all([
    loader.loadAsync(import.meta.env.BASE_URL + 'assets/stone-color.webp'),
    loader.loadAsync(import.meta.env.BASE_URL + 'assets/stone-normal.webp'),
  ]);
  stoneColor.colorSpace = THREE.SRGBColorSpace;
  for (const texture of [stoneColor, stoneNormal]) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  buildLandscape(scene, renderer);
  buildCourtyard(scene, stoneColor, stoneNormal);

  const pressed = new Set();
  const touchKeys = new Map();
  let walking = false;
  let needsRender = true;
  let yaw = 0;
  let pitch = 0;
  let drag = null;

  function resize() {
    const { clientWidth: width, clientHeight: height } = host;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.clearViewOffset();
    if (!walking) {
      const narrow = width < 650;
      camera.setViewOffset(width, height, -width * (narrow ? .015 : .112), -height * (narrow ? .174 : .074), width, height);
      camera.fov = narrow ? Math.max(55, THREE.MathUtils.radToDeg(2 * Math.atan(0.42 / camera.aspect))) : 46;
    } else {
      camera.fov = width < 650 ? 72 : 65;
    }
    camera.updateProjectionMatrix();
    needsRender = true;
  }

  function updateLook() {
    camera.rotation.set(pitch, yaw, 0, lookOrder);
    needsRender = true;
  }

  function reset() {
    if (walking) {
      player.set(-.35, eyeHeight, 5.85);
      yaw = -.16;
      pitch = -.15;
      camera.position.copy(player);
      updateLook();
    } else {
      orbit.enableDamping = false;
      orbit.update();
      camera.position.set(17, 13.2, 20.7);
      orbit.target.set(0, .28, 0);
      orbit.update();
      orbit.enableDamping = true;
    }
    needsRender = true;
  }

  function setMode(nextWalking) {
    if (nextWalking === walking) return;
    walking = nextWalking;
    orbit.enabled = !walking;
    if (!walking && document.pointerLockElement === canvas) document.exitPointerLock();
    pressed.clear();
    touchKeys.clear();
    drag = null;
    viewer.classList.toggle('is-walking', walking);
    intro.hidden = walking;
    overviewButton.setAttribute('aria-pressed', String(!walking));
    walkButton.setAttribute('aria-pressed', String(walking));
    byId('overview-hints').hidden = walking;
    byId('walk-hints').hidden = !walking;
    crosshair.hidden = !walking;
    touchControls.hidden = !walking;
    status.textContent = walking ? 'Прогулка от первого лица' : 'Сцена готова';
    resize();
    reset();
  }

  function look(dx, dy) {
    yaw -= dx * .0031;
    pitch = THREE.MathUtils.clamp(pitch - dy * .0031, -1.35, 1.35);
    updateLook();
  }

  overviewButton.addEventListener('click', () => setMode(false));
  walkButton.addEventListener('click', () => setMode(true));
  byId('start').addEventListener('click', () => {
    setMode(true);
    walkButton.focus({ preventScroll: true });
  });
  byId('reset').addEventListener('click', reset);

  canvas.addEventListener('pointerdown', event => {
    if (!walking || event.button !== 0 || drag || document.pointerLockElement === canvas) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, distance: 0 };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (!walking || drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    drag.distance += Math.hypot(dx, dy);
    look(dx, dy);
  });
  canvas.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId) return;
    const wantsLock = event.pointerType === 'mouse' && drag.distance < 5;
    drag = null;
    if (wantsLock) {
      // Drag-to-look stays available if the browser blocks pointer lock.
      try {
        canvas.requestPointerLock?.()?.catch(() => {});
      } catch {
        // Some embeds disallow pointer lock synchronously.
      }
    }
  });
  canvas.addEventListener('lostpointercapture', event => {
    if (drag?.id === event.pointerId) drag = null;
  });
  document.addEventListener('mousemove', event => {
    if (walking && document.pointerLockElement === canvas) look(event.movementX, event.movementY);
  });

  window.addEventListener('keydown', event => {
    if (!walking || help.open || event.altKey || event.ctrlKey || event.metaKey || !movementKeys.has(event.code)) return;
    event.preventDefault();
    pressed.add(event.code);
  });
  window.addEventListener('keyup', event => pressed.delete(event.code));
  window.addEventListener('blur', () => {
    pressed.clear();
    touchKeys.clear();
  });
  byId('help').addEventListener('click', () => {
    pressed.clear();
    touchKeys.clear();
  });
  for (const button of touchControls.querySelectorAll('button')) {
    button.addEventListener('pointerdown', event => {
      button.setPointerCapture(event.pointerId);
      touchKeys.set(event.pointerId, button.dataset.key);
    });
    button.addEventListener('lostpointercapture', event => touchKeys.delete(event.pointerId));
  }

  new ResizeObserver(resize).observe(host);
  resize();
  reset();

  function walk(dt, time) {
    const activeTouches = Array.from(touchKeys.values());
    function down(key, arrow) {
      return pressed.has(key) || pressed.has(arrow) || activeTouches.includes(key);
    }
    const ahead = Number(down('KeyW', 'ArrowUp')) - Number(down('KeyS', 'ArrowDown'));
    const strafe = Number(down('KeyD', 'ArrowRight')) - Number(down('KeyA', 'ArrowLeft'));
    if (ahead || strafe) {
      const step = 3.4 * dt / Math.hypot(ahead, strafe);
      const sin = Math.sin(yaw);
      const cos = Math.cos(yaw);
      player.x = THREE.MathUtils.clamp(player.x + (strafe * cos - ahead * sin) * step, -WALK_LIMIT, WALK_LIMIT);
      player.z = THREE.MathUtils.clamp(player.z + (-ahead * cos - strafe * sin) * step, -WALK_LIMIT, WALK_LIMIT);
      player.y = eyeHeight + Math.sin(time * .012) * .023;
      camera.position.copy(player);
      needsRender = true;
    } else if (player.y !== eyeHeight) {
      player.y = eyeHeight;
      camera.position.copy(player);
      needsRender = true;
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      pressed.clear();
      touchKeys.clear();
    }
  });

  let previousTime = performance.now();
  function frame(time) {
    const dt = Math.min((time - previousTime) / 1000, .10);
    previousTime = time;
    if (walking) walk(dt, time);
    else if (orbit.update()) needsRender = true;
    if (needsRender) {
      renderer.render(scene, camera);
      camera.getWorldDirection(direction);
      drawMap(camera.position, Math.atan2(-direction.x, -direction.z), walking);
      needsRender = false;
    }
  }

  frame(previousTime);
  renderer.setAnimationLoop(frame);
  status.textContent = 'Сцена готова';
}

startScene().catch(error => {
  console.error(error);
  byId('error').hidden = false;
  status.textContent = 'Сцена недоступна';
  status.parentElement.classList.add('has-error');
  for (const id of ['start', 'walk', 'overview', 'reset']) byId(id).disabled = true;
});

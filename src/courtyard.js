import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const COURT_SIZE = 16;
export const TILES_PER_SIDE = 20;
export const WALK_LIMIT = COURT_SIZE / 2 - 0.62;

export function makeRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function stoneUVs(geometry) {
  const { position, normal, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const nx = Math.abs(normal.getX(i));
    const ny = Math.abs(normal.getY(i));
    const nz = Math.abs(normal.getZ(i));
    const u = nx > ny && nx > nz ? z : x;
    const v = ny >= nx && ny >= nz ? z : y;
    uv.setXY(i, u * 0.57 + .39, v * 0.57 + .24);
  }
  return geometry;
}

function block(width, height, depth, bevel) {
  return new RoundedBoxGeometry(width, height, depth, 1, bevel);
}

function arc(shape, x, y, radius, from, to, start = false) {
  const steps = Math.max(2, Math.ceil(Math.abs(to - from) * 8));
  for (let i = 0; i <= steps; i++) {
    const angle = THREE.MathUtils.lerp(from, to, i / steps);
    const px = x + radius * Math.cos(angle);
    const py = y + radius * Math.sin(angle);
    if (i === 0 && start) shape.moveTo(px, py);
    else shape.lineTo(px, py);
  }
}

export function buildCourtyard(scene, colorMap, normalMap) {
  const random = makeRandom(602);
  const stone = new THREE.MeshStandardMaterial({
    color: 0xfff9ef, map: colorMap, normalMap,
    normalScale: new THREE.Vector2(.31, .31), roughness: .93,
  });
  const trim = stone.clone();
  trim.color.setHex(0xfff9ec);
  const foundation = stone.clone();
  foundation.color.setHex(0xa8987e);
  const accent = stone.clone();
  accent.color.setHex(0xe8dbc7);
  const joints = new THREE.MeshStandardMaterial({ color: 0x7d745f, roughness: 1 });
  const batches = new Map();

  function add(geometry, material, x, y, z, angle = 0) {
    stoneUVs(geometry);
    geometry.translate(x, y, z).rotateY(angle);
    if (!batches.has(material)) batches.set(material, []);
    batches.get(material).push(geometry);
  }

  add(block(16.95, .18, 16.95, .045), foundation, 0, -.50, 0);
  add(block(16.66, .32, 16.66, .038), stone, 0, -.30, 0);
  add(block(16.82, .11, 16.82, .025), trim, 0, -.13, 0);
  add(block(16, .055, 16, .008), joints, 0, -.081, 0);

  const tileSize = COURT_SIZE / TILES_PER_SIDE;
  const tile = block(tileSize - .018, .075, tileSize - .018, .022);
  const tiles = new THREE.InstancedMesh(tile, stone, TILES_PER_SIDE ** 2);
  tiles.receiveShadow = true;
  const place = new THREE.Object3D();
  const color = new THREE.Color();
  for (let row = 0; row < TILES_PER_SIDE; row++) {
    for (let col = 0; col < TILES_PER_SIDE; col++) {
      const index = row * TILES_PER_SIDE + col;
      place.position.set((col + .5) * tileSize - 8, -.037, (row + .5) * tileSize - 8);
      place.rotation.y = Math.floor(random() * 4) * Math.PI / 2;
      place.updateMatrix();
      tiles.setMatrixAt(index, place.matrix);
      const border = row === 0 || col === 0 || row === TILES_PER_SIDE - 1 || col === TILES_PER_SIDE - 1;
      color.setHex(border ? 0xbfb09b : (row + col) % 2 ? 0xf5eee4 : 0xbebbb7);
      color.multiplyScalar(.87 + .19 * random());
      tiles.setColorAt(index, color);
    }
  }
  scene.add(tiles);

  const section = COURT_SIZE / 3;
  const openingRadius = .61;
  const spring = 1.02;
  const openings = [-1.52, 0, 1.52].map(offset => section / 2 + offset);
  const archProfile = new THREE.Shape();
  archProfile.moveTo(0, spring);
  for (const center of openings) arc(archProfile, center, spring, openingRadius, Math.PI, 0);
  archProfile.lineTo(section, spring);
  archProfile.lineTo(section, 1.78);
  archProfile.lineTo(0, 1.78);
  archProfile.closePath();

  const archGeometry = new THREE.ExtrudeGeometry(archProfile, {
    depth: .30, bevelEnabled: true, bevelSize: .012, bevelThickness: .012, bevelSegments: 1,
  });

  const ringParts = [];
  for (const center of openings) {
    for (let segment = 0; segment < 9; segment++) {
      const start = segment * Math.PI / 9 + .008;
      const end = (segment + 1) * Math.PI / 9 - .008;
      const band = new THREE.Shape();
      arc(band, center, spring, openingRadius + .078, start, end, true);
      arc(band, center, spring, openingRadius + .018, end, start);
      band.closePath();
      const geometry = new THREE.ExtrudeGeometry(band, { depth: .023, bevelEnabled: false });
      ringParts.push({ geometry, material: segment % 4 === 1 ? accent : trim });
    }
  }

  const supports = [];
  let previous = 0;
  for (const center of openings) {
    supports.push([previous, center - openingRadius]);
    previous = center + openingRadius;
  }
  supports.push([previous, section]);

  for (let side = 0; side < 4; side++) {
    const angle = side * Math.PI / 2;
    const piece = (w, h, d, r, material, x, y) => add(block(w, h, d, r), material, x, y, 8, angle);
    for (let bay = 0; bay < 3; bay++) {
      const x = -8 + bay * section;
      const middle = x + section / 2;
      piece(section - .01, .235, .53, .028, stone, middle, .1175);
      piece(section - .01, .06, .48, .016, trim, middle, .248);
      piece(section - .008, .155, .51, .024, trim, middle, 1.80);
      piece(section - .008, .041, .45, .012, accent, middle, 1.701);
      add(archGeometry.clone(), stone, x, 0, 7.85, angle);
      for (const { geometry, material } of ringParts) {
        add(geometry.clone(), material, x, 0, 8.15, angle);
        add(geometry.clone(), material, x, 0, 7.826, angle);
      }
      for (const [left, right] of supports) {
        const width = right - left;
        const center = x + (left + right) / 2;
        piece(width, .78, .33, .009, stone, center, .64);
        piece(width + .058, .085, .405, .014, trim, center, .32);
        piece(width + .028, .038, .375, .009, trim, center, .375);
        piece(width + .075, .09, .40, .012, trim, center, 1.003);
      }
      piece(.625, .27, .625, .036, stone, x, .135);
      piece(.555, .073, .555, .018, trim, x, .282);
      piece(.51, 1.38, .51, .016, stone, x, .99);
      piece(.57, .068, .57, .016, accent, x, 1.69);
      piece(.58, .087, .58, .019, trim, x, 1.77);
      piece(.655, .182, .655, .042, trim, x, 1.906);
    }
  }

  for (const { geometry } of ringParts) geometry.dispose();
  archGeometry.dispose();
  for (const [material, geometries] of batches) {
    const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
    mesh.castShadow = material !== joints;
    mesh.receiveShadow = true;
    scene.add(mesh);
    for (const geometry of geometries) geometry.dispose();
  }
}

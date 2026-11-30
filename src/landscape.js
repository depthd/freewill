import * as THREE from 'three';
import { makeRandom } from './courtyard.js';

const smooth = THREE.MathUtils.smoothstep;
const tau = Math.PI * 2;
const sunPosition = new THREE.Vector3(-28, 27, 15);
const random = makeRandom(147);
const shade = new THREE.Color();
const object = new THREE.Object3D();

function hill(x, z, cx, cz, width, height) {
  return height * Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / width ** 2);
}

function elevation(x, z) {
  const distance = Math.hypot(x, z);
  const rolling = Math.sin(x * .092 - z * .041) * 1.5 + Math.cos(z * .092) * 1.4
    + Math.sin(x * .27 + z * .18) * .28 + Math.cos(x * .41 - z * .32) * .12;
  const hills = hill(x, z, -65, -92, 48, 13) + hill(x, z, 35, -112, 46, 17)
    + hill(x, z, -96, 7, 37, 10) + hill(x, z, 105, -26, 54, 13)
    + hill(x, z, 15, 110, 50, 16) + hill(x, z, 91, 83, 39, 19);
  return -.54 + rolling * smooth(distance, 10.4, 29)
    + hills * smooth(distance, 19, 53)
    + Math.sin(x * .7 + z * .8) * .035 * smooth(Math.max(Math.abs(x), Math.abs(z)), 8.35, 10);
}

const shaderNoise = `
  float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise21(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f*f*(3.0-2.0*f);
    return mix(mix(hash21(i), hash21(i+vec2(1,0)),u.x),
      mix(hash21(i+vec2(0,1)), hash21(i+vec2(1,1)),u.x),u.y);
  }
`;

function buildSky(scene) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { sun: { value: sunPosition.clone().normalize() } },
    vertexShader: `
      varying vec3 skyDirection;
      void main() {
        skyDirection = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 sun;
      varying vec3 skyDirection;
      ${shaderNoise}
      void main() {
        vec3 dir = normalize(skyDirection);
        float altitude = max(dir.y, 0.0);
        vec3 horizon = vec3(.63, .67, .56);
        vec3 zenith = vec3(.23, .42, .51);
        vec3 sky = mix(horizon, zenith, smoothstep(0.0, .63, altitude));
        float glare = pow(max(dot(dir, sun), 0.0), 11.0);
        sky += vec3(.25, .16, .06) * glare;
        vec2 uv = dir.xz / (altitude + .19) * 1.7;
        float clouds = noise21(uv) * .58 + noise21(uv*2.15) * .25
          + noise21(uv*4.11) * .115 + noise21(uv*8.0) * .055;
        sky = mix(sky, vec3(.80,.77,.64), smoothstep(.47,.73,clouds)
          * smoothstep(.025,.16,altitude) * .59);
        gl_FragColor = vec4(sky, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(290, 32, 18), material);
  sky.frustumCulled = false;
  scene.add(sky);
}

function buildGround(scene) {
  const geometry = new THREE.PlaneGeometry(340, 340, 170, 170).rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    positions.setY(i, elevation(positions.getX(i), positions.getZ(i)));
  }
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({ roughness: 1 });
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec3 terrainPoint;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nterrainPoint = position;');
    shader.fragmentShader = `varying vec3 terrainPoint;\n${shaderNoise}\n` + shader.fragmentShader
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        vec2 ground = terrainPoint.xz;
        float growth = .54*noise21(ground*.11)+.28*noise21(ground*.6)+.18*noise21(ground*2.4);
        vec3 turf = mix(vec3(.075,.103,.037), vec3(.255,.244,.079), smoothstep(.14,.83,growth));
        float edge = max(abs(ground.x), abs(ground.y));
        vec3 earth = mix(vec3(.14,.119,.067), vec3(.30,.255,.145), growth);
        turf = mix(earth,turf,smoothstep(8.42,9.2,edge+noise21(ground*2.0)*.33));
        float grain = .63*noise21(ground*7.0) + .37*noise21(ground*22.0);
        turf *= mix(.71,1.27,grain);
        diffuseColor.rgb *= turf;
      `);
  };
  const ground = new THREE.Mesh(geometry, material);
  ground.receiveShadow = true;
  scene.add(ground);
}

function cypressGeometry() {
  const geometry = new THREE.SphereGeometry(1, 16, 20);
  const positions = geometry.attributes.position;
  const colors = [];
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const y = positions.getY(i);
    const z = positions.getZ(i);
    const angle = Math.atan2(z, x);
    const radius = (1 - y * .34) * (1 + .14 * Math.cos(angle * 5 + y * 12) + .10 * Math.sin(y * 33 - angle * 3) + .05 * Math.cos(y * 51 + angle * 7));
    positions.setXYZ(i, x * radius + y * .08, y, z * radius);
    const texture = .7 + .4 * Math.abs(Math.sin(angle * 3 + y * 43)) + (y + 1) * .10;
    shade.setHex(0x8e9769).multiplyScalar(texture);
    colors.push(shade.r, shade.g, shade.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function buildTrees(scene) {
  const trees = [
    [-13.5, 6, 6.1], [-13, 2, 4.8], [-15.4, -1.6, 6.7], [-11.6, -7.5, 5.2],
    [-13.5, -12.4, 6.8], [-8.7, -13.6, 5.4], [-4.6, -15.1, 6.6], [1, -14.3, 5.7],
    [6.8, -13.9, 6.3], [11.7, -12, 4.7], [15.1, -8.7, 6.2],
    [17.5, -4.5, 4.8], [16.4, 3.4, 6.8], [17.9, 7.0, 5.2],
    [12.4, 13.7, 4.4], [-6.0, 14.2, 5.3], [-12.2, 12.6, 4.7],
  ];
  for (let i = 0; i < 390; i++) {
    const angle = random() * tau;
    const distance = 24 + random() ** .7 * 89;
    const x = Math.cos(angle) * distance;
    const z = Math.sin(angle) * distance;
    if (noiseCluster(x, z) > .21) trees.push([x, z, 1.8 + random() * 4.3]);
  }
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(.065, .13, 1, 6),
    new THREE.MeshStandardMaterial({ color: 0x524431, roughness: 1 }), trees.length);
  const crowns = new THREE.InstancedMesh(cypressGeometry(),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), trees.length * 3);
  const foliageColors = [0x939c7e, 0x9ca482, 0x77865f, 0xb5b989];
  trees.forEach(([x, z, height], i) => {
    const y = elevation(x, z);
    object.position.set(x, y + height * .21, z);
    object.scale.set(height / 5, height * .44, height / 5);
    object.rotation.set(0, 0, 0);
    object.updateMatrix();
    trunks.setMatrixAt(i, object.matrix);
    for (let part = 0; part < 3; part++) {
      const width = height * (.135 - part * .026) * (1 + random() * .24);
      object.position.set(x + (random() - .5) * .34, y + height * (.51 + part * .135), z + (random() - .5) * .34);
      object.scale.set(width, height * (.35 - part * .048), width * (.88 + random() * .14));
      object.rotation.set((random() - .5) * .14, random() * tau, (random() - .5) * .16);
      object.updateMatrix();
      crowns.setMatrixAt(i * 3 + part, object.matrix);
      shade.setHex(foliageColors[i % foliageColors.length]).multiplyScalar(.85 + random() * .36);
      crowns.setColorAt(i * 3 + part, shade);
    }
  });
  trunks.receiveShadow = true;
  crowns.receiveShadow = true;
  crowns.castShadow = true;
  scene.add(trunks, crowns);
}

function noiseCluster(x, z) {
  return Math.sin(x * .11 + z * .16) * Math.cos(z * .11 - x * .02) + Math.cos(x * .31 + z * .2) * .36;
}

function buildMeadow(scene) {
  const bladePositions = [];
  for (let i = 0; i < 4; i++) {
    const angle = i * 2.4;
    const x = Math.cos(angle) * .09;
    const z = Math.sin(angle) * .09;
    bladePositions.push(x - .018, 0, z, x + .018, 0, z + .018, x * 1.7, .18 + i * .025, z * 1.5);
  }
  const blades = new THREE.BufferGeometry();
  blades.setAttribute('position', new THREE.Float32BufferAttribute(bladePositions, 3));
  blades.computeVertexNormals();
  const grass = new THREE.InstancedMesh(blades,
    new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 1 }), 7500);
  const grassColors = [0x7d8445, 0x85844a, 0x5e7136, 0xa39a5a, 0x5b6b33];
  for (let i = 0; i < grass.count; i++) {
    let x, z;
    do {
      x = (random() - .5) * 75;
      z = (random() - .5) * 75;
    } while (Math.max(Math.abs(x), Math.abs(z)) < 8.5);
    object.position.set(x, elevation(x, z) - .035, z);
    const height = .47 + random() * .88;
    object.scale.setScalar(height);
    object.rotation.set(0, random() * tau, 0);
    object.updateMatrix();
    grass.setMatrixAt(i, object.matrix);
    shade.setHex(grassColors[i % grassColors.length]).multiplyScalar(.7 + random() * .31);
    grass.setColorAt(i, shade);
  }
  grass.receiveShadow = true;
  scene.add(grass);

  const rocks = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({ color: 0xa39778, roughness: 1 }), 135);
  for (let i = 0; i < rocks.count; i++) {
    const angle = random() * tau;
    const radius = 12.7 + random() * 26;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    object.position.set(x, elevation(x, z) + .014, z);
    const size = .05 + random() ** 3 * .55;
    object.scale.set(size, size * (.44 + random() * .35), size * .67);
    object.rotation.set(random(), random() * tau, random());
    object.updateMatrix();
    rocks.setMatrixAt(i, object.matrix);
    shade.setScalar(.51 + random() * .49);
    rocks.setColorAt(i, shade);
  }
  rocks.receiveShadow = true;
  scene.add(rocks);
}

export function buildLandscape(scene, renderer) {
  scene.fog = new THREE.FogExp2(0xb2b9a2, .009);
  buildSky(scene);
  buildGround(scene);
  buildTrees(scene);
  buildMeadow(scene);
  scene.add(new THREE.HemisphereLight(0xfff7e9, 0x747c58, 1.75));
  const sun = new THREE.DirectionalLight(0xffedcf, 2.35);
  sun.position.copy(sunPosition);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -23;
  sun.shadow.camera.right = 23;
  sun.shadow.camera.top = 23;
  sun.shadow.camera.bottom = -23;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 90;
  sun.shadow.normalBias = .032;
  sun.shadow.bias = -.00012;
  sun.shadow.intensity = .83;
  scene.add(sun);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
}

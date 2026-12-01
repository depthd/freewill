import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

function contactShadow() {
  const image = document.createElement('canvas');
  image.width = image.height = 64;
  const context = image.getContext('2d');
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 30);
  gradient.addColorStop(0, 'rgba(27, 24, 21, .53)');
  gradient.addColorStop(.4, 'rgba(27, 24, 21, .3)');
  gradient.addColorStop(1, 'rgba(27, 24, 21, 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  const map = new THREE.CanvasTexture(image);
  map.colorSpace = THREE.SRGBColorSpace;
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(.96, 1.26),
    new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = .008;
  return shadow;
}

export async function loadVesper(renderer) {
  const { scene, animations } = await new GLTFLoader().loadAsync(
    import.meta.env.BASE_URL + 'assets/vesper.glb',
  );
  const mixer = new THREE.AnimationMixer(scene);
  const idle = mixer.clipAction(THREE.AnimationClip.findByName(animations, 'Idle'));
  const walk = mixer.clipAction(THREE.AnimationClip.findByName(animations, 'Walk'));
  const environment = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const reflections = pmrem.fromScene(environment, .12, .1, 100, { size: 128 });
  environment.dispose();
  pmrem.dispose();

  scene.traverse(object => {
    if (!object.isSkinnedMesh) return;
    object.frustumCulled = false;
    object.receiveShadow = true;
    object.material.envMap = reflections.texture;
    object.material.envMapIntensity = .48;
  });

  const avatar = new THREE.Group();
  avatar.add(scene, contactShadow());
  idle.play();
  walk.play().setEffectiveTimeScale(1.65).setEffectiveWeight(0);
  let stride = 0;

  return {
    avatar,
    reset() {
      idle.reset().play();
      walk.reset().play().setEffectiveTimeScale(1.65).setEffectiveWeight(0);
      walk.paused = true;
      stride = 0;
      mixer.update(0);
    },
    update(dt, pace) {
      stride = THREE.MathUtils.damp(stride, pace, 11, dt);
      idle.setEffectiveWeight(1 - stride);
      walk.setEffectiveWeight(stride);
      walk.paused = stride < .002;
      mixer.update(dt);
    },
  };
}

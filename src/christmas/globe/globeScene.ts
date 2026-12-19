import * as THREE from "three";
import { createGlobeSky } from "./globeSky";
import { createGlobeModel, GLOBE_GEOMETRY } from "./globeModel";
import { createGlitter } from "./glitter";

export type GlobeScene = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  update: (elapsed: number, dt: number) => void;
  resize: (aspect: number) => void;
  isPointOnGlobe: (clientX: number, clientY: number, rect: DOMRect) => boolean;
  shake: () => void;
  dispose: () => void;
};

const CAMERA_FOV = 33;
// One generous tap target that wraps both the glass and its base, so the shake
// is easy to trigger with a thumb on a phone.
const HIT_CENTER = new THREE.Vector3(0, 1.35, 0);
const HIT_RADIUS = 1.46;

export function createGlobeScene(): GlobeScene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#03041a");

  const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 0.1, 120);
  camera.position.set(0, GLOBE_GEOMETRY.modelCenterY + 0.28, 8);
  camera.lookAt(0, GLOBE_GEOMETRY.modelCenterY, 0);

  const rig = new THREE.Group();
  rig.name = "globe-shake-rig";
  scene.add(rig);

  const sky = createGlobeSky();
  scene.add(sky.group);

  const model = createGlobeModel();
  rig.add(model.group);

  const glitter = createGlitter();
  rig.add(glitter.group);

  // ---- A small, careful lighting set for the lacquer and brass ----
  scene.add(new THREE.HemisphereLight(0x91a8e8, 0x17132f, 1.15));

  const key = new THREE.DirectionalLight(0xffe6bb, 2.35);
  key.position.set(-3.5, 5.5, 4.5);
  scene.add(key);

  const rim = new THREE.DirectionalLight(0x8cc8ff, 1.35);
  rim.position.set(3.2, 2.2, -3.6);
  scene.add(rim);

  const warmBounce = new THREE.PointLight(0xffb45c, 8.5, 7, 2);
  warmBounce.position.set(0.1, 1.15, 2.55);
  scene.add(warmBounce);

  const coolBounce = new THREE.PointLight(0x86e3e0, 4.2, 6, 2);
  coolBounce.position.set(2.25, 2.0, -1.25);
  scene.add(coolBounce);

  let time = 0;
  let shakeAt = -100;

  const resize = (aspect: number) => {
    const safeAspect = Math.max(0.28, aspect);
    // A gentle push-in so the globe fills more of the frame; cropping a sliver
    // of the base edges is fine and reads better on phones.
    const fill = safeAspect < 0.7 ? 1.05 : safeAspect < 1 ? 0.99 : 0.93;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV * 0.5));
    const halfH = GLOBE_GEOMETRY.modelHeight * 0.5 + 0.08;
    const halfW = GLOBE_GEOMETRY.modelWidth * 0.5 + 0.06;
    const distV = halfH / (tanHalf * fill);
    const distH = halfW / (tanHalf * safeAspect * fill);
    const dist = Math.max(distV, distH);

    camera.aspect = safeAspect;
    camera.position.set(0, GLOBE_GEOMETRY.modelCenterY + 0.26, dist);
    camera.lookAt(0, GLOBE_GEOMETRY.modelCenterY, 0);
    camera.updateProjectionMatrix();
  };
  resize(1);

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const hitPoint = new THREE.Vector3();
  const hitCenter = new THREE.Vector3();
  const hitSphere = new THREE.Sphere();

  const isPointOnGlobe = (clientX: number, clientY: number, rect: DOMRect) => {
    if (rect.width <= 0 || rect.height <= 0) return false;
    ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);

    rig.updateMatrixWorld(true);
    hitCenter.copy(HIT_CENTER).applyMatrix4(rig.matrixWorld);
    hitSphere.set(hitCenter, HIT_RADIUS);
    return raycaster.ray.intersectSphere(hitSphere, hitPoint) !== null;
  };

  const shake = () => {
    shakeAt = time;
    glitter.shake();
  };

  const update = (elapsed: number, dt: number) => {
    time = elapsed;
    sky.update(elapsed);
    model.update(elapsed);
    glitter.update(dt, elapsed);

    const age = elapsed - shakeAt;
    let tiltZ = Math.sin(elapsed * 0.37) * 0.006;
    let tiltX = Math.cos(elapsed * 0.31) * 0.0035;
    let bob = Math.sin(elapsed * 0.42) * 0.004;

    if (age >= 0 && age < 3.4) {
      const attack = Math.min(1, age * 16);
      const decay = Math.exp(-age * 1.25);
      tiltZ +=
        (Math.sin(age * 8.8) * 0.072 + Math.sin(age * 5.3 + 1.2) * 0.026) *
        attack *
        decay;
      tiltX += Math.cos(age * 7.2 + 0.5) * 0.023 * attack * decay;
      bob += Math.sin(age * 9.1 + 0.4) * 0.012 * attack * decay;
    }

    rig.rotation.z = tiltZ;
    rig.rotation.x = tiltX;
    rig.position.y = bob;

    // Keep the warm bounce alive at a very low amplitude.
    warmBounce.intensity = 8.5 + Math.sin(elapsed * 0.7 + 1.4) * 0.6;
  };

  const dispose = () => {
    sky.dispose();
    glitter.dispose();
    model.dispose();
    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
  };

  return {
    scene,
    camera,
    update,
    resize,
    isPointOnGlobe,
    shake,
    dispose,
  };
}

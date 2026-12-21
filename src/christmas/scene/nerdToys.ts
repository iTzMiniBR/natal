import * as THREE from "three";
import { COLORS } from "../palette";
import { colorize, finishGeometry, terrainHeight } from "../utils";
import { createDioramaMaterial } from "../shaders/dioramaMaterial";
import type { SharedUniforms } from "../shaders/common";
import { MOONLIGHT_DIR } from "./sky";
import { NERD_SPOT } from "./forest";
import type { PropHit } from "./props";

const TOY_HEIGHT = 1.4;
const POP_TIME = 0.8;
const ARRIVE_TIME = 0.4;
const BUBBLE_TIME = 2.4;
/** Gap between the toy's head and the projected DOM bubble anchor. */
const BUBBLE_OFFSET = 0.14;

type ToySpot = { x: number; z: number; phase: number };

// A single toy standing among the wild pines on the camera's side of the
// clearing, in the gap forest.ts keeps clear of pines and rocks.
const TOY_SPOTS: ToySpot[] = [{ x: NERD_SPOT.x, z: NERD_SPOT.z, phase: 0.2 }];

type ToyInstance = {
  pivot: THREE.Group;
  baseY: number;
  yaw: number;
  phase: number;
  popAt: number;
  bubbleAt: number;
};

/** Yellow nerd face stand-in, shown until the USDZ model finishes loading. */
function buildStandIn(shared: SharedUniforms): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  const H = TOY_HEIGHT;

  const head = new THREE.IcosahedronGeometry(H * 0.46, 2);
  head.scale(1, 1.04, 0.94);
  head.translate(0, H * 0.5, 0);
  colorize(head, COLORS.gold);
  parts.push(head);

  const lensMatColor = COLORS.trunk;
  for (const side of [-1, 1]) {
    const frame = new THREE.TorusGeometry(H * 0.17, H * 0.035, 5, 10);
    frame.translate(side * H * 0.19, H * 0.56, H * 0.4);
    colorize(frame, lensMatColor);
    parts.push(frame);

    const eye = new THREE.SphereGeometry(H * 0.055, 6, 5);
    eye.translate(side * H * 0.18, H * 0.56, H * 0.42);
    colorize(eye, COLORS.warmWhite);
    parts.push(eye);
  }
  const bridge = new THREE.BoxGeometry(H * 0.14, H * 0.03, H * 0.04);
  bridge.translate(0, H * 0.58, H * 0.42);
  colorize(bridge, lensMatColor);
  parts.push(bridge);

  const smile = new THREE.TorusGeometry(H * 0.13, H * 0.028, 4, 8, Math.PI * 0.8);
  smile.rotateZ(Math.PI * 1.1);
  smile.translate(0, H * 0.33, H * 0.38);
  colorize(smile, COLORS.trunk);
  parts.push(smile);

  return new THREE.Mesh(finishGeometry(parts), createDioramaMaterial(shared));
}

async function buildTemplate(url: string): Promise<THREE.Group> {
  const { USDLoader } = await import("three/examples/jsm/loaders/USDLoader.js");
  const loaded = await new USDLoader().loadAsync(url);
  {
    const scene = loaded;
    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.frustumCulled = false;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const entry of materials) {
        const mat = entry as THREE.MeshStandardMaterial;
        if (mat.map) {
          mat.map.colorSpace = THREE.LinearSRGBColorSpace;
          mat.map.needsUpdate = true;
        }
        if ("metalness" in mat) mat.metalness = 0;
        if ("roughness" in mat) mat.roughness = 0.88;
        mat.needsUpdate = true;
      }
    });

    const root = new THREE.Group();
    root.add(scene);
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    if (!Number.isFinite(size.y) || size.y < 1e-4) {
      throw new Error("Nerd emote USDZ has no measurable size");
    }
    root.scale.setScalar(TOY_HEIGHT / size.y);
    root.updateMatrixWorld(true);
    const fitted = new THREE.Box3().setFromObject(root);
    const centre = fitted.getCenter(new THREE.Vector3());
    root.position.set(-centre.x, -fitted.min.y, -centre.z);
    return root;
  }
}

export type NerdToysResult = {
  group: THREE.Group;
  hits: PropHit[];
  update: (t: number) => void;
  /** Writes the active speech-bubble anchor to `out` (world space). */
  getBubbleAnchor: (out: THREE.Vector3) => boolean;
};

/**
 * A nerd-emote toy standing on the snow by the tree: it sways, bobs and hops
 * when tapped. The USDZ model swaps in over a simple stand-in once its mesh
 * and textures are decoded, so the spot is never empty.
 */
export function createNerdToys(shared: SharedUniforms): NerdToysResult {
  const group = new THREE.Group();
  group.name = "nerdToys";
  const hits: PropHit[] = [];

  // One shared lamp rig for the textured standard materials of the toys.
  const hemi = new THREE.HemisphereLight(COLORS.skyLight, COLORS.groundLight, 2.4);
  const moon = new THREE.DirectionalLight(COLORS.moonLight, 2.4);
  moon.position.copy(MOONLIGHT_DIR).multiplyScalar(18);
  const warm = new THREE.PointLight(COLORS.goldBright, 9, 14, 2);
  warm.position.set(0.8, 4.2, 2.6);
  group.add(hemi, moon, warm);

  const instances: ToyInstance[] = [];
  const standIns: THREE.Object3D[] = [];

  for (const spot of TOY_SPOTS) {
    const x = spot.x;
    const z = spot.z;
    const y = terrainHeight(x, z);
    const yaw = Math.atan2(x, z); // Face outward, away from the tree.

    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    pivot.rotation.y = yaw;
    group.add(pivot);

    const standIn = buildStandIn(shared);
    pivot.add(standIn);
    standIns.push(standIn);

    const instance: ToyInstance = {
      pivot,
      baseY: y,
      yaw,
      phase: spot.phase,
      popAt: -99,
      bubbleAt: -99,
    };
    instances.push(instance);

    hits.push({
      center: new THREE.Vector3(x, y + TOY_HEIGHT * 0.5, z),
      radius: 0.85,
      pop: () => {
        instance.popAt = now;
        instance.bubbleAt = now;
      },
      id: "nerdToys",
    });
  }

  let now = 0;
  let arriveAt = -99;
  let template: THREE.Group | null = null;

  buildTemplate(`${import.meta.env.BASE_URL}models/nerd-emote.usdz`)
    .then((root) => {
      template = root;
      for (const standIn of standIns) standIn.parent?.remove(standIn);
      standIns.length = 0;
      for (const instance of instances) {
        instance.pivot.add(template.clone(true));
      }
      arriveAt = now;
    })
    .catch((error) => {
      console.warn("Não foi possível carregar o emote nerd:", error);
    });

  return {
    group,
    hits,
    getBubbleAnchor: (out) => {
      const toy = instances[0];
      if (!toy) return false;
      const age = now - toy.bubbleAt;
      if (age < 0 || age >= BUBBLE_TIME) return false;
      toy.pivot.updateWorldMatrix(true, false);
      out.set(0, TOY_HEIGHT + BUBBLE_OFFSET, 0);
      toy.pivot.localToWorld(out);
      return true;
    },
    update: (t) => {
      now = t;
      let grow = 1;
      const a = t - arriveAt;
      if (arriveAt >= 0 && a >= 0 && a < ARRIVE_TIME) {
        const k = a / ARRIVE_TIME;
        grow = 0.86 + 0.14 * (1 - Math.pow(1 - k, 3));
      }
      for (const toy of instances) {
        const p = t - toy.popAt;
        let jump = 0;
        let spin = 0;
        let squash = 1;
        if (p >= 0 && p < POP_TIME) {
          const k = p / POP_TIME;
          jump = Math.sin(k * Math.PI) * TOY_HEIGHT * 0.55;
          spin = k * Math.PI * 2;
          squash = 1 + Math.sin(k * Math.PI) * 0.12;
        }
        const bob = Math.sin(t * 1.8 + toy.phase) * 0.035;
        toy.pivot.position.y = toy.baseY + bob + jump;
        toy.pivot.rotation.y = toy.yaw + spin + Math.sin(t * 0.9 + toy.phase) * 0.18;
        toy.pivot.scale.set(grow / squash, grow * squash, grow / squash);
      }
      warm.intensity = 9 * (0.9 + 0.1 * Math.sin(t * 1.6));
      // Keep the stand-in meshes' material count/geometry harmless if replaced.
      if (template && standIns.length) standIns.length = 0;
    },
  };
}

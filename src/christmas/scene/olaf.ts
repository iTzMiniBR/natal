import * as THREE from "three";
import { COLORS } from "../palette";
import { colorize, finishGeometry } from "../utils";
import { createDioramaMaterial } from "../shaders/dioramaMaterial";
import type { SharedUniforms } from "../shaders/common";
import { MOONLIGHT_DIR } from "./sky";

/** Final height of the character, in the diorama's own units. */
export const OLAF_HEIGHT = 3.1;

const POP_TIME = 0.8;
const ARRIVE_TIME = 0.4;

export type OlafHandle = {
  group: THREE.Group;
  pop: () => void;
  update: (t: number) => void;
};

/**
 * Stand-in snowman drawn with the diorama shader: three snowballs, a carrot
 * nose, coal buttons and twig arms, so he belongs to the yard from frame one.
 * The yard never shows a gap while the GLB downloads, decodes its textures and
 * compiles its shaders — the real model simply takes his place when it lands
 * (and this one stays up if the download ever fails).
 */
function buildStandIn(): THREE.BufferGeometry {
  const H = OLAF_HEIGHT;
  const coal = "#191f56";
  const parts: THREE.BufferGeometry[] = [];

  const ball = (radius: number, y: number, color: string) => {
    const g = new THREE.IcosahedronGeometry(radius, 1);
    g.translate(0, y, 0);
    colorize(g, color);
    parts.push(g);
  };
  const dot = (x: number, y: number, z: number, radius: number) => {
    const g = new THREE.IcosahedronGeometry(radius, 0);
    g.translate(x, y, z);
    colorize(g, coal);
    parts.push(g);
  };
  // Twig rooted at (x, y) growing `length` along a direction `angle` off +Y.
  const twig = (x: number, y: number, angle: number, length: number, radius: number) => {
    const g = new THREE.CylinderGeometry(radius * 0.65, radius, length, 5);
    g.translate(0, length * 0.5, 0);
    g.rotateZ(angle);
    g.translate(x, y, 0);
    colorize(g, COLORS.trunkLight);
    parts.push(g);
  };

  // Snowballs: the base sinks a hair into the snow.
  ball(H * 0.297, H * 0.27, COLORS.snowMid);
  ball(H * 0.2, H * 0.58, "#ffffff");
  ball(H * 0.155, H * 0.825, "#ffffff");

  // Carrot nose pointing forward (+Z).
  const nose = new THREE.ConeGeometry(0.075, 0.44, 5);
  nose.rotateX(Math.PI / 2);
  nose.translate(0, H * 0.83, 0.4);
  colorize(nose, COLORS.orange);
  parts.push(nose);

  // Face: two eyes and a three-coal smile.
  dot(-0.16, H * 0.868, 0.43, 0.055);
  dot(0.16, H * 0.868, 0.43, 0.055);
  dot(-0.19, H * 0.78, 0.42, 0.045);
  dot(0, H * 0.765, 0.44, 0.045);
  dot(0.19, H * 0.78, 0.42, 0.045);

  // Coal buttons down the front.
  dot(0, H * 0.458, 0.71, 0.06);
  dot(0, H * 0.535, 0.61, 0.06);
  dot(0, H * 0.62, 0.61, 0.06);

  // Twig arms with a little fork at the tip.
  const shoulderY = H * 0.64;
  const armLen = H * 0.34;
  for (const side of [-1, 1]) {
    const shoulderX = side * H * 0.177;
    const armAngle = -side * 0.95;
    twig(shoulderX, shoulderY, armAngle, armLen, 0.055);
    const tipX = shoulderX - Math.sin(armAngle) * armLen;
    const tipY = shoulderY + Math.cos(armAngle) * armLen;
    twig(tipX, tipY, armAngle - 0.42, 0.32, 0.04);
    twig(tipX, tipY, armAngle + 0.42, 0.28, 0.04);
  }

  return finishGeometry(parts);
}

/**
 * Works out which way the GLB itself faces — not every model follows the
 * glTF rule of "+Z is the front". A character is mirror-symmetric left/right
 * and lopsided front/back (the nose, the eyes and the buttons all stick out on
 * one side), so the horizontal axis whose profile is lopsided around his head
 * is the facing axis; the face sits on the short side (see the note at the end
 * on why the bulge reads as the back). Returns the yaw to add so that the face
 * lines up with +Z, the direction the yard's props treat as "forward".
 */
function detectFrontYaw(model: THREE.Object3D): number {
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const height = box.max.y - box.min.y;
  if (!Number.isFinite(height) || height < 1e-4) return 0;

  // The head: the top third of the figure (the very tip is skipped so a raised
  // twig doesn't pass for a head).
  const bandTop = box.max.y - height * 0.04;
  const bandBottom = box.max.y - height * 0.34;

  const head: number[] = [];
  const v = new THREE.Vector3();
  model.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const pos = mesh.geometry?.getAttribute("position");
    if (!pos) return;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      if (v.y < bandBottom || v.y > bandTop) continue;
      head.push(v.x, v.z);
    }
  });
  const total = head.length / 2;
  if (total < 8) return 0;

  // Walk the mean towards the densest spot in the slice: that is the head
  // snowball itself, not a thin twig that happens to pass by at that height.
  const near = (fromX: number, fromZ: number, radius: number) => {
    const r2 = radius * radius;
    let x = 0;
    let z = 0;
    let count = 0;
    for (let i = 0; i < head.length; i += 2) {
      const dx = head[i] - fromX;
      const dz = head[i + 1] - fromZ;
      if (dx * dx + dz * dz > r2) continue;
      x += head[i];
      z += head[i + 1];
      count++;
    }
    return count ? { x: x / count, z: z / count } : null;
  };

  let cx = 0;
  let cz = 0;
  for (let i = 0; i < head.length; i += 2) {
    cx += head[i];
    cz += head[i + 1];
  }
  cx /= total;
  cz /= total;
  for (let step = 0; step < 4; step++) {
    const next = near(cx, cz, height * 0.16);
    if (!next) break;
    cx = next.x;
    cz = next.z;
  }

  // Profile of the head itself — snowball, nose, eyes — inside a tight window
  // that leaves out anything poking out sideways (twigs, shoulders, hats).
  const reach = height * 0.21;
  const reachSq = reach * reach;
  const xs: number[] = [];
  const zs: number[] = [];
  for (let i = 0; i < head.length; i += 2) {
    const px = head[i];
    const pz = head[i + 1];
    const dx = px - cx;
    const dz = pz - cz;
    if (dx * dx + dz * dz > reachSq) continue;
    xs.push(px);
    zs.push(pz);
  }
  if (xs.length < 8) return 0;

  // Median, not mean: a handful of nose vertices must not drag the centre of
  // the snowball towards the face.
  xs.sort((a, b) => a - b);
  zs.sort((a, b) => a - b);
  const medX = xs[xs.length >> 1];
  const medZ = zs[zs.length >> 1];
  // (far side − centre) − (centre − near side): positive means the bulge is on +.
  const skewX = xs[xs.length - 1] - 2 * medX + xs[0];
  const skewZ = zs[zs.length - 1] - 2 * medZ + zs[0];

  // Measured against the profile, the bulge reads on the back of the head: the
  // head centre sits a hair towards the face, so the nose side looks shorter.
  // The face is therefore opposite the dominant bulge.
  if (Math.abs(skewX) >= Math.abs(skewZ)) {
    return skewX > 0 ? Math.PI / 2 : -Math.PI / 2;
  }
  return skewZ > 0 ? Math.PI : 0;
}

/**
 * Olaf is a downloaded GLB, so he arrives with his own textured standard
 * materials while the rest of the yard shades itself inside custom shaders.
 * To make both worlds agree we (a) keep his textures raw, since the project
 * paints in display space, (b) hang a small lamp rig on him — the only lit
 * "standard" materials in the scene — and (c) read his facing, normalise his
 * size and drop him feet-first on the snow.
 */
export function createOlaf(
  shared: SharedUniforms,
  url: string,
  base: THREE.Vector3,
  yaw: number,
): OlafHandle {
  const group = new THREE.Group();
  group.name = "olaf";
  group.position.copy(base);
  group.rotation.y = yaw;

  // Intensities are roughly PI× the numbers the diorama shader feeds its own
  // fake lights, because three divides the diffuse BRDF by PI.
  const hemi = new THREE.HemisphereLight(COLORS.skyLight, COLORS.groundLight, 2.7);
  const moon = new THREE.DirectionalLight(COLORS.moonLight, 2.7);
  moon.position.copy(MOONLIGHT_DIR).multiplyScalar(18);
  const warm = new THREE.PointLight(COLORS.goldBright, 14, 16, 2);
  warm.position.set(1.2, 3.4, 2.4);
  group.add(hemi, moon, warm);

  const pivot = new THREE.Group();
  group.add(pivot);

  // Immediate substitute, on screen before the first frame is drawn.
  const standIn = new THREE.Mesh(buildStandIn(), createDioramaMaterial(shared));
  pivot.add(standIn);

  let modelRoot: THREE.Group | null = null;
  let now = 0;
  let popAt = -99;
  let arriveAt = -99;

  import("three/examples/jsm/loaders/GLTFLoader.js")
    .then(({ GLTFLoader }) => new GLTFLoader().loadAsync(url))
    .then((gltf) => {
      const model = gltf.scene;

      model.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.frustumCulled = false;
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const entry of materials) {
          const mat = entry as THREE.MeshStandardMaterial;
          if (mat.map) {
            // Colour management is disabled project-wide, so ask the GPU for
            // the texels untouched instead of sRGB-decoding them.
            mat.map.colorSpace = THREE.LinearSRGBColorSpace;
            mat.map.needsUpdate = true;
          }
          mat.metalness = 0;
          mat.roughness = 0.92;
          mat.needsUpdate = true;
        }
      });

      // Turn him to face down the group's +Z, then measure — nothing below
      // works while he's still looking off to one side. Feet on the snow,
      // silhouette centred, height normalised so whatever scale the file was
      // authored in stops mattering.
      const root = new THREE.Group();
      root.rotation.y = detectFrontYaw(model);
      root.add(model);
      root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(root);
      const size = box.getSize(new THREE.Vector3());
      if (!Number.isFinite(size.y) || size.y < 1e-4) return;
      root.scale.setScalar(OLAF_HEIGHT / size.y);
      root.updateMatrixWorld(true);
      const fitted = new THREE.Box3().setFromObject(root);
      const centre = fitted.getCenter(new THREE.Vector3());
      root.position.set(-centre.x, -fitted.min.y, -centre.z);

      // Hand-off: the stand-in leaves, the real model pops in.
      pivot.remove(standIn);
      standIn.geometry.dispose();
      (standIn.material as THREE.Material).dispose();
      modelRoot = new THREE.Group();
      modelRoot.add(root);
      pivot.add(modelRoot);
      arriveAt = now;

      // The file's own clips are deliberately left out: they carry root motion
      // that turns him sideways and slides him off his spot. He keeps his rest
      // pose — facing the camera, where he was placed — and the bob, sway and
      // pop below supply the life.
    })
    .catch((error) => {
      // The stand-in simply stays on screen.
      console.warn("Não foi possível carregar o Olaf:", error);
    });

  return {
    group,
    pop: () => {
      popAt = now;
    },
    update: (t) => {
      now = t;

      // Arrival: the model grows in while the warm lamp flares once, so the
      // swap from the stand-in reads as a deliberate little entrance.
      let grow = 1;
      let flare = 1;
      const a = t - arriveAt;
      if (a >= 0 && a < ARRIVE_TIME) {
        const k = a / ARRIVE_TIME;
        grow = 0.84 + 0.16 * (1 - Math.pow(1 - k, 3));
        flare = 1 + 0.55 * (1 - k);
      }
      if (modelRoot) modelRoot.scale.setScalar(grow);

      // Same hop-and-spin language as the teddy and the toys, scaled up with
      // his new size.
      const p = t - popAt;
      let jump = 0;
      let spin = 0;
      let squash = 1;
      if (p >= 0 && p < POP_TIME) {
        const k = p / POP_TIME;
        jump = Math.sin(k * Math.PI) * OLAF_HEIGHT * 0.26;
        spin = k * Math.PI * 2;
        squash = 1 + Math.sin(k * Math.PI) * 0.09;
      }

      group.position.y = base.y + jump + Math.sin(t * 1.35) * 0.02;
      group.rotation.y = yaw + spin;
      pivot.rotation.z = Math.sin(t * 1.05) * 0.018;
      pivot.scale.set(squash, 1 / squash, squash);
      warm.intensity = 14 * (0.86 + 0.14 * Math.sin(t * 1.7)) * flare;
    },
  };
}

import * as THREE from "three";
import type { SharedUniforms } from "../shaders/common";
import { createStarMaterial } from "../shaders/particleMaterial";
import {
  drawNameTag,
  NAME_TAG_CANVAS_H as LABEL_CANVAS_H,
  NAME_TAG_CANVAS_W as LABEL_CANVAS_W,
  NAME_TAG_HEIGHT as LABEL_HEIGHT,
  NAME_TAG_WIDTH as LABEL_WIDTH,
} from "./nameTag";

const RADIUS = 242;
const DEG = Math.PI / 180;
const HIT_RADIUS = 0.11;

type Star = [x: number, y: number, size?: number];
type Shape = {
  name: string;
  az: number;
  el: number;
  scale: number;
  tint: string;
  line: string;
  points: Star[];
  edges: [number, number][];
};

const SHAPES: Shape[] = [
  {
    name: "Ursa Maior",
    az: -122,
    el: 55,
    scale: 0.52,
    tint: "#d6faff",
    line: "#8ce8ed",
    points: [
      [-8, 0, 1.35], [-5, -4.3, 0.95], [1.4, -2.5, 1.05], [1.7, 2.5, 1.2],
      [5.8, 4.4, 1.05], [8.5, 7.1, 1.45], [11.4, 9.3, 1.15],
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 0], [3, 4], [4, 5], [5, 6]],
  },
  {
    name: "Ursa Menor",
    az: -87,
    el: 52,
    scale: 0.52,
    tint: "#fff2d8",
    line: "#f7f7f2",
    points: [
      [1.4, 9, 1.65], [-0.2, 5.2, 1.05], [-2.2, 1.2, 1.0], [-1.3, -3.2, 1.2],
      [-5.4, -5.6, 1.0], [-2.8, -9.1, 1.35], [1.8, -7.3, 1.1],
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3]],
  },
  {
    name: "Leão",
    az: -55,
    el: 40,
    scale: 0.52,
    tint: "#fff4d9",
    line: "#e9edf2",
    points: [
      [-8, -0.1, 1.5], [-3.8, 3, 1.15], [-3.9, 0, 1.1], [2.4, 2.6, 1.1],
      [3.8, -1.7, 1.0], [2.6, 5.3, 1.0], [5.2, 7.4, 1.35], [6.8, 5.8, 0.95],
    ],
    edges: [[0, 1], [0, 2], [1, 2], [1, 3], [2, 4], [3, 4], [3, 5], [5, 6], [6, 7]],
  },
  {
    name: "Pegasus",
    az: -20,
    el: 49,
    scale: 0.52,
    tint: "#e9ffff",
    line: "#84e5e8",
    // Great Square followed by Pegasus's head, neck, and legs.
    points: [
      [-13.3, 9.8, 1.15], [-2.1, 6.44, 1.25], [-4.62, -2.38, 1.2], [-14.98, 0, 1.0],
      [2.24, 6.44, 0.9], [9.1, 10.92, 1.15], [14.7, 6.16, 1.3], [9.24, 2.8, 0.95],
      [14.42, 2.94, 1.0], [16.66, 1.54, 0.85], [15.26, -0.14, 0.85],
      [2.52, -5.18, 0.9], [10.78, -5.32, 1.0], [12.32, -10.92, 0.8],
      [10.78, -3.08, 0.9], [14.56, -3.92, 0.85], [15.82, -6.72, 0.8], [15.68, -9.38, 0.8],
    ],
    edges: [
      [0, 1], [1, 2], [2, 3], [3, 0], [1, 4], [4, 5], [5, 6],
      [1, 7], [7, 8], [8, 9], [9, 10], [7, 14],
      [2, 11], [11, 12], [12, 13], [11, 14], [14, 15], [15, 16], [16, 17],
    ],
  },
  {
    name: "Cruzeiro do Sul",
    az: 13,
    el: 36,
    scale: 0.52,
    tint: "#b7f8ff",
    line: "#79d7f6",
    points: [
      [-3.2, 2.1, 1.0], [-0.1, 6.2, 1.35], [0.1, -5.2, 1.45], [3.1, 2.5, 1.15],
      [-5.3, 7.7, 0.65], [4.7, -1.1, 0.72], [2.4, -7.4, 0.75], [5.2, -9.1, 0.58],
      [1.7, 0.2, 0.82],
    ],
    edges: [[0, 3], [1, 2]],
  },
  {
    name: "Orion",
    az: 42,
    el: 58,
    scale: 0.52,
    tint: "#fff0cc",
    line: "#f6f7ff",
    // Head, shoulders, belt, and legs, plus Orion's raised arm and club.
    points: [
      [-1.44, 18.56, 1.0], [-9.36, 14.24, 1.6], [2.24, 12.4, 1.4], [-11.92, 17.52, 0.9],
      [-3.76, -0.64, 1.6], [-2.08, 0.48, 1.0], [-0.8, 1.84, 1.65], [-0.08, -0.64, 1.25],
      [-6.4, -13.84, 1.65], [7.12, -10.56, 1.75],
      [16.72, 13.6, 0.9], [16.08, 11.2, 0.85], [16.48, 8.64, 0.8],
      [15.68, 5.92, 0.8], [13.12, 5.04, 0.9],
    ],
    edges: [
      [3, 1], [1, 0], [0, 2], [1, 4], [2, 6],
      [4, 5], [5, 6], [6, 7], [4, 8], [7, 9], [8, 9],
      [2, 10], [10, 11], [11, 12], [12, 13], [13, 14],
    ],
  },
];

function directionFromAzEl(azDeg: number, elDeg: number) {
  const az = azDeg * DEG;
  const el = elDeg * DEG;
  return new THREE.Vector3(
    Math.sin(az) * Math.cos(el),
    Math.sin(el),
    -Math.cos(az) * Math.cos(el),
  );
}

function tangentPoint(
  center: THREE.Vector3,
  east: THREE.Vector3,
  north: THREE.Vector3,
  xDeg: number,
  yDeg: number,
  radius = RADIUS,
) {
  return center
    .clone()
    .addScaledVector(east, Math.tan(xDeg * DEG))
    .addScaledVector(north, Math.tan(yDeg * DEG))
    .normalize()
    .multiplyScalar(radius);
}

type Constellation = {
  name: string;
  points: THREE.Vector3[];
  label: THREE.Mesh;
  labelTexture: THREE.CanvasTexture;
  labelAnchor: THREE.Vector3;
  lineMaterial: THREE.LineBasicMaterial;
  labelTilt: number;
  show: number;
};

export type MythConstellationsHandle = {
  group: THREE.Group;
  update: (elapsed: number, dt: number, camera: THREE.PerspectiveCamera) => void;
  near: (ndcX: number, ndcY: number, camera: THREE.PerspectiveCamera) => boolean;
  pickAt: (ndcX: number, ndcY: number, camera: THREE.PerspectiveCamera) => boolean;
  /** Fades constellation stars, lines and labels with the supernova blackout. */
  setFade: (fade: number) => void;
  dispose: () => void;
};

export function createMythConstellations(shared: SharedUniforms): MythConstellationsHandle {
  const group = new THREE.Group();
  group.name = "mythConstellations";
  const starFade = { value: 1 };
  const starMaterial = createStarMaterial(shared.uTime, starFade);
  const constellations: Constellation[] = [];
  const labelTextures: THREE.CanvasTexture[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  let fade = 1;
  let disposed = false;

  SHAPES.forEach((shape, shapeIndex) => {
    const center = directionFromAzEl(shape.az, shape.el);
    const az = shape.az * DEG;
    const el = shape.el * DEG;
    const east = new THREE.Vector3(Math.cos(az), 0, Math.sin(az)).normalize();
    const north = new THREE.Vector3(
      -Math.sin(az) * Math.sin(el),
      Math.cos(el),
      Math.cos(az) * Math.sin(el),
    ).normalize();
    const worldPoints = shape.points.map(([x, y]) =>
      tangentPoint(center, east, north, x * shape.scale, y * shape.scale),
    );

    const positions = new Float32Array(worldPoints.length * 3);
    const colors = new Float32Array(worldPoints.length * 3);
    const sizes = new Float32Array(worldPoints.length);
    const phases = new Float32Array(worldPoints.length);
    const speeds = new Float32Array(worldPoints.length);
    const crosses = new Float32Array(worldPoints.length);
    const color = new THREE.Color();
    worldPoints.forEach((point, i) => {
      positions.set([point.x, point.y, point.z], i * 3);
      color.set(i === 0 ? shape.tint : i % 3 === 1 ? "#ffffff" : "#cbdcff");
      colors.set([color.r, color.g, color.b], i * 3);
      sizes[i] = 0.9 + (shape.points[i]?.[2] ?? 1) * 0.65;
      phases[i] = (i * 1.37 + shapeIndex * 2.17) % (Math.PI * 2);
      speeds[i] = 0.85 + ((i * 3 + shapeIndex) % 4) * 0.24;
      crosses[i] = (shape.points[i]?.[2] ?? 1) > 1.2 ? 1 : 0;
    });

    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    starGeometry.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
    starGeometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    starGeometry.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
    starGeometry.setAttribute("aSpeed", new THREE.BufferAttribute(speeds, 1));
    starGeometry.setAttribute("aCross", new THREE.BufferAttribute(crosses, 1));
    geometries.push(starGeometry);
    const stars = new THREE.Points(starGeometry, starMaterial);
    stars.frustumCulled = false;
    stars.renderOrder = 2;
    group.add(stars);

    const linePositions: number[] = [];
    shape.edges.forEach(([a, b]) => {
      const first = worldPoints[a];
      const second = worldPoints[b];
      if (first && second) linePositions.push(first.x, first.y, first.z, second.x, second.y, second.z);
    });
    const lineGeometry = new THREE.BufferGeometry();
    lineGeometry.setAttribute("position", new THREE.Float32BufferAttribute(linePositions, 3));
    geometries.push(lineGeometry);
    const lineMaterial = new THREE.LineBasicMaterial({
      color: shape.line,
      transparent: true,
      opacity: 0.68,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      toneMapped: false,
    });
    const lines = new THREE.LineSegments(lineGeometry, lineMaterial);
    lines.frustumCulled = false;
    lines.renderOrder = 1;
    group.add(lines);

    const canvas = document.createElement("canvas");
    canvas.width = LABEL_CANVAS_W;
    canvas.height = LABEL_CANVAS_H;
    const labelTexture = new THREE.CanvasTexture(canvas);
    labelTexture.colorSpace = THREE.LinearSRGBColorSpace;
    labelTexture.generateMipmaps = false;
    labelTexture.minFilter = THREE.LinearFilter;
    labelTexture.magFilter = THREE.LinearFilter;
    drawNameTag(canvas, labelTexture, shape.name);
    labelTextures.push(labelTexture);
    const labelMaterial = new THREE.MeshBasicMaterial({
      map: labelTexture,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    });
    const label = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), labelMaterial);
    label.scale.set(LABEL_WIDTH, LABEL_HEIGHT, 1);
    label.renderOrder = 12;
    label.visible = false;
    group.add(label);
    geometries.push(label.geometry);

    const maxY = Math.max(...shape.points.map(([, y]) => y * shape.scale));
    const labelAnchor = tangentPoint(center, east, north, 0, maxY + 1.5, RADIUS - 1.7);
    constellations.push({
      name: shape.name,
      points: worldPoints,
      label,
      labelTexture,
      labelAnchor,
      lineMaterial,
      labelTilt: shapeIndex % 2 === 0 ? -0.045 : 0.035,
      show: 0,
    });
  });

  if (typeof document !== "undefined" && document.fonts?.ready) {
    void document.fonts.ready.then(() => {
      if (disposed) return;
      constellations.forEach((c) => {
        const canvas = c.labelTexture.image as HTMLCanvasElement | undefined;
        if (canvas) drawNameTag(canvas, c.labelTexture, c.name);
      });
    });
  }

  let selected = -1;
  const projected = new THREE.Vector3();
  const hitIndex = (x: number, y: number, camera: THREE.PerspectiveCamera, radius: number) => {
    camera.updateMatrixWorld();
    let best = -1;
    let bestDist = radius * radius;
    constellations.forEach((c, index) => {
      const testPoints = c.label.visible ? [...c.points, c.labelAnchor] : c.points;
      testPoints.forEach((point) => {
        projected.copy(point).project(camera);
        if (projected.z > 1) return;
        const dx = (projected.x - x) * camera.aspect;
        const dy = projected.y - y;
        const distance = dx * dx + dy * dy;
        if (distance <= bestDist) {
          bestDist = distance;
          best = index;
        }
      });
    });
    return best;
  };

  const update = (elapsed: number, dt: number, camera: THREE.PerspectiveCamera) => {
    const halfFov = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(camera.fov, 4, 60) * 0.5);
    const fovRatio = Math.tan(THREE.MathUtils.degToRad(22.5)) / Math.max(0.001, Math.tan(halfFov));
    starMaterial.uniforms.uSizeScale.value = THREE.MathUtils.clamp(Math.pow(fovRatio, 0.45), 0.82, 1.3);

    constellations.forEach((c, index) => {
      const target = index === selected ? 1 : 0;
      c.show += (target - c.show) * (1 - Math.exp(-dt * 10));
      if (target === 0 && c.show < 0.01) c.show = 0;
      if (target === 1 && c.show > 0.992) c.show = 1;
      c.lineMaterial.opacity = (0.68 + c.show * 0.2) * fade;
      (c.label.material as THREE.MeshBasicMaterial).opacity = c.show * fade;
      c.label.visible = c.show > 0.01;
      if (!c.label.visible) return;
      const ease = c.show * c.show * (3 - 2 * c.show);
      const scale = 0.88 + 0.12 * ease + 0.035 * Math.sin(c.show * Math.PI);
      c.label.scale.set(LABEL_WIDTH * scale, LABEL_HEIGHT * scale, 1);
      c.label.position.copy(c.labelAnchor);
      c.label.position.y += Math.sin(elapsed * 1.25 + index * 1.7) * 0.18;
      c.label.quaternion.copy(camera.quaternion);
      c.label.rotateZ(c.labelTilt);
    });
  };

  const near = (x: number, y: number, camera: THREE.PerspectiveCamera) =>
    fade > 0.2 && hitIndex(x, y, camera, HIT_RADIUS) >= 0;
  const pickAt = (x: number, y: number, camera: THREE.PerspectiveCamera) => {
    if (fade <= 0.2) return false;
    const hit = hitIndex(x, y, camera, 0.135);
    if (hit < 0) {
      selected = -1;
      return false;
    }
    selected = selected === hit ? -1 : hit;
    return true;
  };
  const setFade = (next: number) => {
    fade = Math.max(0, Math.min(1, next));
    starFade.value = fade;
    group.visible = fade > 0.001;
  };
  const dispose = () => {
    disposed = true;
    labelTextures.forEach((texture) => texture.dispose());
    geometries.forEach((geometry) => geometry.dispose());
    starMaterial.dispose();
    group.traverse((obj) => {
      const material = (obj as THREE.Mesh).material;
      if (material && material !== starMaterial) {
        if (Array.isArray(material)) material.forEach((m) => m.dispose());
        else material.dispose();
      }
    });
  };

  return { group, update, near, pickAt, setFade, dispose };
}

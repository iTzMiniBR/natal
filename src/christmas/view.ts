import * as THREE from "three";

const dir = new THREE.Vector3();
const right = new THREE.Vector3();
const up = new THREE.Vector3();
const fwd = new THREE.Vector3();

/**
 * Direction of the view ray through a screen point given in NDC (-1..1).
 * Built from the camera's own world basis so it is correct even before the
 * frame is rendered (the renderer only refreshes `matrixWorld` at draw time).
 */
export function viewRayDirection(
  camera: THREE.PerspectiveCamera,
  ndcX: number,
  ndcY: number,
  out: THREE.Vector3,
) {
  camera.updateMatrixWorld();
  const e = camera.matrixWorld.elements;
  right.set(e[0], e[1], e[2]).normalize();
  up.set(e[4], e[5], e[6]).normalize();
  fwd.set(-e[8], -e[9], -e[10]).normalize();
  const tanHalfV = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
  const tanHalfH = tanHalfV * camera.aspect;
  return out
    .copy(fwd)
    .addScaledVector(right, ndcX * tanHalfH)
    .addScaledVector(up, ndcY * tanHalfV)
    .normalize();
}

/**
 * World point on the sphere of radius `radius` around the diorama that is
 * seen through the given screen point. Anything placed with this sits inside
 * the current view, no matter where the camera is orbiting.
 */
export function viewPointOnSphere(
  camera: THREE.PerspectiveCamera,
  ndcX: number,
  ndcY: number,
  radius: number,
  out: THREE.Vector3,
) {
  viewRayDirection(camera, ndcX, ndcY, dir);
  const b = camera.position.dot(dir);
  const c = camera.position.lengthSq() - radius * radius;
  const disc = b * b - c;
  // The camera normally lives inside these spheres; if it ever doesn't, keep
  // the effect comfortably in front of the lens.
  let t = disc > 0 ? -b + Math.sqrt(disc) : radius * 0.7;
  if (t < 40) t = radius * 0.7;
  return out.copy(camera.position).addScaledVector(dir, t);
}

/** Half-angle tangents of the view, both axes. */
export function viewTangents(camera: THREE.PerspectiveCamera) {
  const tanHalfV = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
  return { tanHalfV, tanHalfH: tanHalfV * camera.aspect };
}

/** Disc covered by the snowy plain and the pines around the diorama. */
const DIORAMA_EDGE_RADIUS = 118;
const SKY_CLEARANCE = 4;

/**
 * True when the point sits in open sky: the sight line from the camera clears
 * the edge of the diorama instead of running into the ground.
 */
export function isInOpenSky(camera: THREE.PerspectiveCamera, point: THREE.Vector3) {
  const cam = camera.position;
  const dx = point.x - cam.x;
  const dz = point.z - cam.z;
  const horiz = Math.hypot(dx, dz);
  if (horiz < 1e-3) return point.y > SKY_CLEARANCE;
  const ux = dx / horiz;
  const uz = dz / horiz;
  // Distance along the horizontal ray from the camera to the edge of the disc.
  const b = cam.x * ux + cam.z * uz;
  const c = cam.x * cam.x + cam.z * cam.z - DIORAMA_EDGE_RADIUS * DIORAMA_EDGE_RADIUS;
  const disc = b * b - c;
  const tEdge = disc > 0 ? -b + Math.sqrt(disc) : 0;
  if (tEdge <= 0 || tEdge > horiz) {
    // Camera already outside the disc: the whole sight line is sky.
    return point.y > SKY_CLEARANCE;
  }
  const k = tEdge / horiz;
  const yEdge = cam.y + (point.y - cam.y) * k;
  return yEdge > SKY_CLEARANCE;
}

import * as THREE from "three";
import { createSplatMaterial } from "../shaders/splatMaterial";
import { setInstancedColors, setInstancedFloats } from "../utils";

export type SplatSpec = {
  position: THREE.Vector3;
  /** radius of the splat in world units */
  size: number;
  color: string;
  intensity: number;
  phase: number;
};

export function createSplatMesh(specs: SplatSpec[], uTime: { value: number }) {
  const geo = new THREE.PlaneGeometry(1, 1);
  setInstancedColors(geo, specs.map((s) => s.color));
  setInstancedFloats(geo, "aSize", new Float32Array(specs.map((s) => s.size)));
  setInstancedFloats(geo, "aPhase", new Float32Array(specs.map((s) => s.phase)));
  setInstancedFloats(geo, "aIntensity", new Float32Array(specs.map((s) => s.intensity)));

  const mesh = new THREE.InstancedMesh(geo, createSplatMaterial(uTime), specs.length);
  const dummy = new THREE.Object3D();
  specs.forEach((s, i) => {
    dummy.position.copy(s.position);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  return mesh;
}

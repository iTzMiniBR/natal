import * as THREE from "three";
import { COLORS } from "../palette";

/** Number of dynamic point lights evaluated inside the diorama shader. */
export const LIGHT_COUNT = 6;

export type SharedUniforms = {
  uTime: { value: number };
  uCameraPos: { value: THREE.Vector3 };
  uMoonDir: { value: THREE.Vector3 };
  uMoonColor: { value: THREE.Color };
  uSkyColor: { value: THREE.Color };
  uGroundColor: { value: THREE.Color };
  uFogColor: { value: THREE.Color };
  uFogDensity: { value: number };
  uLightPos: { value: THREE.Vector3[] };
  uLightColor: { value: THREE.Color[] };
  uLightIntensity: { value: number[] };
};

export function createSharedUniforms(): SharedUniforms {
  return {
    uTime: { value: 0 },
    uCameraPos: { value: new THREE.Vector3(11, 9, 14) },
    uMoonDir: { value: new THREE.Vector3(0.42, 0.5, -0.76).normalize() },
    uMoonColor: { value: new THREE.Color("#a6b6e2") },
    uSkyColor: { value: new THREE.Color("#6879b3") },
    uGroundColor: { value: new THREE.Color("#2b3463") },
    uFogColor: { value: new THREE.Color(COLORS.fog) },
    uFogDensity: { value: 0.0155 },
    uLightPos: {
      value: Array.from({ length: LIGHT_COUNT }, () => new THREE.Vector3()),
    },
    uLightColor: {
      value: Array.from({ length: LIGHT_COUNT }, () => new THREE.Color("#ffffff")),
    },
    uLightIntensity: { value: new Array<number>(LIGHT_COUNT).fill(0) },
  };
}

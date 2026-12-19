import * as THREE from "three";
import { LIGHT_COUNT, type SharedUniforms } from "./common";

export type DioramaMaterialOptions = {
  /** Vertex color attribute to read. Defaults to "color". */
  colorAttribute?: string;
  /** Thin vertex sway (for foliage). Uses USE_SWAY define. */
  sway?: boolean;
  /** Constant self-illumination added on top of lighting (0 = matte). */
  emissive?: number;
  /** Skip fog (used by the star topper / tiny props). */
  noFog?: boolean;
};

function buildVertexShader(attr: string) {
  return `
uniform float uTime;
attribute vec3 ${attr};

varying vec3 vColor;
varying vec3 vNormalW;
varying vec3 vWorld;

void main() {
  vec3 pos = position;

#ifdef USE_SWAY
  float swayH = max(pos.y, 0.0);
  float sway = sin(uTime * 0.5 + pos.x * 0.55 + pos.z * 0.5) * 0.016 * swayH;
  pos.x += sway;
  pos.z += sway * 0.7;
#endif

  vec4 world = modelMatrix * vec4(pos, 1.0);
  mat3 nrmMat = mat3(modelMatrix);

#ifdef USE_INSTANCING
  world = modelMatrix * instanceMatrix * vec4(pos, 1.0);
  nrmMat = mat3(modelMatrix) * mat3(instanceMatrix);
#endif

  vWorld = world.xyz;
  vNormalW = normalize(nrmMat * normal);
  vColor = ${attr};

  gl_Position = projectionMatrix * viewMatrix * world;
}
`;
}

const FRAGMENT_SHADER = `
uniform vec3 uCameraPos;
uniform vec3 uMoonDir;
uniform vec3 uMoonColor;
uniform vec3 uSkyColor;
uniform vec3 uGroundColor;
uniform vec3 uFogColor;
uniform float uFogDensity;

uniform float uEmissive;
uniform vec3 uLightPos[${LIGHT_COUNT}];
uniform vec3 uLightColor[${LIGHT_COUNT}];
uniform float uLightIntensity[${LIGHT_COUNT}];

varying vec3 vColor;
varying vec3 vNormalW;
varying vec3 vWorld;

void main() {
  vec3 n = normalize(vNormalW);
  vec3 viewDir = normalize(uCameraPos - vWorld);

  // Stylized hemisphere ambient + moon key light
  float hemi = 0.5 + 0.5 * n.y;
  vec3 light = mix(uGroundColor, uSkyColor, hemi);
  light += uMoonColor * max(dot(n, uMoonDir), 0.0) * 1.15;

  // Local colored lights: star, tree glow, cabin window
  for (int i = 0; i < ${LIGHT_COUNT}; i++) {
    vec3 d = uLightPos[i] - vWorld;
    float dist = length(d);
    vec3 L = d / max(dist, 0.0001);
    float att = uLightIntensity[i] / (1.0 + 0.5 * dist * dist);
    light += uLightColor[i] * att * (0.3 + 0.7 * max(dot(n, L), 0.0));
  }

  // Soft rim so silhouettes pop against the night sky
  float rim = pow(1.0 - clamp(dot(n, viewDir), 0.0, 1.0), 3.0);
  light += uSkyColor * rim * 0.35;

  vec3 col = vColor * light;
  col += vColor * uEmissive;

  // Shadow banding: chunky light steps, the final pass dithers the seams.
  col = floor(col * 13.0 + 0.5) / 13.0;

  float camDist = length(uCameraPos - vWorld);
  float fog = 1.0 - exp(-uFogDensity * uFogDensity * camDist * camDist);
  col = mix(col, uFogColor, clamp(fog, 0.0, 1.0));

  gl_FragColor = vec4(col, 1.0);
}
`;

export function createDioramaMaterial(
  shared: SharedUniforms,
  opts: DioramaMaterialOptions = {},
) {
  const attr = opts.colorAttribute ?? "color";
  const defines: Record<string, string | boolean> = {};
  if (opts.sway) defines.USE_SWAY = "";

  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.uTime,
      uCameraPos: shared.uCameraPos,
      uMoonDir: shared.uMoonDir,
      uMoonColor: shared.uMoonColor,
      uSkyColor: shared.uSkyColor,
      uGroundColor: shared.uGroundColor,
      uFogColor: shared.uFogColor,
      uFogDensity: opts.noFog ? { value: 0 } : shared.uFogDensity,
      uLightPos: shared.uLightPos,
      uLightColor: shared.uLightColor,
      uLightIntensity: shared.uLightIntensity,
      uEmissive: { value: opts.emissive ?? 0 },
    },
    defines,
    vertexShader: buildVertexShader(attr),
    fragmentShader: FRAGMENT_SHADER,
    fog: false,
  });
}

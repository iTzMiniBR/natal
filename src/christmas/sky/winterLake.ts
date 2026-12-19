import * as THREE from "three";
import { createForest } from "../scene/forest";
import { createFrozenLake, FROZEN_LAKE } from "../scene/frozenLake";
import { createSnowMounds, createTerrain } from "../scene/terrain";
import type { SharedUniforms } from "../shaders/common";

/** Telescope view borrows the same yard terrain, forest, cabin and lake. */
export function createWinterLake(shared: SharedUniforms) {
  const group = new THREE.Group();
  group.name = "telescopeYard";
  group.add(
    createTerrain(shared),
    createSnowMounds(shared, [{ x: FROZEN_LAKE.x, z: FROZEN_LAKE.z, r: 8.8 }]),
  );

  const forest = createForest(shared, {
    clearings: [{ x: FROZEN_LAKE.x, z: FROZEN_LAKE.z, r: 8.8 }],
  });
  forest.cabinGroup.scale.setScalar(1.1);
  group.add(forest.group);
  group.add(createFrozenLake(shared));

  return group;
}

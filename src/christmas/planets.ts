/** Planets the player has revealed through the telescope, tracked in localStorage. */

export type PlanetId =
  | "mercury"
  | "venus"
  | "mars"
  | "jupiter"
  | "saturn"
  | "uranus"
  | "neptune";

export type Planet = {
  id: PlanetId;
  label: string;
};

export const PLANETS: Planet[] = [
  { id: "mercury", label: "Mercúrio" },
  { id: "venus", label: "Vênus" },
  { id: "mars", label: "Marte" },
  { id: "jupiter", label: "Júpiter" },
  { id: "saturn", label: "Saturno" },
  { id: "uranus", label: "Urano" },
  { id: "neptune", label: "Netuno" },
];

const STORAGE_KEY = "noelume.planets.v1";

export function loadDiscoveredPlanets(): PlanetId[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const known = new Set(PLANETS.map((planet) => planet.id));
    return parsed.filter(
      (id): id is PlanetId => typeof id === "string" && known.has(id as PlanetId),
    );
  } catch {
    return [];
  }
}

export function saveDiscoveredPlanets(found: PlanetId[]) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(found));
  } catch {
    // Storage can be unavailable (private mode); the session still works.
  }
}

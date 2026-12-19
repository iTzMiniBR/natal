/** Secrets the player can find around the diorama, tracked in localStorage. */

export type SecretId =
  | "cabin"
  | "globe"
  | "sky"
  | "leo"
  | "radio"
  | "wish"
  | "sign"
  | "supernova"
  | "nerd";

export type Secret = {
  id: SecretId;
  label: string;
};

export const SECRETS: Secret[] = [
  { id: "cabin", label: "Janela da cabana" },
  { id: "globe", label: "Globo de neve" },
  { id: "sky", label: "Telescópio" },
  { id: "leo", label: "Constelação de Leão" },
  { id: "radio", label: "Rádio" },
  { id: "wish", label: "Estrela cadente" },
  { id: "sign", label: "Feliz 2027" },
  { id: "supernova", label: "Supernova" },
  { id: "nerd", label: "Nerd" },
];

const STORAGE_KEY = "noelume.secrets.v1";

export function loadSecrets(): SecretId[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const known = new Set(SECRETS.map((secret) => secret.id));
    return parsed.filter((id): id is SecretId => typeof id === "string" && known.has(id as SecretId));
  } catch {
    return [];
  }
}

export function saveSecrets(found: SecretId[]) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(found));
  } catch {
    // Storage can be unavailable (private mode); the session still works.
  }
}

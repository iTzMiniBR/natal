/**
 * Star map for the Leo constellation, traced from the reference sky chart.
 * The lion lies almost horizontally: tail at the left, body across the
 * middle, and the sickle rising at the upper right.
 */
export type LeoStar = {
  id: string;
  name: string;
  quality: string;
  quote: string;
  /** Core tint (snapped by the pixel post-process). */
  color: string;
  /** Halo tint. */
  glow: string;
  /** Relative core size. */
  size: number;
  x: number;
  y: number;
  interactive: boolean;
};

type RawStar = {
  id: string;
  name: string;
  /** Pixel position over a 460x310 reference drawing. */
  px: number;
  py: number;
  color: string;
  glow: string;
  size: number;
  interactive?: boolean;
  quality?: string;
  quote?: string;
};

const RAW_STARS: RawStar[] = [
  {
    id: "regulus",
    name: "Regulus",
    px: 376.3,
    py: 261.9,
    color: "#e7eeff",
    glow: "#86e3e0",
    size: 2.2,
    interactive: true,
    quality: "Liderança",
    quote: "Brilha no peito do Leão e mostra o caminho: quem lidera com o coração ilumina quem está por perto.",
  },
  {
    id: "denebola",
    name: "Denebola",
    px: 19.1,
    py: 211.4,
    color: "#ffe89b",
    glow: "#f7c94f",
    size: 2.35,
    interactive: true,
    quality: "Coragem",
    quote: "Na ponta da cauda, lembra que seguir em frente mesmo com medo também é um ato de bravura.",
  },
  {
    id: "algieba",
    name: "Algieba",
    px: 329.3,
    py: 144.4,
    color: "#ffe89b",
    glow: "#f0a833",
    size: 2.0,
    interactive: true,
    quality: "Generosidade",
    quote: "O ouro da juba de Leão: tudo o que se reparte vira luz que não se apaga.",
  },
  {
    id: "zosma",
    name: "Zosma",
    px: 145.2,
    py: 132.9,
    color: "#86e3e0",
    glow: "#33a5b8",
    size: 1.95,
    interactive: true,
    quality: "Criatividade",
    quote: "Onde o Leão ganha asas — toda ideia nova nasce de um traço de ousadia.",
  },
  {
    id: "chertan",
    name: "Chertan",
    px: 141.1,
    py: 208.1,
    color: "#ffffff",
    glow: "#a6b6e2",
    size: 1.55,
    interactive: true,
    quality: "Determinação",
    quote: "Duas estrelas, uma só vontade: o brilho de quem não desiste no meio do caminho.",
  },
  {
    id: "adhafera",
    name: "Adhafera",
    px: 337.7,
    py: 94.0,
    color: "#e7eeff",
    glow: "#a6b6e2",
    size: 1.45,
  },
  {
    id: "eta",
    name: "Eta Leonis",
    px: 376.6,
    py: 186.5,
    color: "#e7eeff",
    glow: "#a6b6e2",
    size: 1.35,
  },
  {
    id: "mu",
    name: "Mu Leonis",
    px: 416.2,
    py: 48.1,
    color: "#ffe89b",
    glow: "#f0a833",
    size: 1.5,
    interactive: true,
    quality: "Presença",
    quote: "Ponto de luz na juba: até o menor brilho ajuda a desenhar o Leão inteiro.",
  },
  {
    id: "epsilon",
    name: "Epsilon Leonis",
    px: 440.8,
    py: 80.1,
    color: "#ffe89b",
    glow: "#f7c94f",
    size: 1.4,
    interactive: true,
    quality: "Esperança",
    quote: "No alto da cabeça do Leão, lembra que sempre existe um novo começo no horizonte.",
  },
];

const SCALE = 0.28;
const CENTER_X = 230;
const CENTER_Y = 155;

export const LEO_STARS: LeoStar[] = RAW_STARS.map((s) => ({
  id: s.id,
  name: s.name,
  quality: s.quality ?? "",
  quote: s.quote ?? "",
  color: s.color,
  glow: s.glow,
  size: s.size,
  x: (s.px - CENTER_X) * SCALE,
  y: (CENTER_Y - s.py) * SCALE,
  interactive: s.interactive ?? false,
}));

export const LEO_STAR_BY_ID: Record<string, LeoStar> = Object.fromEntries(
  LEO_STARS.map((s) => [s.id, s]),
);

/** Stick figure traced from the reference: tail triangle, belly line,
 *  sickle rising from Algieba, and the short mane hook at the top. */
export const LEO_EDGES: [string, string][] = [
  ["denebola", "zosma"],
  ["zosma", "algieba"],
  ["algieba", "adhafera"],
  ["adhafera", "mu"],
  ["mu", "epsilon"],
  ["algieba", "eta"],
  ["eta", "regulus"],
  ["denebola", "chertan"],
  ["chertan", "regulus"],
];

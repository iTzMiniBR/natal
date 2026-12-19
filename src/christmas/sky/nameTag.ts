import * as THREE from "three";

export const NAME_TAG_WIDTH = 16.5;
export const NAME_TAG_HEIGHT = 5.2;
export const NAME_TAG_CANVAS_W = 512;
export const NAME_TAG_CANVAS_H = 160;

export function drawNameTag(
  canvas: HTMLCanvasElement,
  texture: THREE.CanvasTexture,
  text: string,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = NAME_TAG_CANVAS_W;
  const h = NAME_TAG_CANVAS_H;
  ctx.clearRect(0, 0, w, h);

  const padX = 20;
  const padY = 22;
  const r = 16;
  ctx.beginPath();
  ctx.moveTo(padX + r, padY);
  ctx.lineTo(w - padX - r, padY);
  ctx.quadraticCurveTo(w - padX, padY, w - padX, padY + r);
  ctx.lineTo(w - padX, h - padY - r);
  ctx.quadraticCurveTo(w - padX, h - padY, w - padX - r, h - padY);
  ctx.lineTo(padX + r, h - padY);
  ctx.quadraticCurveTo(padX, h - padY, padX, h - padY - r);
  ctx.lineTo(padX, padY + r);
  ctx.quadraticCurveTo(padX, padY, padX + r, padY);
  ctx.closePath();

  ctx.fillStyle = "rgba(5, 6, 28, 0.35)";
  ctx.fillRect(padX + 6, padY + 8, w - padX * 2, h - padY * 2);
  ctx.fillStyle = "#fcf2dc";
  ctx.fill();
  ctx.strokeStyle = "#4a2a17";
  ctx.lineWidth = 7;
  ctx.stroke();

  ctx.strokeStyle = "rgba(201, 154, 84, 0.55)";
  ctx.lineWidth = 2;
  ctx.strokeRect(padX + 12, padY + 12, w - (padX + 12) * 2, h - (padY + 12) * 2);

  ctx.fillStyle = "#3a2b24";
  ctx.font = '700 88px "Caveat", "Segoe Script", "Bradley Hand", cursive';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, w / 2, h / 2 + 2, w - 76);

  texture.needsUpdate = true;
}

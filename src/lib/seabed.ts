/**
 * Fond marin, autour du récif : des algues ASCII sur les bords, balancées par le courant, et un
 * coffre qui s'ouvre à l'approche du curseur (ou d'un doigt) en laissant échapper des bulles.
 */

interface Kelp {
  /** Position horizontale, en fraction de la largeur. */
  u: number;
  rows: number;
  phase: number;
  alpha: number;
}

const SIZE = 13;
const CELL = SIZE * 0.6;
const LINE = SIZE * 1.1;
/** Place du coffre, en fraction de la largeur : à gauche, loin du bouton du chatbot. */
export const CHEST_U = 0.24;
/** Demi-largeur du coffre, en px : le récif lui laisse la place. */
export const CHEST_HALF = 48;
const CHEST_REACH = 75;
/** Le coffre reste ouvert ce temps (s) après le départ du curseur. */
const CHEST_LINGER = 1.6;
const CLOSED = [' _________ ', '/_________\\', '|___[#]___|', '|_________|'];
const OPEN = [' _________ ', '/_________\\', '           ', '\\         /', '|___[#]___|', '|_________|'];
/** Ce qui brille dans le coffre ouvert, sur la rangée du trésor. */
const GOLD = '*°$*°*$';

const rand = (min: number, max: number) => min + Math.random() * (max - min);

export class Seabed {
  private kelps: Kelp[] = [];
  private width = 0;
  /** Temps d'ouverture restant : le coffre est ouvert tant qu'il est positif. */
  private open = 0;

  resize(width: number) {
    if (this.width === width) return;
    this.width = width;
    const perSide = Math.max(3, Math.min(9, Math.round(width / 160)));
    if (this.kelps.length === perSide * 2) return;
    this.kelps = Array.from({ length: perSide * 2 }, (_, i) => {
      // Les plus hautes au bord, de plus en plus basses vers le centre.
      const inward = (Math.floor(i / 2) + rand(0.1, 0.9)) / perSide;
      const u = 0.008 + inward * 0.12;
      return {
        u: i % 2 ? 1 - u : u,
        rows: Math.round((1 - inward * 0.6) * rand(12, 20)),
        phase: rand(0, 6.28),
        alpha: rand(0.35, 0.75),
      };
    });
  }

  /** Suit le pointeur (px écran) ; appelle `onOpen` avec le point de sortie des bulles (px écran). */
  step(dt: number, base: number, pointer: { x: number; y: number } | null, onOpen: (x: number, y: number) => void) {
    const x = this.width * CHEST_U;
    const y = base - LINE * 2;
    const near = !!pointer && Math.hypot(pointer.x - x, pointer.y - y) < CHEST_REACH;
    if (near) {
      if (this.open <= 0) onOpen(x, y - LINE);
      this.open = CHEST_LINGER;
    } else this.open = Math.max(0, this.open - dt);
  }

  draw(
    ctx: CanvasRenderingContext2D,
    opts: { base: number; viewHeight: number; time: number; font: string; kelp: string; wood: string; gold: string },
  ) {
    const { base, viewHeight, time: t, font } = opts;
    if (base < -20 || base - LINE * 22 > viewHeight) return;
    ctx.font = `${SIZE}px ${font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = opts.kelp;
    for (const k of this.kelps) {
      for (let row = 0; row < k.rows; row++) {
        // L'onde remonte la tige ; le pied ne bouge pas.
        const wave = t * 1.1 + k.phase - row * 0.45;
        const x = k.u * this.width + Math.sin(wave) * CELL * 1.4 * (row / k.rows + 0.1);
        const leaf = row % 3 === 1;
        const glyph = Math.cos(wave) > 0 ? (leaf ? '}' : ')') : leaf ? '{' : '(';
        ctx.globalAlpha = k.alpha * (1 - (row / k.rows) * 0.55);
        ctx.fillText(glyph, x, base - LINE * (row + 0.5));
      }
    }

    const lines = this.open > 0 ? OPEN : CLOSED;
    const cx = this.width * CHEST_U;
    const rowY = (row: number) => base - LINE * (lines.length - row - 0.4);
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = opts.wood;
    lines.forEach((line, row) => {
      [...line].forEach((c, i) => {
        if (c !== ' ') ctx.fillText(c, cx + (i - (line.length - 1) / 2) * CELL, rowY(row));
      });
    });
    if (this.open > 0) {
      ctx.fillStyle = opts.gold;
      ctx.globalAlpha = 0.12;
      ctx.beginPath();
      ctx.ellipse(cx, rowY(2.8), CELL * 8, LINE * 2, 0, 0, Math.PI * 2);
      ctx.fill();
      [...GOLD].forEach((c, i) => {
        ctx.globalAlpha = 0.65 + 0.35 * Math.sin(t * 5 + i * 2);
        ctx.fillText(c, cx + (i - (GOLD.length - 1) / 2) * CELL, rowY(3));
      });
    }
  }
}

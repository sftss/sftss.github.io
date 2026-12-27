/**
 * Baudroie des profondeurs : sa petite lumière suit la souris de loin. Si la souris s'arrête,
 * le poisson se devine derrière, éclairé par son leurre ; il s'efface au premier mouvement
 * de la souris ou de la page.
 */

const SIZE = 16;
const CELL = SIZE * 0.6;
const LINE = SIZE * 1.1;
/** Le poisson regarde vers la droite ; il est retourné pour regarder à gauche. */
const BODY = [
  '      __.-------.__      ',
  "\\\\  .'             '.    ",
  ' \\\\/    ~      (o)   \\   ',
  '  >   ~  ))        _.-VvV',
  " //\\    ~       <´       ",
  "//  '.           '-.^^^^'",
  "      '--._______.--'    ",
];
const MIRROR: Record<string, string> = { '/': '\\', '\\': '/', '(': ')', ')': '(', '<': '>', '>': '<', '´': '`' };
/** Le leurre pend devant la gueule : sa place par rapport au centre du corps, en px. */
const LURE = { x: 158, y: -58 };
/** Distance gardée entre le leurre et la souris. */
const GAP = 90;
/** Immobilité (s) avant que le poisson n'apparaisse. */
const PATIENCE = 1.2;
/** Discret : il passe derrière le texte. */
const BODY_ALPHA = 0.7;
/** Place nécessaire à droite de la souris pour que le poisson y tienne. */
const ROOM = 380;

export class Angler {
  /** Position du leurre à l'écran. */
  private x = NaN;
  private y = NaN;
  private dir: 1 | -1 = 1;
  private presence = 0;
  private reveal = 0;
  private still = 0;
  private lastX = 0;
  private lastY = 0;
  private lastScroll = 0;

  /** `depth` va de 0 (eaux claires) à 1 (abysses) ; `pointer` est nul sans souris. */
  step(dt: number, pointer: { x: number; y: number } | null, depth: number, width: number, scroll: number) {
    const active = !!pointer && depth > 0;
    this.presence += ((active ? depth : 0) - this.presence) * Math.min(1, dt * 2);
    // Défiler compte comme un mouvement, même si la souris ne bouge pas.
    const scrolled = Math.abs(scroll - this.lastScroll) > 0.5;
    this.lastScroll = scroll;
    if (!pointer) {
      this.still = 0;
      this.reveal = Math.max(0, this.reveal - dt * 3);
      return;
    }
    const moved = scrolled || Math.hypot(pointer.x - this.lastX, pointer.y - this.lastY) >= 3;
    this.still = moved ? 0 : this.still + dt;
    if (this.still === 0) {
      this.lastX = pointer.x;
      this.lastY = pointer.y;
    }
    const shown = active && this.still > PATIENCE;
    this.reveal = Math.min(1, Math.max(0, this.reveal + dt * (shown ? 0.8 : -3)));

    // Il vient de la droite, où la page est vide, sauf si la place manque ; il ne se retourne que dans le noir.
    if (this.reveal === 0) this.dir = width - pointer.x < ROOM ? 1 : -1;
    const tx = pointer.x - this.dir * GAP;
    const ty = pointer.y - 20;
    if (Number.isNaN(this.x) || this.presence < 0.02) {
      this.x = tx - this.dir * 260;
      this.y = ty + 120;
    }
    const follow = 1 - Math.exp(-dt * 1.1);
    this.x += (tx - this.x) * follow;
    this.y += (ty - this.y) * follow;
  }

  draw(ctx: CanvasRenderingContext2D, opts: { time: number; font: string; body: string; glow: string }) {
    if (this.presence < 0.02 || Number.isNaN(this.x)) return;
    const { time: t, dir, presence } = { time: opts.time, dir: this.dir, presence: this.presence };
    const x = this.x + Math.sin(t * 0.9) * 5;
    const y = this.y + Math.sin(t * 1.3) * 6;

    if (this.reveal > 0.01) {
      const cx = x - dir * LURE.x;
      const cy = y - LURE.y;
      const alpha = BODY_ALPHA * this.reveal * presence;
      ctx.font = `${SIZE}px ${opts.font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = opts.body;
      ctx.strokeStyle = opts.body;
      BODY.forEach((line, row) => {
        [...line].forEach((c, i) => {
          if (c === ' ') return;
          const gx = cx + dir * (i - (line.length - 1) / 2) * CELL;
          const gy = cy + (row - (BODY.length - 1) / 2) * LINE;
          // La lumière du leurre s'éteint vers la queue.
          ctx.globalAlpha = alpha * Math.max(0.35, 1 - Math.hypot(gx - x, gy - y) / 420);
          ctx.fillText(dir === 1 ? c : (MIRROR[c] ?? c), gx, gy);
        });
      });
      // La tige du leurre, du front jusqu'à la lumière.
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx + dir * 38, cy - LINE * 3);
      ctx.quadraticCurveTo(cx + dir * 98, cy - LINE * 6.5, x, y);
      ctx.stroke();
    }

    const pulse = 0.85 + 0.15 * Math.sin(t * 2.4);
    ctx.fillStyle = opts.glow;
    for (const [r, a] of [[26, 0.07], [13, 0.16], [6, 0.35], [2.8, 1]]) {
      ctx.globalAlpha = a * pulse * presence;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

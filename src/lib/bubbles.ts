/**
 * Bulles : le tracé commun, celles qui remontent dans les marges de l'accueil et éclatent au
 * contact du curseur (ou d'un doigt), et la bouffée qui traverse l'écran d'un bord à l'autre.
 */

interface Bubble {
  x: number;
  /** Position dans la page, en px : on passe devant en défilant. */
  y: number;
  r: number;
  speed: number;
  phase: number;
  /** Bulle isolée des marges, par opposition à celles du coffre. */
  ambient: boolean;
}

interface Drop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  glyph: string;
}

export interface BubbleView {
  width: number;
  height: number;
  scroll: number;
  /** Largeur libre de chaque côté du contenu. */
  margin: number;
}

/** Secondes entre deux bulles isolées (tirage dans l'intervalle). */
const EVERY: [number, number] = [8, 16];
const MAX_AMBIENT = 2;
/** Les bulles isolées se devinent à peine ; celles du coffre répondent à un geste et se voient mieux. */
const AMBIENT_ALPHA = 0.28;
const CHEST_ALPHA = 0.7;
/** En dessous, la marge est trop étroite : les bulles passent n'importe où, derrière le texte. */
const MIN_MARGIN = 70;
/** Tolérance autour de la bulle pour l'éclater, en px. */
const REACH = 8;

const rand = (min: number, max: number) => min + Math.random() * (max - min);

/** Un rond, un intérieur à peine teinté et un reflet, dans les couleurs courantes du contexte. */
export function paintBubble(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, alpha: number) {
  ctx.lineWidth = Math.max(1, r * 0.08);
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = alpha * 0.14;
  ctx.fill();
  if (r < 4) return;
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.68, Math.PI * 1.08, Math.PI * 1.42);
  ctx.stroke();
}

export class Bubbles {
  items: Bubble[] = [];
  drops: Drop[] = [];
  private wait = 2;

  /** `pointer` est en coordonnées de page. */
  step(dt: number, view: BubbleView, pointer: { x: number; y: number } | null) {
    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = rand(...EVERY);
      if (this.items.filter((b) => b.ambient).length < MAX_AMBIENT) this.spawn(view);
    }

    this.items = this.items.filter((b) => {
      b.phase += dt * 1.8;
      b.y -= b.speed * dt;
      b.x += Math.cos(b.phase) * 14 * dt;
      if (pointer && Math.hypot(b.x - pointer.x, b.y - pointer.y) < b.r + REACH) {
        this.pop(b);
        return false;
      }
      // Sortie par le haut, ou laissée loin derrière par le défilement.
      return b.y > view.scroll - b.r * 2 && b.y < view.scroll + view.height * 2;
    });

    this.drops = this.drops.filter((d) => {
      d.age += dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.vx *= Math.exp(-dt * 3);
      d.vy = d.vy * Math.exp(-dt * 3) - 20 * dt;
      return d.age < d.life;
    });
  }

  /** Une poignée de petites bulles depuis un point de la page. */
  release(x: number, y: number, count: number) {
    for (let i = 0; i < count; i++) {
      this.items.push({
        x: x + rand(-24, 24),
        y: y + rand(-6, 14),
        r: rand(2, 7),
        speed: rand(45, 110),
        phase: rand(0, 6.28),
        ambient: false,
      });
    }
  }

  draw(ctx: CanvasRenderingContext2D, view: BubbleView, color: string, font: string) {
    if (!this.items.length && !this.drops.length) return;
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    // Encore plus pâles quand elles passent derrière le texte.
    const dim = view.margin >= MIN_MARGIN ? 1 : 0.6;
    for (const b of this.items) {
      const y = b.y - view.scroll;
      if (y < -b.r * 2 || y > view.height + b.r * 2) continue;
      paintBubble(ctx, b.x, y, b.r, dim * (b.ambient ? AMBIENT_ALPHA : CHEST_ALPHA));
    }
    if (!this.drops.length) return;
    ctx.font = `14px ${font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const d of this.drops) {
      ctx.globalAlpha = 0.6 * (1 - d.age / d.life);
      ctx.fillText(d.glyph, d.x, d.y - view.scroll);
    }
  }

  private spawn({ width, height, scroll, margin }: BubbleView) {
    const r = rand(6, 13);
    const pad = r + 10;
    let x = rand(pad, width - pad);
    if (margin >= MIN_MARGIN) {
      x = rand(pad, margin - pad);
      if (Math.random() < 0.5) x = width - x;
    }
    this.items.push({ x, y: scroll + height + r, r, speed: rand(38, 62), phase: rand(0, 6.28), ambient: true });
  }

  /** La bulle éclate en petits glyphes projetés tout autour. */
  private pop(b: Bubble) {
    const count = Math.round(5 + b.r / 3);
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + rand(-0.2, 0.2);
      const speed = rand(50, 110);
      this.drops.push({
        x: b.x + Math.cos(angle) * b.r,
        y: b.y + Math.sin(angle) * b.r,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        age: 0,
        life: rand(0.4, 0.8),
        glyph: i % 2 ? '°' : '·',
      });
    }
  }
}

/** Une bouffée de bulles qui traverse l'écran de bas en haut en `duration` secondes. */
export class Rush {
  private items: { u: number; r: number; start: number; phase: number; alpha: number }[];
  private duration: number;

  constructor(count: number, duration: number) {
    this.duration = duration;
    this.items = Array.from({ length: count }, () => ({
      u: Math.random(),
      r: 4 + Math.random() ** 3 * 34,
      start: Math.random() * 0.45,
      phase: rand(0, 6.28),
      alpha: rand(0.45, 0.95),
    }));
  }

  /** Dessine l'instant `t` (en s) ; renvoie faux une fois la bouffée passée. */
  draw(ctx: CanvasRenderingContext2D, width: number, height: number, t: number) {
    const u = t / this.duration;
    for (const b of this.items) {
      const k = (u - b.start) / 0.55;
      if (k <= 0 || k >= 1) continue;
      const x = b.u * width + Math.sin(t * 4 + b.phase) * 10;
      paintBubble(ctx, x, height + b.r - k * (height + b.r * 2), b.r, b.alpha * Math.min(1, (1 - k) * 4));
    }
    return u < 1;
  }
}

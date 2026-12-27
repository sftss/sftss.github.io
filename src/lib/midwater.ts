/**
 * Eau du milieu et du fond de l'accueil, dans un seul canvas fixe :
 *  - neige marine : des particules qui descendent, en parallaxe avec le défilement ;
 *  - méduses ASCII : elles dérivent dans les marges des sections du milieu ;
 *  - coraux : un récif au bas de la page, qui ondule et dont les polypes s'allument au curseur ;
 *  - fond marin : des algues et un coffre autour du récif ;
 *  - bulles isolées dans les marges, à éclater, et baudroie dont la lumière suit la souris au fond ;
 *  - plancton bioluminescent : il apparaît progressivement à partir d'une section
 *    et s'allume au passage du curseur (ou d'un doigt), en laissant une traînée.
 * Les méduses et le plancton vivent en coordonnées de page : on passe devant en défilant.
 * En mouvement réduit, une image fixe redessinée au défilement.
 */

import { Angler } from './angler';
import { Bubbles, type BubbleView } from './bubbles';
import { CORAL, Reef } from './reef';
import { CHEST_HALF, CHEST_U, Seabed } from './seabed';
import { isLite, maxDpr, onLite } from './quality';

export interface MidwaterAnchors {
  /** La neige apparaît en arrivant sur cet élément. */
  snow: HTMLElement;
  /** Les méduses vivent entre le haut de `jellyFrom` et le haut de `jellyTo`. */
  jellyFrom: HTMLElement;
  jellyTo: HTMLElement;
  /** Le plancton commence ici et va jusqu'en bas de la page. */
  plankton: HTMLElement;
}

export interface MidwaterColors {
  snow: string;
  jelly: string;
  glow: string;
  bubble: string;
  /** Teintes des coraux, dans l'ordre de CORAL. */
  coral: string[];
}

interface Flake {
  x: number;
  y: number;
  size: number;
  speed: number;
  phase: number;
  alpha: number;
}

interface Mote {
  x: number;
  /** Position dans la page, en px : elle ne bouge pas quand la hauteur de la page change. */
  y: number;
  phase: number;
  speed: number;
  size: number;
  base: number;
  glow: number;
}

interface Jelly {
  /** Fraction de la largeur visée ; x est la position réelle, poussée par le curseur. */
  home: number;
  x: number;
  /** Position verticale en pixels de page : elle ne bouge pas quand la bande change de hauteur. */
  y: number;
  /** Opacité d'apparition, qui rattrape sa cible en douceur (bords de la bande). */
  fade: number;
  scale: number;
  phase: number;
  /** Écart horizontal causé par le curseur, qui se résorbe. */
  push: number;
  /** Atténuation quand la méduse passe derrière le texte (écran étroit). */
  dim: number;
}

const GLOW_RADIUS = 70;
const GLOW_FADE = 1.3;
/** Étincelles spontanées : probabilité par point et par seconde, et intensité tirée entre ces bornes. */
const SPARK_RATE = 0.012;
const SPARK_MIN = 0.35;
const SPARK_MAX = 0.9;
/** Éclosion : un groupe de points s'allume d'un coup, toutes les BURST_EVERY secondes (tirage dans l'intervalle). */
const BURST_EVERY: [number, number] = [2, 6];
const BURST_RADIUS = 90;
const SNOW_PARALLAX = 0.35;
/** Cloche de la méduse : une ligne par rangée, centrée. */
const BELL = ['.-~~~-.', "/ '   ' \\", '( .   . )', "'~^~^~^~'"];
/** Colonnes des tentacules, relatives au centre, et leur longueur en rangées. */
const TENTACLES: [number, number][] = [
  [-3, 5],
  [-1, 7],
  [1, 6],
  [3, 5],
];

const smooth = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

export class Midwater {
  private ctx: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  private flakes: Flake[] = [];
  private motes: Mote[] = [];
  private jellies: Jelly[] = [];
  private reef = new Reef();
  private seabed = new Seabed();
  private bubbles = new Bubbles();
  private angler = new Angler();
  /** Durée de la dernière image, en secondes. */
  private dt = 0;
  private snowTop = 0;
  private jellyTop = 0;
  private jellyBottom = 0;
  private planktonTop = 0;
  /** Instant (en s) de la prochaine éclosion de plancton. */
  private nextBurst = 0;
  private pageBottom = 0;
  private containerWidth = 0;
  private colors: MidwaterColors = { snow: '#9aa', jelly: '#c9b', glow: '#7ee', bubble: '#7ce', coral: ['#ee7', '#e97', '#e66', '#b9e', '#7c9', '#79e'] };
  private font = 'ui-monospace, monospace';
  /** Position du pointeur à l'écran : la page défile dessous, on convertit à chaque image. */
  private pointer: { x: number; y: number; mouse: boolean } | null = null;
  private raf = 0;
  private last = 0;
  private time = 0;
  private disposed = false;
  private reduced = matchMedia('(prefers-reduced-motion: reduce)');
  private pageObserver: ResizeObserver;
  private stopLite: () => void;

  constructor(
    private canvas: HTMLCanvasElement,
    private anchors: MidwaterAnchors,
  ) {
    this.ctx = canvas.getContext('2d')!;
    this.font = getComputedStyle(canvas).fontFamily || this.font;
    // La hauteur de la page change (images, filtres de projets) : on recale les zones.
    this.pageObserver = new ResizeObserver(() => this.layout());
    this.pageObserver.observe(document.body);
    addEventListener('resize', this.onResize, { passive: true });
    addEventListener('scroll', this.onScroll, { passive: true });
    addEventListener('pointermove', this.onPointer, { passive: true });
    addEventListener('pointerdown', this.onPointer, { passive: true });
    addEventListener('pointerup', this.onRelease, { passive: true });
    addEventListener('pointercancel', this.onRelease, { passive: true });
    document.documentElement.addEventListener('pointerleave', this.onLeave);
    this.reduced.addEventListener('change', this.onMotion);
    // Machine lente : moitié moins de particules et pas de double résolution.
    this.stopLite = onLite(this.onResize);
    this.onResize();
    this.schedule();
  }

  setColors(colors: MidwaterColors) {
    this.colors = colors;
    if (this.reduced.matches) this.draw();
  }

  destroy() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.pageObserver.disconnect();
    this.stopLite();
    removeEventListener('resize', this.onResize);
    removeEventListener('scroll', this.onScroll);
    removeEventListener('pointermove', this.onPointer);
    removeEventListener('pointerdown', this.onPointer);
    removeEventListener('pointerup', this.onRelease);
    removeEventListener('pointercancel', this.onRelease);
    document.documentElement.removeEventListener('pointerleave', this.onLeave);
    this.reduced.removeEventListener('change', this.onMotion);
  }

  // ── mise en place ─────────────────────────────────────────────────

  private onResize = () => {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    if (width < 1 || height < 1) return;
    // Des points flous : 1,5 suffit, et c'est 45 % de pixels en moins qu'en 2.
    const dpr = maxDpr(1.5);
    const sx = this.width ? width / this.width : 1;
    const sy = this.height ? height / this.height : 1;
    this.width = width;
    this.height = height;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Neige : densité constante, positions gardées à l'échelle.
    for (const f of this.flakes) {
      f.x *= sx;
      f.y *= sy;
    }
    const flakes = Math.round(Math.min(320, Math.max(90, (width * height) / 5000)) * this.density());
    while (this.flakes.length < flakes) this.flakes.push(this.flake(Math.random() * height));
    this.flakes.length = flakes;
    this.layout();
  };

  /** Part de la population de particules conservée selon la machine. */
  private density() {
    return isLite() ? 0.5 : 1;
  }

  /** Recalcule les zones en coordonnées de page et ajuste la population du plancton. */
  private layout() {
    const top = (el: HTMLElement) => el.getBoundingClientRect().top + scrollY;
    const { snow, jellyFrom, jellyTo, plankton } = this.anchors;
    this.snowTop = top(snow);
    this.jellyTop = top(jellyFrom);
    this.jellyBottom = Math.max(this.jellyTop + 1, top(jellyTo));
    this.planktonTop = top(plankton);
    this.pageBottom = Math.max(this.planktonTop + 1, document.documentElement.scrollHeight);
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    this.containerWidth = Math.min(this.width - 3 * rem, 68 * rem);

    // Le plancton garde sa place : seuls ceux qui tombent hors de la page s'en vont, et l'on
    // complète au hasard dans la zone si elle s'est agrandie.
    const span = this.pageBottom - this.planktonTop;
    const motes = Math.round(Math.min(1400, Math.max(80, (this.width * span) / 2600)) * this.density());
    this.motes = this.motes.filter((m) => m.y <= this.pageBottom);
    if (this.motes.length > motes) this.motes.length = motes;
    while (this.motes.length < motes) this.motes.push(this.mote(this.planktonTop + Math.random() * span));

    this.reef.resize(this.width, { u: CHEST_U, half: CHEST_HALF });
    this.seabed.resize(this.width);

    if (!this.jellies.length) {
      this.seedJellies();
    }
    this.placeJellies();
    // Un filtre de projets change la hauteur de la bande : les méduses gardent leur place,
    // et celles qui se retrouvent dehors s'effacent d'elles-mêmes (voir step).
    if (this.reduced.matches) {
      for (const j of this.jellies) {
        j.y = this.wrapJelly(j.y);
        j.fade = this.edgeFade(j.y);
      }
      this.draw();
    }
  }

  private flake(y: number): Flake {
    return {
      x: Math.random() * this.width,
      y,
      // Un flocon sur six est un agrégat : plus gros, plus lent, plus pâle.
      ...(Math.random() < 1 / 6
        ? { size: 2.6 + Math.random() * 1.6, speed: 3 + Math.random() * 5, alpha: 0.2 + Math.random() * 0.2 }
        : { size: 1.2 + Math.random() * 1.4, speed: 5 + Math.random() * 10, alpha: 0.35 + Math.random() * 0.4 }),
      phase: Math.random() * Math.PI * 2,
    };
  }

  private mote(y: number): Mote {
    return {
      x: Math.random() * this.width,
      y,
      phase: Math.random() * Math.PI * 2,
      speed: 4 + Math.random() * 8,
      size: 0.8 + Math.random() * 1.6,
      base: 0.06 + Math.random() * 0.14,
      glow: 0,
    };
  }

  /** Quatre méduses réparties dans la bande, en alternant marge gauche et marge droite. */
  private seedJellies() {
    const count = 4;
    const band = this.jellyBottom - this.jellyTop;
    for (let i = 0; i < count; i++) {
      const u = (i + 0.3 + Math.random() * 0.4) / count;
      const y = this.jellyTop + u * (this.jellyBottom - this.jellyTop);
      this.jellies.push({
        home: i % 2 === 0 ? 0 : 1,
        x: 0,
        y,
        fade: this.edgeFade(y),
        scale: 0.85 + Math.random() * 0.35,
        phase: Math.random() * Math.PI * 2,
        push: 0,
        dim: 1,
      });
    }
  }

  /** Dans les marges si elles sont assez larges ; sinon n'importe où, atténuées, derrière le texte. */
  private placeJellies() {
    const margin = (this.width - this.containerWidth) / 2;
    const roomy = margin >= 150;
    for (const [i, j] of this.jellies.entries()) {
      if (roomy) {
        const centre = margin / 2;
        j.x = j.home === 0 ? centre : this.width - centre;
        j.dim = 1;
      } else {
        j.x = this.width * (0.15 + 0.7 * ((i * 0.37 + j.home * 0.5) % 1));
        j.dim = 0.4;
      }
    }
  }

  /** Opacité visée selon la place dans la bande : fondu aux deux bords. */
  private edgeFade(y: number) {
    const band = this.jellyBottom - this.jellyTop;
    const u = (y - this.jellyTop) / band;
    return smooth(Math.min(u + 0.05, 1.05 - u) / 0.15);
  }

  /** Ramène dans la bande une méduse qui en est sortie (mouvement réduit, image fixe). */
  private wrapJelly(y: number) {
    const band = this.jellyBottom - this.jellyTop;
    return this.jellyTop + ((((y - this.jellyTop) % band) + band) % band);
  }

  // ── boucle ────────────────────────────────────────────────────────

  private schedule() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (this.disposed) return;
    if (this.reduced.matches) {
      this.draw();
      return;
    }
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  private frame = (now: number) => {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.time += dt;
    this.dt = dt;
    this.step(dt);
    this.draw();
    this.raf = requestAnimationFrame(this.frame);
  };

  private step(dt: number) {
    const { height: H, time: t } = this;
    for (const f of this.flakes) {
      f.y += f.speed * dt;
      f.x += Math.sin(t * 0.5 + f.phase) * 4 * dt;
      if (f.y > H + 4) Object.assign(f, this.flake(-4));
    }

    const fade = Math.exp(-dt / GLOW_FADE);
    const p = this.pointer && { x: this.pointer.x, y: this.pointer.y + scrollY };
    for (const m of this.motes) {
      // Remontée lente et balancement, comme de la neige marine à l'envers.
      m.y -= m.speed * dt;
      m.x += Math.sin(t * 0.6 + m.phase) * 6 * dt;
      if (m.y < this.planktonTop) Object.assign(m, this.mote(this.pageBottom));
      m.glow *= fade;
      if (p) {
        const d = Math.hypot(m.x - p.x, m.y - p.y);
        if (d < GLOW_RADIUS) m.glow = Math.max(m.glow, 0.75 * (1 - d / GLOW_RADIUS) ** 2);
      }
      // Un point s'allume parfois tout seul, plus ou moins fort.
      if (Math.random() < dt * SPARK_RATE) {
        m.glow = Math.max(m.glow, SPARK_MIN + Math.random() * (SPARK_MAX - SPARK_MIN));
      }
    }

    // De temps en temps, un groupe de points s'éclaire d'un coup, à un endroit tiré au hasard dans la vue.
    if (t >= this.nextBurst) {
      this.nextBurst = t + BURST_EVERY[0] + Math.random() * (BURST_EVERY[1] - BURST_EVERY[0]);
      const bx = Math.random() * this.width;
      const by = scrollY + Math.random() * H;
      if (by > this.planktonTop) {
        // Comme le plancton lui-même, les éclosions apparaissent progressivement sur les 700 premiers px.
        const strength = (0.5 + Math.random() * 0.4) * (0.25 + 0.75 * smooth((by - this.planktonTop) / 700));
        for (const m of this.motes) {
          const d = Math.hypot(m.x - bx, m.y - by);
          if (d < BURST_RADIUS) m.glow = Math.max(m.glow, strength * (1 - d / BURST_RADIUS));
        }
      }
    }

    this.bubbles.step(dt, this.view(), p);
    this.seabed.step(dt, this.pageBottom - scrollY, this.pointer, (x, y) => this.bubbles.release(x, y + scrollY, 12));
    // La baudroie n'apparaît que loin dans la zone du plancton.
    const depth = smooth((scrollY + H / 2 - this.planktonTop) / 700);
    this.angler.step(dt, this.pointer?.mouse ? this.pointer : null, depth, this.width, scrollY);

    const band = this.jellyBottom - this.jellyTop;
    for (const j of this.jellies) {
      j.phase += dt * 1.7;
      // Poussée pendant la contraction de la cloche, puis lente redescente.
      const thrust = Math.max(0, Math.sin(j.phase));
      j.y -= (4 + 26 * thrust * thrust) * dt;
      // Le fondu rejoint sa cible en douceur : une méduse laissée hors de la bande par un
      // changement de hauteur s'éteint au lieu de disparaître d'un coup.
      const target = this.edgeFade(j.y);
      j.fade += (target - j.fade) * Math.min(1, dt * 4);
      // Sortie par le haut, ou par le bas une fois éteinte : elle renaît en bas de la bande, invisible.
      if (j.y < this.jellyTop - 0.05 * band || (j.y > this.jellyBottom + 0.05 * band && j.fade < 0.01)) {
        j.y = this.jellyBottom + 0.05 * band;
        j.fade = 0;
      }
      if (p) {
        const jy = j.y;
        const dx = j.x + j.push - p.x;
        const d = Math.hypot(dx, jy - p.y);
        if (d < 140 && d > 1) j.push += (dx / d) * (1 - d / 140) * 90 * dt;
      }
      j.push *= Math.exp(-dt * 0.4);
    }
  }

  private view(): BubbleView {
    return { width: this.width, height: this.height, scroll: scrollY, margin: (this.width - this.containerWidth) / 2 };
  }

  private draw() {
    const { ctx, width: W, height: H } = this;
    ctx.clearRect(0, 0, W, H);
    const centre = scrollY + H / 2;

    // Neige : absente en surface, puis plus discrète quand le plancton prend le relais.
    const snowAlpha =
      smooth((centre - this.snowTop + H * 0.3) / (H * 0.6)) * (1 - 0.4 * smooth((centre - this.planktonTop) / H));
    if (snowAlpha > 0.01) {
      ctx.fillStyle = this.colors.snow;
      const shift = scrollY * SNOW_PARALLAX;
      for (const f of this.flakes) {
        const y = (((f.y - shift) % H) + H) % H;
        ctx.globalAlpha = f.alpha * snowAlpha;
        ctx.beginPath();
        ctx.arc(f.x, y, f.size / 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    this.drawJellies();
    this.drawPlankton();
    this.angler.draw(ctx, { time: this.time, font: this.font, body: this.colors.snow, glow: this.colors.glow });
    this.drawReef();
    this.seabed.draw(ctx, {
      base: this.pageBottom - scrollY,
      viewHeight: H,
      time: this.time,
      font: this.font,
      kelp: this.colors.coral[CORAL.green],
      wood: this.colors.coral[CORAL.orange],
      gold: this.colors.coral[CORAL.yellow],
    });
    this.bubbles.draw(ctx, this.view(), this.colors.bubble, this.font);
    ctx.globalAlpha = 1;
  }

  private drawPlankton() {
    const { ctx, height: H } = this;
    if (scrollY + H < this.planktonTop) return;
    ctx.fillStyle = this.colors.glow;
    for (const m of this.motes) {
      const pageY = m.y;
      const y = pageY - scrollY;
      if (y < -20 || y > H + 20) continue;
      // Apparition progressive sur les 700 premiers pixels de la zone.
      const ramp = 0.25 + 0.75 * smooth((pageY - this.planktonTop) / 700);
      if (m.glow > 0.05) {
        ctx.globalAlpha = m.glow * 0.22;
        ctx.beginPath();
        ctx.arc(m.x, y, m.size * 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = Math.max(m.base * ramp, m.glow);
      ctx.beginPath();
      ctx.arc(m.x, y, m.size * (1 + m.glow), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawReef() {
    this.reef.draw(this.ctx, {
      base: this.pageBottom - scrollY,
      viewHeight: this.height,
      time: this.time,
      dt: this.dt,
      pointer: this.pointer,
      palette: this.colors.coral,
    });
  }

  private drawJellies() {
    const { ctx, height: H, time: t } = this;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const j of this.jellies) {
      const size = 13 * j.scale;
      const cw = size * 0.6;
      const ch = size * 1.05;
      const x0 = j.x + j.push + Math.sin(t * 0.3 + j.phase * 0.2) * 10;
      const y0 = j.y - scrollY;
      if (y0 < -ch * 14 || y0 > H + ch * 2) continue;
      // Les bords de la bande : la méduse apparaît et disparaît en fondu.
      const alpha = 0.75 * j.dim * j.fade;
      if (alpha < 0.01) continue;
      const squeeze = 1 - 0.12 * Math.max(0, Math.sin(j.phase));
      ctx.font = `${Math.round(size)}px ${this.font}`;
      ctx.fillStyle = this.colors.jelly;

      // Halo très léger derrière la cloche.
      ctx.globalAlpha = alpha * 0.06;
      ctx.beginPath();
      ctx.ellipse(x0, y0 + ch * 1.5, cw * 6 * squeeze, ch * 2.6, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = alpha;
      BELL.forEach((line, row) => {
        const chars = [...line];
        chars.forEach((c, k) => {
          if (c === ' ') return;
          const dx = (k - (chars.length - 1) / 2) * cw * squeeze;
          ctx.fillText(c, x0 + dx, y0 + row * ch);
        });
      });

      // Tentacules : chaque rangée ondule avec un retard, le glyphe suit la pente.
      TENTACLES.forEach(([col, length], i) => {
        for (let k = 1; k <= length; k++) {
          const wave = t * 1.6 - k * 0.7 + i * 1.3;
          const amp = cw * 0.55 * (0.3 + k / length);
          const dx = Math.sin(wave) * amp;
          const slope = Math.cos(wave);
          const c = slope > 0.4 ? ')' : slope < -0.4 ? '(' : k % 2 ? '|' : ':';
          ctx.globalAlpha = alpha * (1 - (k / length) * 0.75);
          ctx.fillText(c, x0 + col * cw * squeeze + dx, y0 + (BELL.length - 1 + k) * ch);
        }
      });
    }
  }

  // ── entrées ───────────────────────────────────────────────────────

  private onScroll = () => {
    if (this.reduced.matches) this.draw();
  };

  private onPointer = (e: PointerEvent) => {
    this.pointer = { x: e.clientX, y: e.clientY, mouse: e.pointerType === 'mouse' };
  };

  /** Un doigt levé ne laisse pas de lumière derrière lui ; la souris, si. */
  private onRelease = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') this.pointer = null;
  };

  private onLeave = () => {
    this.pointer = null;
  };

  private onMotion = () => this.schedule();
}

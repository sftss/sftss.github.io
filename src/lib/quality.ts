/**
 * Qualité adaptative : sur une machine qui ne tient pas la cadence, le décor s'allège.
 * Le mode « léger » (`<html data-lite>`) est décidé une fois pour toute la session :
 *  - d'emblée si le navigateur annonce un économiseur de données ou peu de mémoire ;
 *  - sinon par une mesure de la durée des images, quelques secondes après l'arrivée.
 * Les composants lisent `isLite()` et se réabonnent avec `onLite()` ; le CSS lit l'attribut.
 */

/** Au-delà de cette durée médiane par image (ms), on passe en mode léger (soit moins de 40 i/s). */
const SLOW_FRAME = 25;
/** La mesure laisse passer le chargement (polices, images, JIT) avant de compter. */
const WARMUP = 2500;
const SAMPLES = 90;

const listeners = new Set<() => void>();
let started = false;

export const isLite = () => document.documentElement.hasAttribute('data-lite');

/** Appelle `cb` quand le mode léger s'active ; renvoie la fonction de désabonnement. */
export function onLite(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Résolution maximale d'un canvas : `normal` en pleine qualité, 1 en mode léger. */
export const maxDpr = (normal: number) => Math.min(devicePixelRatio || 1, isLite() ? 1 : normal);

function enable() {
  if (isLite()) return;
  document.documentElement.setAttribute('data-lite', '');
  listeners.forEach((cb) => cb());
}

function hinted() {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  return nav.connection?.saveData === true || (nav.deviceMemory !== undefined && nav.deviceMemory <= 2);
}

/** À appeler une fois, depuis le premier composant qui anime la page ; les appels suivants ne font rien. */
export function watchQuality() {
  if (started) return;
  started = true;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (hinted()) return enable();

  const deltas: number[] = [];
  let last = 0;
  const begin = performance.now() + WARMUP;
  const tick = (now: number) => {
    if (isLite()) return;
    // Les images d'un onglet caché ou d'un arrêt de la boucle ne disent rien de la machine.
    const dt = now - last;
    if (now >= begin && last && dt < 200 && !document.hidden) deltas.push(dt);
    last = now;
    if (deltas.length < SAMPLES) return void requestAnimationFrame(tick);
    deltas.sort((a, b) => a - b);
    if (deltas[deltas.length >> 1] > SLOW_FRAME) enable();
  };
  requestAnimationFrame(tick);
}

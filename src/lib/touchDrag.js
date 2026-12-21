import { haptic } from './haptic';

// Glisser-déposer au doigt (téléphone, tablette) : appui long sur une tâche, puis déplacement.
// Le glisser-déposer HTML5 (souris) ne fonctionne pas au toucher : on le reproduit ici.
//  - cible de dépôt : tout élément portant data-drop-date="AAAA-MM-JJ" ;
//  - élément portant data-drag-nav : survolé ~0,7 s pendant un glisser, il est « cliqué »
//    (ex. flèches ‹ › du planning pour passer au jour, à la semaine ou au mois voisin) ;
//  - défilement automatique près des bords de l'écran ou d'un bloc défilant.

const HOLD = 350; // ms d'appui avant de saisir la tâche
const SLOP = 10; // px de mouvement toléré pendant l'appui (au-delà : c'est un défilement)
const EDGE = 56; // px : zone des bords qui fait défiler
const NAV_DELAY = 700;
const HL = ['ring-2', 'ring-inset', 'ring-indigo-400', 'bg-indigo-50'];

let st = null;
let handler = null;
let installed = false;
const seen = new WeakSet(); // un même évènement peut arriver par la tâche et par le document

/** Enregistre la fonction appelée au dépôt : fn(taskId, date). Renvoie la fonction de retrait. */
export function setTouchDropHandler(fn) {
  handler = fn;
  return () => {
    if (handler === fn) handler = null;
  };
}

export const isTouchDragging = () => !!st?.active;

function install() {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  // Écouteurs non passifs : nécessaires pour bloquer le défilement pendant le glisser.
  document.addEventListener('touchmove', onMove, { passive: false });
  document.addEventListener('touchend', onEnd, { passive: false });
  document.addEventListener('touchcancel', cancel, { passive: false });
  document.addEventListener('contextmenu', (e) => st && e.preventDefault(), true);
}
// Posés dès le chargement : le navigateur doit les connaître avant le premier appui.
install();

// Si la tâche disparaît de l'écran pendant le glisser (changement de semaine…), les évènements
// tactiles restent envoyés à son élément, détaché du document : on les écoute donc aussi là.
const ELEM_EVENTS = [
  ['touchmove', (e) => onMove(e)],
  ['touchend', (e) => onEnd(e)],
  ['touchcancel', (e) => cancel(e)],
];

/** Propriétés à poser sur un élément déplaçable : {...touchDragProps(id, titre)}. */
export function touchDragProps(id, label) {
  return {
    onTouchStart: (e) => start(e, id, label),
    'data-touch-drag': '',
  };
}

function start(e, id, label) {
  if (e.touches.length !== 1) return;
  // Pas depuis un bouton ou un champ : ils gardent leur comportement normal.
  if (e.target.closest('button, a, input, select, textarea')) return;
  install();
  cancel();
  const t = e.touches[0];
  st = { id, label, x0: t.clientX, y0: t.clientY, x: t.clientX, y: t.clientY, active: false, src: e.currentTarget };
  for (const [k, f] of ELEM_EVENTS) st.src.addEventListener(k, f, { passive: false });
  st.timer = setTimeout(begin, HOLD);
}

function begin() {
  if (!st) return;
  st.active = true;
  haptic(25);
  const g = document.createElement('div');
  g.textContent = st.label || 'Tâche';
  Object.assign(g.style, {
    position: 'fixed',
    left: '0',
    top: '0',
    zIndex: '9999',
    pointerEvents: 'none',
    maxWidth: '70vw',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    padding: '6px 10px',
    borderRadius: '8px',
    font: '500 13px system-ui, sans-serif',
    color: '#fff',
    background: '#5B4CE6',
    boxShadow: '0 8px 24px rgba(0,0,0,.25)',
    opacity: '0.95',
  });
  document.body.appendChild(g);
  st.ghost = g;
  st.src.style.opacity = '0.4';
  document.body.style.userSelect = 'none';
  document.body.style.webkitUserSelect = 'none';
  update();
  loop();
}

function onMove(e) {
  if (!st || seen.has(e)) return;
  seen.add(e);
  const t = e.touches[0];
  st.x = t.clientX;
  st.y = t.clientY;
  if (!st.active) {
    if (Math.hypot(st.x - st.x0, st.y - st.y0) > SLOP) cancel();
    return;
  }
  e.preventDefault();
  update();
}

function update() {
  if (!st?.ghost) return;
  st.ghost.style.transform = `translate(${Math.round(st.x - 20)}px, ${Math.round(st.y - 52)}px)`;
  const under = document.elementFromPoint(st.x, st.y);
  const el = under?.closest('[data-drop-date]') || null;
  if (el !== st.over) {
    st.over?.classList.remove(...HL);
    el?.classList.add(...HL);
    st.over = el;
  }
  const nav = under?.closest('[data-drag-nav]') || null;
  if (nav !== st.nav) {
    st.nav = nav;
    st.navAt = Date.now();
  } else if (nav && Date.now() - st.navAt > NAV_DELAY) {
    st.navAt = Date.now();
    nav.click();
  }
}

/** Ancêtre défilant (axe 'x' ou 'y') de el ; à défaut, la page. */
function scroller(el, axis) {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    const cs = getComputedStyle(n);
    const ov = axis === 'x' ? cs.overflowX : cs.overflowY;
    if ((ov === 'auto' || ov === 'scroll') && (axis === 'x' ? n.scrollWidth > n.clientWidth : n.scrollHeight > n.clientHeight)) return n;
  }
  return axis === 'y' ? document.scrollingElement : null;
}

function loop() {
  st.raf = requestAnimationFrame(() => {
    if (!st?.active) return;
    const under = document.elementFromPoint(st.x, st.y);
    const sx = under && scroller(under, 'x');
    if (sx) {
      const r = sx.getBoundingClientRect();
      if (st.x < r.left + EDGE) sx.scrollLeft -= 10;
      else if (st.x > r.right - EDGE) sx.scrollLeft += 10;
    }
    if (st.y < EDGE) window.scrollBy(0, -12);
    else if (st.y > window.innerHeight - EDGE) window.scrollBy(0, 12);
    update();
    loop();
  });
}

function onEnd(e) {
  if (!st || seen.has(e)) return;
  seen.add(e);
  if (st.active) {
    e.preventDefault(); // pas de « clic » qui ouvrirait la fiche de la tâche
    const date = st.over?.dataset.dropDate;
    const id = st.id;
    cancel();
    if (date && handler) {
      haptic();
      handler(id, date);
    }
  } else cancel();
}

function cancel() {
  if (!st) return;
  clearTimeout(st.timer);
  if (st.raf) cancelAnimationFrame(st.raf);
  st.ghost?.remove();
  for (const [k, f] of ELEM_EVENTS) st.src.removeEventListener(k, f);
  st.over?.classList.remove(...HL);
  if (st.active) {
    st.src.style.opacity = '';
    document.body.style.userSelect = '';
    document.body.style.webkitUserSelect = '';
  }
  st = null;
}

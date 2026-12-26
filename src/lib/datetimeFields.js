/**
 * Champs de date et d'heure, dans toute l'application :
 * - un toucher / clic n'importe où sur le champ ouvre le sélecteur (pas seulement sur l'icône) ;
 * - classe « is-empty » sur un champ vide, pour afficher « jj/mm/aaaa » / « --:-- » en gris.
 */
const isDT = (el) => el instanceof HTMLInputElement && (el.type === 'date' || el.type === 'time');

const markEmpty = (el) => el.classList.toggle('is-empty', !el.value);

if (typeof document !== 'undefined') {
  document.addEventListener(
    'click',
    (e) => {
      const el = e.target;
      if (!isDT(el) || el.disabled || el.readOnly || typeof el.showPicker !== 'function') return;
      try {
        el.showPicker();
      } catch {
        /* déjà ouvert, ou navigateur qui refuse : comportement natif */
      }
    },
    true
  );
  document.addEventListener('input', (e) => isDT(e.target) && markEmpty(e.target), true);
  document.addEventListener('change', (e) => isDT(e.target) && markEmpty(e.target), true);
  // Champs ajoutés ou mis à jour par React (valeur posée sans événement) : vérification à chaque rendu.
  const scan = () => document.querySelectorAll('input[type="date"], input[type="time"]').forEach(markEmpty);
  let pending = false;
  new MutationObserver(() => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      scan();
    });
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['value', 'disabled'] });
}

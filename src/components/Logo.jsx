/**
 * Logo Time-out (charte v2) : cadran ouvert, trois marches et un point (l'objectif).
 * Symbole seul en dessous de 100 px de large ; blanc sur fond mauve, mauve sur fond clair.
 */
const SYMBOL =
  'M351.31727 30.09243 A236 236 0 1 0 467.67002 191 H367 A20 20 0 0 0 347 211 V264 H265 A20 20 0 0 0 245 284 V337 H163 A20 20 0 0 0 143 357 V388.94443 A179 179 0 1 1 320.65884 78.28545 A90 90 0 0 1 351.31727 30.09243 Z';

export function LogoGlyph({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 472 472" className={className} fill="currentColor" aria-hidden="true">
      <path d={SYMBOL} />
      <circle cx="408" cy="100" r="56" />
    </svg>
  );
}

export default function LogoMark({ size = 'h-8 w-8', glyph = 'h-[18px] w-[18px]' }) {
  return (
    <span className={`flex shrink-0 items-center justify-center rounded-[28%] bg-gradient-to-br from-[#6F61EA] to-[#4839C8] text-white shadow-sm shadow-indigo-600/30 ${size}`}>
      <LogoGlyph className={glyph} />
    </span>
  );
}

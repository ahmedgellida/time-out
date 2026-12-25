/**
 * Symbole Out-Time (refonte du designer, décision 1 : nom conservé, nouveau symbole) :
 * anneau ouvert, aiguille et pointe corail. Indigo sur fond clair, lavande en thème sombre.
 */
export function LogoGlyph({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 40 40" className={className} fill="none" aria-hidden="true">
      <path d="M22 4.7A15 15 0 1 0 35.1 18" stroke="currentColor" strokeWidth="7.5" strokeLinecap="round" />
      <path d="M17.3 17.1 28 11.6l-5.3 10.9a4 4 0 1 1-5.4-5.4" fill="currentColor" />
      <circle cx="32.3" cy="7" r="4.65" fill="#FF835F" />
    </svg>
  );
}

/** Symbole seul (en-tête) : `size` fixe la taille ; `glyph` est conservé pour compatibilité. */
export default function LogoMark({ size = 'h-8 w-8' }) {
  return (
    <span className={`flex shrink-0 items-center justify-center text-[#5B4CE6] dark:text-[#B2A8FF] ${size}`}>
      <LogoGlyph className="h-full w-full" />
    </span>
  );
}

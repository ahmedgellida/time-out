import { cx } from './ui';
import lac from '../assets/illustrations/lac.svg';
import lacNuit from '../assets/illustrations/lac-nuit.svg';
import sommet from '../assets/illustrations/sommet.svg';
import sommetNuit from '../assets/illustrations/sommet-nuit.svg';

// Paysages du designer (décision 2 : lac pour le temps libre, sommet pour les objectifs), jour et nuit.
const SCENES = { lac: [lac, lacNuit], sommet: [sommet, sommetNuit] };

// Carte d'en-tête des maquettes Out-Time : fond violet, cercles concentriques, trois marches et un motif
// (soleil, ampoule, drapeau, coche…). Couleurs de base de l'application (décision du 22/12/2026).

/** Motifs dessinés dans le repère 346 × 170 des maquettes (centre vers x 297, y 61). */
const MOTIFS = {
  sun: <circle cx="297" cy="61" r="20" fill="#fff" />,
  bulb: (
    <g fill="#fff">
      <path d="M289 70 C289 62 279 60 279 48 C279 38 287 30 297 30 C307 30 315 38 315 48 C315 60 305 62 305 70 Z" />
      <rect x="289" y="73" width="16" height="4.2" rx="2" />
      <rect x="292.4" y="79.7" width="9.2" height="3.8" rx="1.9" />
      <path d="M297 16 V21 M271 26 L275 30 M265 48 H271 M319 30 L323 26 M323 48 H329" fill="none" stroke="#fff" strokeWidth="3.3" strokeLinecap="round" />
    </g>
  ),
  flag: (
    <g fill="#fff">
      <rect x="283" y="26" width="5" height="66" rx="2.5" />
      <path d="M288 28 C300 22 310 34 324 28 V58 C310 64 300 52 288 58 Z" />
    </g>
  ),
  check: (
    <g>
      <rect x="275" y="34" width="44" height="44" rx="11" fill="#fff" />
      <path d="M286 56 L294 64 L309 48" fill="none" stroke="#5B4CE6" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  ),
  mountain: (
    <g fill="#fff">
      <circle cx="284" cy="34" r="6" />
      <path d="M266 82 L290 46 L302 62 L311 50 L332 82 Z" />
    </g>
  ),
  calendar: (
    <g>
      <rect x="273" y="34" width="48" height="44" rx="9" fill="#fff" />
      <rect x="282" y="27" width="5" height="12" rx="2.5" fill="#fff" />
      <rect x="307" y="27" width="5" height="12" rx="2.5" fill="#fff" />
      {[0, 1, 2].map((i) => [0, 1].map((j) => <circle key={`${i}${j}`} cx={286 + i * 11} cy={54 + j * 11} r="3" fill="#5B4CE6" />))}
    </g>
  ),
};

/** Anneau de progression (Bilan) : part 0 → 1. */
function Ring({ part }) {
  const r = 44;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, part || 0));
  return (
    <g>
      <circle cx="292" cy="72" r={r} fill="none" stroke="#fff" strokeOpacity="0.28" strokeWidth="16" />
      <circle cx="292" cy="72" r={r} fill="none" stroke="#fff" strokeWidth="16" strokeLinecap="round" strokeDasharray={`${c * p} ${c}`} transform="rotate(-90 292 72)" />
      <circle cx="292" cy="72" r="22" fill="none" stroke="#fff" strokeOpacity="0.35" strokeWidth="6" />
    </g>
  );
}

function Decor({ motif, compact }) {
  const ring = motif && typeof motif === 'object' && 'ring' in motif;
  return (
    <svg
      className="pointer-events-none absolute inset-y-0 right-0 h-full"
      viewBox={compact ? '150 0 196 170' : '120 0 226 170'}
      preserveAspectRatio="xMaxYMid slice"
      aria-hidden="true"
    >
      {[134, 109, 84, 59].map((r, i) => (
        <circle key={r} cx="297" cy="66" r={r} fill="#fff" opacity={0.043 + i * 0.009} />
      ))}
      {ring ? (
        <Ring part={motif.ring} />
      ) : (
        <>
          {MOTIFS[motif]}
          <path d="M346 91 H290 Q285 91 285 96 V120 H238 Q233 120 233 125 V149 H186 Q181 149 181 154 V170 H346 Z" fill="#C9C2F7" />
          <path d="M346 120 H323 Q318 120 318 125 V149 H271 Q266 149 266 154 V170 H346 Z" fill="#F8F9FC" opacity="0.38" />
        </>
      )}
    </svg>
  );
}

/**
 * eyebrow : petite ligne au-dessus du titre ; title : grand texte ; children : pied (ligne d'info, bouton…).
 * big : titre en très grand (durée « 45 min »). onClick : toute la carte est un bouton.
 */
export default function HeroCard({ eyebrow, title, children, motif = 'sun', scene = null, big = false, compact = false, onClick, className }) {
  const Tag = onClick ? 'button' : 'div';
  const pics = scene && SCENES[scene];
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cx(
        'relative block w-full overflow-hidden rounded-[22px] text-left',
        pics
          ? 'hero-scene bg-[#EEECFF] text-[#191A30] shadow-sm shadow-indigo-900/5 dark:bg-[#1D1E30] dark:text-white'
          : 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/20',
        compact ? 'min-h-[118px] px-5 py-4' : pics ? 'min-h-[168px] px-5 py-5 [@media(max-height:650px)]:min-h-[116px] [@media(max-height:650px)]:py-3' : 'min-h-[150px] px-6 py-5',
        onClick && 'transition active:scale-[0.99]',
        className
      )}
    >
      {pics ? (
        <>
          <img src={pics[0]} alt="" aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right dark:hidden" />
          <img src={pics[1]} alt="" aria-hidden="true" className="pointer-events-none absolute inset-0 hidden h-full w-full object-cover object-right dark:block" />
        </>
      ) : (
        <Decor motif={motif} compact={compact} />
      )}
      <div className={cx('relative', pics ? 'max-w-[62%]' : 'max-w-[68%]')}>
        {eyebrow && <div className={cx('text-[15px] font-bold', pics && 'whitespace-nowrap max-[360px]:text-[13px]', pics ? 'text-[#3a3c58] dark:text-white/90' : 'text-white/90')}>{eyebrow}</div>}
        {title && <div className={cx('font-bold leading-tight', big ? 'mt-1 text-[44px] leading-none tracking-tight [@media(max-height:650px)]:text-[30px]' : 'mt-1 text-[26px] [@media(max-height:650px)]:text-[22px]')}>{title}</div>}
        {children && <div className={cx('mt-3 text-[15px] [@media(max-height:650px)]:mt-1.5', pics ? 'text-[#3a3c58] dark:text-white/90' : 'text-white/90')}>{children}</div>}
      </div>
    </Tag>
  );
}

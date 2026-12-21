import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from './ui';

/* global __BUILD_ID__ */
const CURRENT = typeof __BUILD_ID__ === 'undefined' ? '' : __BUILD_ID__;
const EVERY = 15 * 60 * 1000; // vérification au plus toutes les 15 min (et à chaque retour dans l'app)

/** Identifiant de la version en ligne (balise <meta name="time-out-build">), ou null hors ligne. */
async function onlineBuild() {
  try {
    const res = await fetch(`./index.html?v=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const html = await res.text();
    return html.match(/<meta name="time-out-build" content="([^"]+)"/)?.[1] || null;
  } catch {
    return null;
  }
}

/**
 * Bandeau « Nouvelle version disponible » : l'application installée (surtout sur iPhone) reprend
 * souvent sans recharger la page ; on compare donc la version affichée à celle en ligne.
 */
export default function UpdateBanner() {
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    if (!CURRENT || !window.location.protocol.startsWith('http')) return undefined;
    let last = 0;
    const check = async () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 60 * 1000) return;
      last = Date.now();
      const id = await onlineBuild();
      if (id && id !== CURRENT) setFresh(true);
    };
    check();
    const t = setInterval(check, EVERY);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, []);

  if (!fresh) return null;
  return (
    <div className="mb-4 flex items-center gap-3 rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200">
      <RefreshCw className="h-4 w-4 shrink-0" />
      <span className="flex-1">Nouvelle version de Time-Out disponible.</span>
      <Button size="sm" variant="primary" onClick={() => window.location.reload()}>
        Mettre à jour
      </Button>
    </div>
  );
}

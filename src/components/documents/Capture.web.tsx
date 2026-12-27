import { useEffect } from 'react';

import { estImageCapturee, SOURCE_CAPTURE } from '../../domain/capture';

/** Dessine le document en image dans un cadre invisible, sans script ; rend null en cas d'échec. */
export function Capture({ html, largeur, onFini }: { html: string; largeur: number; onFini: (image: string | null) => void }) {
  useEffect(() => {
    let actif = true;
    const cadre = document.createElement('iframe');
    cadre.setAttribute('sandbox', 'allow-same-origin');
    cadre.setAttribute('aria-hidden', 'true');
    cadre.style.cssText = `position:fixed;left:-9999px;top:0;width:${largeur}px;height:1200px;border:0`;
    cadre.onload = () => {
      new Function('doc', 'largeur', 'fini', `${SOURCE_CAPTURE}; capturerDocument(doc, largeur, fini);`)(cadre.contentDocument, largeur, (r: unknown) => {
        if (actif) onFini(estImageCapturee(r) ? r : null);
      });
    };
    cadre.srcdoc = html;
    document.body.appendChild(cadre);
    return () => {
      actif = false;
      cadre.remove();
    };
  }, [html, largeur, onFini]);
  return null;
}

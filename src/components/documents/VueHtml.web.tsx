import { createElement, useCallback, useState } from 'react';
import { tr } from '../../i18n';

/** Aperçu web : le document dans un cadre isolé (sans scripts), à sa vraie largeur, réduit à l'écran comme sur le téléphone. */
export function VueHtml({ html }: { html: string }) {
  const [taille, setTaille] = useState<{ l: number; h: number } | null>(null);
  const mesurer = useCallback((el: HTMLElement | null) => {
    if (el) setTaille({ l: el.clientWidth, h: el.clientHeight });
  }, []);
  const largeur = Number(/name="viewport" content="width=(\d+)"/.exec(html)?.[1] ?? 820);
  const echelle = taille ? Math.min(1, taille.l / largeur) : 1;
  return createElement(
    'div',
    { ref: mesurer, style: { flex: 1, height: '100%', overflow: 'hidden', background: '#ffffff' } },
    taille &&
      createElement('iframe', {
        title: tr`Aperçu du document`,
        srcDoc: html,
        sandbox: '',
        style: {
          width: taille.l / echelle,
          height: taille.h / echelle,
          border: 0,
          background: '#ffffff',
          transform: `scale(${echelle})`,
          transformOrigin: '0 0',
        },
      })
  );
}

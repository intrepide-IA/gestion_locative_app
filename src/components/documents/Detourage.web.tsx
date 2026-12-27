import { useEffect } from 'react';

import { estImageDetourable, SOURCE_DETOURAGE } from '../../domain/detourage';

/** Retire le fond de l'image dans le navigateur ; rend null si aucun tracé n'est trouvé. */
export function Detourage({ image, onFini }: { image: string; onFini: (image: string | null) => void }) {
  useEffect(() => {
    let actif = true;
    const fini = (r: string | null) => {
      if (actif) onFini(r);
    };
    if (estImageDetourable(image)) new Function('src', 'fini', `${SOURCE_DETOURAGE}; detourerImage(src, fini);`)(image, fini);
    else fini(null);
    return () => {
      actif = false;
    };
  }, [image, onFini]);
  return null;
}

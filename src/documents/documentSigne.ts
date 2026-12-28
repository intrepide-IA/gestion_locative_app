import { echapper } from './commun';

/** Photos d'un document papier, une par page A4. */
export function htmlPages(images: string[], titre: string): string {
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${echapper(titre)}</title>
<style>@page { size: A4; margin: 8mm; } body { margin: 0; background: #fff; } img { display: block; width: 100%; max-height: 277mm; object-fit: contain; page-break-after: always; } img:last-child { page-break-after: auto; }</style></head>
<body>${images.map((src, i) => `<img src="${echapper(src)}" alt="Page ${i + 1}">`).join('')}</body></html>`;
}

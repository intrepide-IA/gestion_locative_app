/**
 * Site vitrine servi par l'API elle-même (hébergement Contabo). Actif seulement si SITE_DIR est défini :
 * sur Render, l'API reste seule et Vercel sert le site.
 * Les en-têtes viennent de landing/vercel.json : une seule source pour les deux hébergements.
 */
import { readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.webp': 'image/webp', '.woff2': 'font/woff2',
};

export async function creerSite(dossier) {
  const racine = resolve(dossier);
  const config = JSON.parse(await readFile(join(racine, 'vercel.json'), 'utf8'));
  const regles = config.headers.map((h) => ({ source: new RegExp(`^${h.source}$`), headers: h.headers }));
  const apk = await import(pathToFileURL(join(racine, 'api', 'apk.mjs')).href);

  function entetes(chemin) {
    const e = { 'Strict-Transport-Security': 'max-age=31536000', 'X-Frame-Options': 'DENY' };
    for (const r of regles) {
      if (!r.source.test(chemin)) continue;
      // Ici le site et l'API ont la même adresse.
      for (const h of r.headers) e[h.key] = h.value.replace('https://onile-api.onrender.com', "'self'");
    }
    return e;
  }

  /** Vrai si la réponse a été envoyée ; faux : la requête est pour l'API. */
  return async function servir(req, res, url) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return false;
    const chemin = url.pathname;

    if (chemin === '/api/apk') {
      const r = await apk.GET(new Request(url));
      res.writeHead(r.status, { ...entetes(chemin), ...Object.fromEntries(r.headers) });
      if (req.method === 'HEAD') {
        await r.body?.cancel();
        res.end();
      } else {
        // Sans l'annulation, un visiteur parti laisserait le téléchargement GitHub ouvert.
        const flux = Readable.fromWeb(r.body).on('error', () => res.destroy());
        res.on('close', () => flux.destroy());
        flux.pipe(res);
      }
      return true;
    }
    if (chemin.startsWith('/api/')) return false;

    if (chemin.endsWith('.html')) {
      const propre = chemin.replace(/^\/+/, '/').replace(/(index)?\.html$/, '');
      res.writeHead(308, { Location: propre + url.search }).end();
      return true;
    }
    let fichier;
    try {
      const relatif = decodeURIComponent(chemin);
      fichier = resolve(racine, `.${relatif === '/' ? '/index.html' : extname(relatif) ? relatif : `${relatif}.html`}`);
    } catch {
      return false;
    }
    const type = TYPES[extname(fichier)];
    // vercel.json est la configuration du site, pas une page.
    if (!type || !fichier.startsWith(racine + sep) || fichier.toLowerCase() === join(racine, 'vercel.json').toLowerCase()) return false;
    let contenu;
    try {
      contenu = await readFile(fichier);
    } catch {
      return false;
    }
    res.writeHead(200, { 'Cache-Control': 'no-cache', ...entetes(chemin), 'Content-Type': type, 'Content-Length': contenu.length });
    res.end(req.method === 'HEAD' ? undefined : contenu);
    return true;
  };
}

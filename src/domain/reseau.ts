/**
 * Distinguer « pas d'Internet » de « serveur injoignable ». Sur le téléphone, fetch échoue de la même
 * façon (« Network request failed ») dans les deux cas : quand le serveur ne répond pas, on teste une
 * autre adresse. Si elle répond, l'Internet du téléphone fonctionne et c'est le serveur qui est absent
 * (par exemple un projet Supabase en pause, dont le nom de domaine n'existe plus).
 */
export const SERVEUR_INJOIGNABLE = 'serveur injoignable';

/** Adresse de contrôle : déjà contactée par l'application pour les mises à jour. */
export const ADRESSE_CONTROLE = 'https://github.com';

type Fetch = typeof fetch;

/** true si l'adresse de contrôle répond (quel que soit le code HTTP) dans le délai imparti. */
export async function internetDisponible(fetchFn: Fetch, delaiMs = 6000): Promise<boolean> {
  const controleur = new AbortController();
  const minuterie = setTimeout(() => controleur.abort(), delaiMs);
  try {
    await fetchFn(ADRESSE_CONTROLE, { method: 'HEAD', signal: controleur.signal });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(minuterie);
  }
}

/**
 * Enveloppe fetch : une erreur réseau devient « serveur injoignable » si Internet fonctionne par ailleurs.
 * Les annulations volontaires (AbortError) et les réponses HTTP, même en erreur, passent telles quelles.
 */
export function fetchDiagnostique(fetchFn: Fetch, sonder: () => Promise<boolean> = () => internetDisponible(fetchFn)): Fetch {
  return (async (...args: Parameters<Fetch>) => {
    try {
      return await fetchFn(...args);
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') throw e;
      if (await sonder()) throw new TypeError(SERVEUR_INJOIGNABLE);
      throw e;
    }
  }) as Fetch;
}

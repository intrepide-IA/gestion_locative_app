import { fetchDiagnostique, internetDisponible, SERVEUR_INJOIGNABLE } from '../reseau';

const echec = () => Promise.reject(new TypeError('Network request failed'));
const reponse = () => Promise.resolve(new Response(null, { status: 503 }));

describe('fetchDiagnostique', () => {
  it('laisse passer les réponses, même en erreur HTTP', async () => {
    const f = fetchDiagnostique(reponse as typeof fetch, async () => true);
    expect((await f('https://x.supabase.co')).status).toBe(503);
  });

  it('signale un serveur injoignable quand Internet fonctionne', async () => {
    const f = fetchDiagnostique(echec as typeof fetch, async () => true);
    await expect(f('https://x.supabase.co')).rejects.toThrow(SERVEUR_INJOIGNABLE);
  });

  it("garde l'erreur réseau quand Internet est coupé", async () => {
    const f = fetchDiagnostique(echec as typeof fetch, async () => false);
    await expect(f('https://x.supabase.co')).rejects.toThrow('Network request failed');
  });

  it('ne sonde pas après une annulation volontaire', async () => {
    const sonder = jest.fn(async () => true);
    const abandon = Object.assign(new Error('aborted'), { name: 'AbortError' });
    const f = fetchDiagnostique((() => Promise.reject(abandon)) as typeof fetch, sonder);
    await expect(f('https://x.supabase.co')).rejects.toBe(abandon);
    expect(sonder).not.toHaveBeenCalled();
  });
});

describe('internetDisponible', () => {
  it('répond true si l’adresse de contrôle répond, false sinon', async () => {
    expect(await internetDisponible(reponse as typeof fetch)).toBe(true);
    expect(await internetDisponible(echec as typeof fetch)).toBe(false);
  });
});

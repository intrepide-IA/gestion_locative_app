import { createMigratedDatabase } from '../../db/__tests__/nodeDatabase';
import { lireReponseSignature } from '../../domain/signature';
import { definirPhotoPiece, enregistrerClauses, getBail, retirerSignature, signerBail } from '../../repositories/bauxRepository';
import { enregistrerEtatDesLieux, getEtatDesLieux, signerEtatDesLieux } from '../../repositories/etatDesLieuxRepository';
import { creerLogement } from '../../repositories/logementRepository';
import { entrerLocataire } from '../../repositories/locataireRepository';
import { enregistrerProprietaire } from '../../repositories/proprietaireRepository';
import { appliquerReponse, ecrireLien, effacerSignatureLocataire, lireLiens, preparerEnvoi, type LienSignature } from '../signatureDistance';

const JOUR = '2026-10-16';
const PIECE = 'data:image/jpeg;base64,AAAA';
const brut = (r: object = {}) => JSON.stringify({ signature: { traits: [[{ x: 1, y: 2 }, { x: 30, y: 40 }]], largeur: 360, hauteur: 180 }, piece: PIECE, ...r });

async function bailEnvoye() {
  const db = await createMigratedDatabase();
  await enregistrerProprietaire(db, { nom: 'Moussa', telephone: '+229 01', adresse: 'Akpakpa, Cotonou' });
  const logementId = await creerLogement(db, { reference: 'Chambre 1', type: 'chambre_salon', loyer_indicatif: 25000, toilettes: 0 });
  const { contratId } = await entrerLocataire(db, { nom_complet: 'Awa' }, logementId, {
    date_debut: '2026-10-15',
    loyer: 25000,
    toilettes: 0,
    caution: 75000,
    prix_kwh: 250,
    releve_initial: 0,
    jour_echeance: 15,
  });
  await enregistrerClauses(db, contratId, await getBail(db, contratId));
  const { empreinte, document } = await preparerEnvoi(db, contratId);
  const lien: LienSignature = { id: 'a', cle: 'b', expire_le: '2026-10-22', empreinte, etatDesLieux: document.etatDesLieux };
  await ecrireLien(db, contratId, lien);
  return { db, contratId, lien };
}

test('signature reçue : enregistrée avec la pièce, même si le bailleur a signé entre-temps', async () => {
  const { db, contratId, lien } = await bailEnvoye();
  expect(await lireLiens(db)).toEqual([{ contratId, lien }]);
  await signerBail(db, contratId, 'bailleur', 'data:image/svg+xml;base64,PHN2Zy8+', JOUR);
  const r = lireReponseSignature(brut());
  expect(await appliquerReponse(db, contratId, lien, r, JOUR)).toBe(true);
  expect(await getBail(db, contratId)).toMatchObject({ signature_locataire: r.signature, photo_piece: PIECE, signe_le: JOUR });
  await ecrireLien(db, contratId, null);
  expect(await lireLiens(db)).toEqual([]);
});

test('contrat modifié après l’envoi : la signature n’est pas apposée sur un texte que le locataire n’a pas lu', async () => {
  const { db, contratId, lien } = await bailEnvoye();
  await enregistrerClauses(db, contratId, { ...(await getBail(db, contratId)), preavis_mois: 6 });
  expect(await appliquerReponse(db, contratId, lien, lireReponseSignature(brut()), JOUR)).toBe(false);
  expect(await getBail(db, contratId)).toMatchObject({ signature_locataire: null, photo_piece: PIECE });
});

test('signature d’essai effacée : le nouveau lien repart sans signature ni photo, celle du bailleur reste', async () => {
  const { db, contratId } = await bailEnvoye();
  const mienne = 'data:image/svg+xml;base64,PHN2Zy8+';
  await enregistrerEtatDesLieux(db, contratId, 'entree', { date_etat: JOUR, elements: [{ element: 'Porte', etat: 'bon' }], observations: null });
  await signerBail(db, contratId, 'bailleur', mienne, JOUR);
  await signerEtatDesLieux(db, contratId, 'entree', 'bailleur', mienne, JOUR);
  const { empreinte } = await preparerEnvoi(db, contratId);
  const essai = lireReponseSignature(brut());
  await appliquerReponse(db, contratId, { id: 'a', cle: 'b', expire_le: JOUR, empreinte, etatDesLieux: true }, essai, JOUR);
  expect((await preparerEnvoi(db, contratId)).document.html).toContain(essai.signature);

  await effacerSignatureLocataire(db, contratId);
  expect(await getBail(db, contratId)).toMatchObject({ signature_locataire: null, photo_piece: null, signe_le: null, signature_bailleur: mienne });
  expect(await getEtatDesLieux(db, contratId, 'entree', JOUR)).toMatchObject({ signature_locataire: null, signe_le: null, signature_bailleur: mienne });
  expect((await preparerEnvoi(db, contratId)).document.html).not.toContain(essai.signature);
});

test('la pièce déjà au dossier n’est pas envoyée ni remplacée', async () => {
  const { db, contratId, lien } = await bailEnvoye();
  await definirPhotoPiece(db, contratId, 'data:image/jpeg;base64,DEJA');
  expect((await preparerEnvoi(db, contratId)).document.html).not.toContain('DEJA');
  await appliquerReponse(db, contratId, lien, lireReponseSignature(brut()), JOUR);
  expect((await getBail(db, contratId)).photo_piece).toBe('data:image/jpeg;base64,DEJA');
  await retirerSignature(db, contratId, 'locataire');
});

test.each([
  ['trait vide', { signature: { traits: [], largeur: 360, hauteur: 180 } }],
  ['point hors du cadre', { signature: { traits: [[{ x: 999, y: 2 }]], largeur: 360, hauteur: 180 } }],
  ['point qui n’est pas un nombre', { signature: { traits: [[{ x: '"><script>', y: 2 }]], largeur: 360, hauteur: 180 } }],
  ['photo qui n’en est pas une', { piece: 'data:image/svg+xml;base64,AAAA' }],
  ['photo avec du code', { piece: 'data:image/jpeg;base64,AA"onerror="x' }],
])('réponse refusée : %s', (_, r) => {
  expect(() => lireReponseSignature(brut(r))).toThrow();
});

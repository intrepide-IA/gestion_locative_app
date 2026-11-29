import { createMigratedDatabase, createNodeDatabase } from '../../db/__tests__/nodeDatabase';
import { migrate } from '../../db/migrate';
import { MIGRATIONS } from '../../db/schema';
import type { SqlDatabase } from '../../db/types';
import { corrigerLocataire } from '../correctionsRepository';
import {
  achatsDuContrat,
  acheterElectricite,
  enregistrerReleve,
  listerSituationsElectricite,
  photoDuReleve,
  relevesDuContrat,
  situationElectricite,
} from '../electriciteRepository';
import { donneesLivre } from '../livreRepository';
import { creerLogement } from '../logementRepository';
import {
  chargesDuContrat,
  entrerLocataire,
  getContratActif,
  modifierConditionsContrat,
  terminerContrat,
  validerCharges,
  type ConditionsContrat,
} from '../locataireRepository';
import {
  chargesDeLEcheance,
  echeancierDuLocataire,
  enregistrerPaiement,
  genererEcheances,
  listerEcheancesDuMois,
} from '../loyerRepository';
import { exporterSauvegarde, restaurerSauvegarde } from '../sauvegardeRepository';

const CONDITIONS: ConditionsContrat = {
  date_debut: '2026-09-05',
  loyer: 25000,
  toilettes: 1000,
  caution: 50000,
  prix_kwh: 250,
  releve_initial: 100,
  jour_echeance: 5,
};

async function installer(db: SqlDatabase, conditions: Partial<ConditionsContrat> = {}) {
  const logementId = await creerLogement(db, {
    reference: 'Chambre 1',
    type: 'chambre_salon',
    loyer_indicatif: 25000,
    toilettes: 1000,
  });
  return entrerLocataire(db, { nom_complet: 'Awa' }, logementId, { ...CONDITIONS, ...conditions });
}

const PHOTO = `data:image/jpeg;base64,${'A'.repeat(200)}`;

describe('frais en plus du loyer', () => {
  test('les frais s’ajoutent au montant dû de chaque mois, avec leur détail', async () => {
    const db = await createMigratedDatabase();
    const { contratId, locataireId } = await installer(db, {
      charges: [
        { libelle: 'Poubelle', montant: 1500, caution: 0 },
        { libelle: 'Gardiennage', montant: 2000, caution: 5000 },
      ],
    });
    const contrat = await getContratActif(db, locataireId);
    expect(contrat).toMatchObject({ charges_mensuelles: 3500, caution_charges: 5000 });
    await genererEcheances(db, '2026-10-10');
    const [e] = await listerEcheancesDuMois(db, 2026, 10, '2026-10-10');
    expect(e).toMatchObject({ loyer: 25000, toilettes: 4500, montant_du: 29500 });
    expect(await chargesDeLEcheance(db, e.id)).toEqual([
      { libelle: 'Toilettes', montant: 1000 },
      { libelle: 'Poubelle', montant: 1500 },
      { libelle: 'Gardiennage', montant: 2000 },
    ]);
    // L'échéancier à venir compte aussi les frais.
    const ech = await echeancierDuLocataire(db, locataireId, '2026-10-10', 2);
    expect(ech.lignes.find((l) => l.futur)?.montant).toBe(29500);
    expect(contratId).toBeGreaterThan(0);
  });

  test('cautions des frais : en trésorerie avec les autres cautions et dans le décompte de départ', async () => {
    const db = await createMigratedDatabase();
    const { contratId } = await installer(db, {
      caution_eau: 3000,
      charges: [{ libelle: 'Poubelle', montant: 0, caution: 2000 }],
    });
    const mvt = await db.get<{ montant: number; description: string }>(
      "SELECT montant, description FROM mouvements_financiers WHERE origine_type = 'caution' AND origine_id = ?",
      [contratId]
    );
    expect(mvt).toEqual({ montant: 55000, description: 'Caution de Awa (loyer 50000, eau 3000, poubelle 2000 FCFA)' });
    // Fonds de garantie = 55 000 : rendre 55 000 est accepté, 55 001 refusé.
    await expect(terminerContrat(db, contratId, '2026-09-30', { cautionRendue: 55001 })).rejects.toThrow(/dépassent/);
    await terminerContrat(db, contratId, '2026-09-30', { cautionRendue: 55000 });
  });

  test('modifier les frais : seules les échéances suivantes changent', async () => {
    const db = await createMigratedDatabase();
    const { contratId } = await installer(db, { charges: [{ libelle: 'Poubelle', montant: 1500, caution: 0 }] });
    await genererEcheances(db, '2026-10-10');
    await modifierConditionsContrat(db, contratId, {
      ...CONDITIONS,
      charges: [{ libelle: 'Poubelle', montant: 2000, caution: 0 }],
    });
    await genererEcheances(db, '2026-11-10');
    const [oct] = await listerEcheancesDuMois(db, 2026, 10, '2026-11-10');
    const [nov] = await listerEcheancesDuMois(db, 2026, 11, '2026-11-10');
    expect([oct.montant_du, nov.montant_du]).toEqual([27500, 28000]);
    expect(await chargesDeLEcheance(db, oct.id)).toContainEqual({ libelle: 'Poubelle', montant: 1500 });
    // Sans frais fournis, la modification garde ceux du contrat.
    await modifierConditionsContrat(db, contratId, { ...CONDITIONS, loyer: 26000 });
    expect((await chargesDuContrat(db, contratId)).map((c) => c.montant)).toEqual([2000]);
  });

  test('un paiement règle loyer et frais ensemble', async () => {
    const db = await createMigratedDatabase();
    const { locataireId } = await installer(db, { charges: [{ libelle: 'Poubelle', montant: 1500, caution: 0 }] });
    await genererEcheances(db, '2026-10-10');
    const r = await enregistrerPaiement(db, {
      locataireId,
      montant: 27500,
      mode: 'especes',
      datePaiement: '2026-10-05',
    });
    expect(r).toMatchObject({ dette: 0, credit: 0 });
  });

  test('correction du contrat : les échéances non réglées gardent les frais', async () => {
    const db = await createMigratedDatabase();
    const { contratId } = await installer(db, { charges: [{ libelle: 'Poubelle', montant: 1500, caution: 1000 }] });
    await genererEcheances(db, '2026-10-10');
    await corrigerLocataire(
      db,
      contratId,
      { nom_complet: 'Awa' },
      { ...CONDITIONS, loyer: 30000, caution_electricite: 0, caution_eau: 0 },
      'Erreur de loyer',
      '2026-10-10'
    );
    const [oct] = await listerEcheancesDuMois(db, 2026, 10, '2026-10-10');
    expect(oct).toMatchObject({ loyer: 30000, montant_du: 32500 });
    const mvt = await db.get<{ montant: number }>(
      "SELECT montant FROM mouvements_financiers WHERE origine_type = 'caution'"
    );
    expect(mvt?.montant).toBe(51000);
  });

  test('validation des frais', () => {
    expect(validerCharges([{ libelle: '  ', montant: 0, caution: 0 }])).toEqual([]);
    expect(validerCharges([{ libelle: ' Poubelle  municipale ', montant: 500, caution: 0 }])).toEqual([
      { libelle: 'Poubelle municipale', montant: 500, caution: 0 },
    ]);
    expect(() => validerCharges([{ libelle: '', montant: 500, caution: 0 }])).toThrow(/nom/);
    expect(() =>
      validerCharges([
        { libelle: 'Poubelle', montant: 500, caution: 0 },
        { libelle: 'poubelle', montant: 600, caution: 0 },
      ])
    ).toThrow(/déjà/);
    expect(() => validerCharges([{ libelle: 'Loyer', montant: 500, caution: 0 }])).toThrow(/déjà/);
    expect(() => validerCharges([{ libelle: 'Poubelle', montant: -5, caution: 0 }])).toThrow();
    expect(() => validerCharges([{ libelle: 'Poubelle', montant: 0, caution: 0 }])).toThrow(
      /montant mensuel ou la caution/
    );
  });
});

describe('eau au compteur, gérée comme l’électricité', () => {
  test('sans prix du m³, pas de compteur d’eau', async () => {
    const db = await createMigratedDatabase();
    const { contratId } = await installer(db);
    expect(await situationElectricite(db, contratId, 'eau')).toBeNull();
    expect(await listerSituationsElectricite(db, 'eau')).toEqual([]);
    await expect(
      acheterElectricite(db, { contratId, montantRecu: 1000, mode: 'especes', date: '2026-10-01', compteur: 'eau' })
    ).rejects.toThrow(/compteur d’eau/);
  });

  test('ventes et relevés d’eau séparés de l’électricité', async () => {
    const db = await createMigratedDatabase();
    const { contratId } = await installer(db, { prix_m3: 600, releve_initial_eau: 40 });
    await acheterElectricite(db, { contratId, montantRecu: 5000, mode: 'especes', date: '2026-10-01' });
    const eau = await acheterElectricite(db, {
      contratId,
      montantRecu: 3000,
      mode: 'mobile_money',
      date: '2026-10-01',
      compteur: 'eau',
    });
    expect(eau).toMatchObject({ kwh: 5, indexAchat: 40, indexCoupure: 45 });
    await enregistrerReleve(db, { contratId, nouvelIndex: 43, date: '2026-10-20', compteur: 'eau', photo: PHOTO });

    expect(await situationElectricite(db, contratId, 'eau')).toMatchObject({
      compteur: 'eau',
      prix_kwh: 600,
      achetes: 5,
      consommes: 3,
      stock: 2,
      index_coupure: 45,
    });
    expect(await situationElectricite(db, contratId)).toMatchObject({
      compteur: 'electricite',
      achetes: 20,
      consommes: 0,
      dernier_index: 100,
    });
    expect(await achatsDuContrat(db, contratId, 'eau')).toHaveLength(1);
    expect(await achatsDuContrat(db, contratId)).toHaveLength(1);

    const [releve] = await relevesDuContrat(db, contratId, 'eau');
    expect(releve).toMatchObject({ nouvel_index: 43, consommation: 3, a_photo: 1 });
    expect(await photoDuReleve(db, releve.id)).toBe(PHOTO);
    expect(await relevesDuContrat(db, contratId)).toEqual([]);

    const facture = await db.get<{ type: string }>('SELECT type FROM factures WHERE achat_electricite_id = ?', [
      eau.achatId,
    ]);
    expect(facture?.type).toBe('eau');
    const mvt = await db.get<{ code: string; description: string }>(
      "SELECT k.code, m.description FROM mouvements_financiers m JOIN categories_financieres k ON k.id = m.categorie_id WHERE m.origine_type = 'achat_electricite' AND m.origine_id = ?",
      [eau.achatId]
    );
    expect(mvt).toEqual({ code: 'eau', description: 'Vente de 5 m³ d’eau' });
  });

  test('le livre ne mélange pas l’eau aux ventes d’électricité', async () => {
    const db = await createMigratedDatabase();
    const { contratId } = await installer(db, { prix_m3: 600 });
    await acheterElectricite(db, { contratId, montantRecu: 5000, mode: 'especes', date: '2026-10-01' });
    await acheterElectricite(db, {
      contratId,
      montantRecu: 3000,
      mode: 'especes',
      date: '2026-10-01',
      compteur: 'eau',
    });
    const livre = await donneesLivre(
      db,
      '',
      { debut: '2026-10-01', fin: '2026-10-31', libelle: 'Octobre 2026' },
      '2026-10-31'
    );
    expect(livre.electricite).toHaveLength(1);
    expect(livre.synthese.electriciteKwh).toBe(20);
  });

  test('activer l’eau en cours de contrat, puis l’index de départ est figé', async () => {
    const db = await createMigratedDatabase();
    const { contratId } = await installer(db);
    await modifierConditionsContrat(db, contratId, { ...CONDITIONS, prix_m3: 500, releve_initial_eau: 12 });
    expect(await situationElectricite(db, contratId, 'eau')).toMatchObject({ dernier_index: 12, prix_kwh: 500 });
    await enregistrerReleve(db, { contratId, nouvelIndex: 14, date: '2026-10-20', compteur: 'eau' });
    await expect(
      modifierConditionsContrat(db, contratId, { ...CONDITIONS, prix_m3: 500, releve_initial_eau: 10 })
    ).rejects.toThrow(/ne peut plus changer/);
  });

  test('photo de relevé refusée si ce n’est pas une image JPEG', async () => {
    const db = await createMigratedDatabase();
    const { contratId } = await installer(db);
    await expect(
      enregistrerReleve(db, {
        contratId,
        nouvelIndex: 120,
        date: '2026-10-20',
        photo: 'data:text/html;base64,PHNjcmlwdD4=',
      })
    ).rejects.toThrow(/Photo/);
  });

  test('sauvegarde et restauration gardent frais, eau et photos', async () => {
    const db = await createMigratedDatabase();
    const { contratId } = await installer(db, {
      prix_m3: 600,
      charges: [{ libelle: 'Poubelle', montant: 1500, caution: 1000 }],
    });
    await genererEcheances(db, '2026-10-10');
    await enregistrerReleve(db, { contratId, nouvelIndex: 130, date: '2026-10-20', photo: PHOTO });
    const sauvegarde = JSON.parse(JSON.stringify(await exporterSauvegarde(db)));
    const autre = await createMigratedDatabase();
    await restaurerSauvegarde(autre, sauvegarde);
    expect(await chargesDuContrat(autre, contratId)).toHaveLength(1);
    const [oct] = await listerEcheancesDuMois(autre, 2026, 10, '2026-10-10');
    expect(await chargesDeLEcheance(autre, oct.id)).toContainEqual({ libelle: 'Poubelle', montant: 1500 });
    const [r] = await relevesDuContrat(autre, contratId);
    expect(await photoDuReleve(autre, r.id)).toBe(PHOTO);
    expect(await situationElectricite(autre, contratId, 'eau')).not.toBeNull();
  });
});

describe('mise à jour d’une base existante (V8 → V9)', () => {
  test('les données d’avant restent justes : électricité, échéances, cautions', async () => {
    const db = createNodeDatabase();
    await migrate(db, MIGRATIONS.slice(0, 8));
    const now = '2026-09-01T10:00:00.000Z';
    await db.run(
      "INSERT INTO logements (reference, type, loyer_indicatif, toilettes, cree_le) VALUES ('Chambre 1', 'chambre_salon', 25000, 1000, ?)",
      [now]
    );
    await db.run("INSERT INTO locataires (nom_complet, statut, cree_le) VALUES ('Awa', 'actif', ?)", [now]);
    await db.run(
      `INSERT INTO contrats (locataire_id, logement_id, date_debut, loyer, toilettes, caution, prix_kwh, releve_initial, jour_echeance, statut, cree_le)
       VALUES (1, 1, '2026-09-05', 25000, 1000, 50000, 250, 100, 5, 'actif', ?)`,
      [now]
    );
    await db.run(
      `INSERT INTO achats_electricite (contrat_id, date_achat, montant_recu, prix_kwh, kwh, montant_facture, ecart_arrondi, mode, cree_le)
       VALUES (1, '2026-09-10', 5000, 250, 20, 5000, 0, 'especes', ?)`,
      [now]
    );
    await db.run(
      `INSERT INTO releves (contrat_id, compteur, date_releve, ancien_index, nouvel_index, consommation, cree_le) VALUES (1, 'electricite', '2026-09-20', 100, 112, 12, ?)`,
      [now]
    );
    await migrate(db);
    expect(await situationElectricite(db, 1)).toMatchObject({
      achetes: 20,
      consommes: 12,
      stock: 8,
      dernier_index: 112,
    });
    expect(await situationElectricite(db, 1, 'eau')).toBeNull();
    expect(await getContratActif(db, 1)).toMatchObject({ charges_mensuelles: 0, caution_charges: 0, prix_m3: null });
    await genererEcheances(db, '2026-10-10');
    const [oct] = await listerEcheancesDuMois(db, 2026, 10, '2026-10-10');
    expect(oct.montant_du).toBe(26000);
    expect(await chargesDeLEcheance(db, oct.id)).toEqual([{ libelle: 'Toilettes', montant: 1000 }]);
  });
});

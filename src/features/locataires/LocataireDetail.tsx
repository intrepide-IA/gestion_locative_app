import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { CalendarDays, DoorOpen, Droplet, Pencil, ShieldAlert, Trash2, FileSignature, Wallet, Zap } from 'lucide-react-native';
import { FormCorrection, FormSuppression } from './CorrectionsLocataire';
import { useNavigation } from '@react-navigation/native';

import { Cible, useVisiteSi } from '../../components/visite/Visite';
import { VISITES } from '../../components/visite/visites';
import { ChampDate } from '../../components/ui/ChampDate';
import { ChampIndex } from '../../components/ui/ChampIndex';
import { BoutonsContact } from '../../components/ui/Contact';
import { Feuille, useDefilerFeuille } from '../../components/ui/Feuille';
import { confirmer, informer } from '../../components/ui/confirmer';
import { Badge, Bouton, Carte, Champ, Chargement, Choix, LigneInfo } from '../../components/ui/kit';
import { Text } from '../../components/ui/Text';
import { getDatabase } from '../../db/client';
import type { SqlDatabase } from '../../db/types';
import { messageErreur } from '../../domain/erreurs';
import { aujourdhui, formatDate, formatFCFA, formatMois, initiales, lireMontant, formatHeure } from '../../domain/format';
import type { Echeancier, StatutLigne } from '../../domain/echeances';
import { useRessource } from '../../hooks/useRessource';
import { useSuivi } from '../../hooks/useSuivi';
import {
  chargesDuContrat,
  contratsDuLocataire,
  getContratActif,
  getLocataire,
  modifierConditionsContrat,
  modifierFicheLocataire,
  retirerLocataire,
  cautionTotale,
  proposerSoldeCaution,
  terminerContrat,
  totalMensuel,
  type ChargeContrat,
  type Contrat,
  type LocataireAvecContrat,
} from '../../repositories/locataireRepository';
import type { Langue } from '../../i18n';
import { VueCalendrier } from './VueCalendrier';
import { ChoixLangue } from './ChoixLangue';
import { ChargesEditeur, lignesDepuis, lireFrais, type LigneFrais } from './ChargesEditeur';
import { degradations, getEtatDesLieux } from '../../repositories/etatDesLieuxRepository';
import { situationElectricite } from '../../repositories/electriciteRepository';
import { colors } from '../../theme/colors';
import { preparerRecu, preparerRecuEntree } from '../../documents';
import { useApercu } from '../../components/documents/Apercu';
import {
  echeancierDuLocataire,
  genererEcheances,
  LIBELLES_MODE,
  paiementsDuLocataire,
  situationLocataire,
  type PaiementDetaille,
  type SituationLocataire,
} from '../../repositories/loyerRepository';
import { AccesLocataire } from './AccesLocataire';
import { PaiementForm } from '../loyers/PaiementForm';
import { ElectriciteDetail } from '../electricite/ElectriciteDetail';
import { synchroniserNotifications } from '../../services/notifications';
import { tr } from '../../i18n';
import { Rangee } from '../../components/ui/Rangee';

type Vue = 'fiche' | 'modifier' | 'conditions' | 'depart' | 'correction' | 'suppression' | 'calendrier';

interface Props {
  locataireId: number | null;
  onFermer: () => void;
  /** Appelé après toute modification, pour rafraîchir la liste. */
  onModifie: () => void;
}

export function LocataireDetail({ locataireId, onFermer, onModifie }: Props) {
  const [vue, setVue] = useState<Vue>('fiche');
  const navigation = useNavigation<{ navigate: (ecran: string, params?: object) => void }>();
  const fermer = () => {
    setVue('fiche');
    onFermer();
  };
  const titres: Record<Vue, string> = {
    fiche: tr`Fiche locataire`,
    modifier: tr`Modifier la fiche`,
    conditions: tr`Conditions du contrat`,
    correction: tr`Corriger toutes les informations`,
    calendrier: tr`Jour de paiement`,
    suppression: tr`Supprimer le locataire`,
    depart: tr`Départ du locataire`,
  };
  return (
    <Feuille ouverte={locataireId !== null} onFermer={fermer} titre={titres[vue]}>
      {locataireId !== null ? (
        <Contenu
          locataireId={locataireId}
          vue={vue}
          setVue={setVue}
          onModifie={() => {
            setVue('fiche');
            onModifie();
          }}
          onRetire={() => {
            setVue('fiche');
            onModifie();
            onFermer();
          }}
          onOuvrirBail={(contratId) => {
            // La feuille se ferme d'abord : une fenêtre modale resterait au-dessus du nouvel écran.
            fermer();
            navigation.navigate('Bail', { contratId });
          }}
        />
      ) : null}
    </Feuille>
  );
}

interface Donnees {
  locataire: LocataireAvecContrat | null;
  contrat: Contrat | null;
  historique: Awaited<ReturnType<typeof contratsDuLocataire>>;
  situation: SituationLocataire;
  paiements: PaiementDetaille[];
  echeancier: Echeancier;
  /** Frais du contrat actif, en plus du loyer. */
  charges: ChargeContrat[];
}

function Contenu({
  locataireId,
  vue,
  setVue,
  onModifie,
  onRetire,
  onOuvrirBail,
}: {
  locataireId: number;
  vue: Vue;
  setVue: (v: Vue) => void;
  onModifie: () => void;
  onRetire: () => void;
  onOuvrirBail: (contratId: number) => void;
}) {
  const lire = useCallback(
    async (db: SqlDatabase): Promise<Donnees> => {
      await genererEcheances(db, aujourdhui());
      const jour = aujourdhui();
      const [locataire, contrat, historique, situation, paiements, echeancier] = await Promise.all([
        getLocataire(db, locataireId),
        getContratActif(db, locataireId),
        contratsDuLocataire(db, locataireId),
        situationLocataire(db, locataireId),
        paiementsDuLocataire(db, locataireId),
        echeancierDuLocataire(db, locataireId, jour, 6),
      ]);
      void synchroniserNotifications();
      const charges = contrat ? await chargesDuContrat(db, contrat.id) : [];
      return { locataire, contrat, historique, situation, paiements, echeancier, charges };
    },
    [locataireId]
  );
  const { donnees, chargement, rafraichir } = useRessource<Donnees>(lire, {
    locataire: null,
    contrat: null,
    historique: [],
    situation: { du: 0, regle: 0, dette: 0, credit: 0 },
    paiements: [],
    echeancier: { lignes: [], payeJusqua: null, prochain: null },
    charges: [],
  });
  const { locataire, contrat, historique, situation, paiements, echeancier, charges } = donnees;
  const [encaisser, setEncaisser] = useState(false);
  const ouvrirApercu = useApercu();
  const suivi = useSuivi();
  const [compteurOuvert, setCompteurOuvert] = useState<'electricite' | 'eau' | null>(null);
  useVisiteSi('fiche', VISITES.fiche, vue === 'fiche' && locataire !== null, useDefilerFeuille());

  if (chargement && !locataire) return <Chargement />;
  if (!locataire) return <Text className="text-muted text-center py-8">{tr`Locataire introuvable.`}</Text>;

  const apres = () => {
    rafraichir();
    onModifie();
  };

  if (vue === 'modifier') return <FormFiche locataire={locataire} onEnregistre={apres} />;
  if (vue === 'conditions' && contrat) return <FormConditions contrat={contrat} charges={charges} onEnregistre={apres} />;
  if (vue === 'depart' && contrat) return <FormDepart contrat={contrat} nom={locataire.nom_complet} onEnregistre={apres} />;
  if (vue === 'calendrier' && contrat) return <VueCalendrier contrat={contrat} onEnregistre={apres} />;
  if (vue === 'correction' && contrat) return <FormCorrection locataire={locataire} contrat={contrat} onEnregistre={apres} />;
  if (vue === 'suppression') return <FormSuppression locataire={locataire} onSupprime={onRetire} />;

  const retirer = async () => {
    const ok = await confirmer(
      tr`Retirer ce locataire ?`,
      tr`Sa fiche sera archivée : ses contrats et son historique restent conservés. S’il a un accès à son espace, il sera coupé.`,
      tr`Retirer`,
      true
    );
    if (!ok) return;
    try {
      await retirerLocataire(await getDatabase(), locataire.id);
      onRetire();
    } catch (error) {
      informer(tr`Impossible de retirer`, messageErreur(error));
    }
  };

  return (
    <>
      <View className="items-center">
        <View className="w-16 h-16 rounded-full bg-primary items-center justify-center">
          <Text className="text-white text-xl font-bold">{initiales(locataire.nom_complet)}</Text>
        </View>
        <Text className="text-xl font-bold text-ink mt-2 text-center">{locataire.nom_complet}</Text>
        <View className="mt-1">
          <Badge libelle={contrat ? tr`Locataire actif` : tr`Parti`} ton={contrat ? 'succes' : 'neutre'} />
        </View>
        {locataire.telephone ? <Text className="text-muted mt-1">{locataire.telephone}</Text> : null}
      </View>
      <Cible id="fiche.contact">
        <BoutonsContact telephone={locataire.telephone} />
      </Cible>

      <Carte>
        <Text className="text-base font-bold text-ink tracking-[-0.2px] mb-1">{tr`Situation`}</Text>
        <LigneInfo
          libelle={tr`Reste à payer`}
          valeur={<Text className={`font-bold ${situation.dette > 0 ? 'text-danger' : 'text-primary'}`}>{formatFCFA(situation.dette)}</Text>}
        />
        {situation.credit > 0 ? <LigneInfo libelle={tr`Gardé pour la suite`} valeur={formatFCFA(situation.credit)} /> : null}
        <LigneInfo libelle={tr`Total réglé`} valeur={formatFCFA(situation.regle)} />
      </Carte>
      <Cible id="fiche.encaisser">
        <Bouton titre={tr`Encaisser un paiement`} icone={<Wallet size={18} color={colors.white} />} onPress={() => setEncaisser(true)} />
      </Cible>

      {echeancier.lignes.length ? <CarteEcheancier echeancier={echeancier} /> : null}

      <AccesLocataire locataire={{ id: locataire.id, nom: locataire.nom_complet, telephone: locataire.telephone, langue: locataire.langue }} logement={locataire.logement_reference ?? tr`votre logement`} actif={contrat !== null} />

      {contrat ? (
        <Cible id="fiche.bail">
          <Bouton
            titre={tr`Contrat de bail (signature, PDF)`}
            variante="secondaire"
            icone={<FileSignature size={18} color={colors.primary} />}
            onPress={() => onOuvrirBail(contrat.id)}
          />
        </Cible>
      ) : null}
      {contrat && suivi.electricite ? (
        <Cible id="fiche.electricite">
          <Bouton
            titre={tr`Électricité (stock, ventes, relevés)`}
            variante="secondaire"
            icone={<Zap size={18} color={colors.primary} />}
            onPress={() => setCompteurOuvert('electricite')}
          />
        </Cible>
      ) : null}
      {contrat?.prix_m3 && suivi.eau ? (
        <Bouton titre={tr`Eau (stock, ventes, relevés)`} variante="secondaire" icone={<Droplet size={18} color={colors.primary} />} onPress={() => setCompteurOuvert('eau')} />
      ) : null}

      {contrat ? (
        <Carte>
          <Text className="text-base font-bold text-ink tracking-[-0.2px] mb-1">{tr`Contrat en cours`}</Text>
          <LigneInfo libelle={tr`Logement`} valeur={locataire.logement_reference ?? '—'} />
          <LigneInfo libelle={tr`Depuis le`} valeur={formatDate(contrat.date_debut)} />
          {contrat.date_fin ? <LigneInfo libelle={tr`Fin prévue`} valeur={formatDate(contrat.date_fin)} /> : null}
          <LigneInfo libelle={tr`Loyer`} valeur={formatFCFA(contrat.loyer)} />
          <LigneInfo libelle={tr`Toilettes`} valeur={formatFCFA(contrat.toilettes)} />
          {charges
            .filter((c) => c.montant > 0)
            .map((c) => (
              <LigneInfo key={c.id} libelle={c.libelle} valeur={tr`${formatFCFA(c.montant)} / mois`} />
            ))}
          <LigneInfo libelle={tr`Total mensuel`} valeur={<Text className="font-bold text-ink">{formatFCFA(totalMensuel(contrat))}</Text>} />
          <LigneInfo libelle={tr`Échéance`} valeur={tr`le ${contrat.jour_echeance} du mois`} />
          {contrat.type === 'bail' ? (
            <Bouton
              titre={tr`Jour de paiement et dates`}
              variante="secondaire"
              icone={<CalendarDays size={18} color={colors.primary} />}
              onPress={() => setVue('calendrier')}
            />
          ) : null}
          <LigneInfo libelle={tr`Caution loyer`} valeur={formatFCFA(contrat.caution)} />
          {contrat.caution_electricite ? <LigneInfo libelle={tr`Caution électricité`} valeur={formatFCFA(contrat.caution_electricite)} /> : null}
          {contrat.caution_eau ? <LigneInfo libelle={tr`Caution eau`} valeur={formatFCFA(contrat.caution_eau)} /> : null}
          {charges
            .filter((c) => c.caution > 0)
            .map((c) => (
              <LigneInfo key={c.id} libelle={tr`Caution ${c.libelle.toLocaleLowerCase('fr')}`} valeur={formatFCFA(c.caution)} />
            ))}
          {contrat.type === 'bail' ? (
            <Bouton titre={tr`Reçu d’entrée`} variante="secondaire" onPress={() => ouvrirApercu(() => preparerRecuEntree(contrat.id))} />
          ) : null}
          {suivi.electricite ? <LigneInfo libelle={tr`Prix du kWh`} valeur={formatFCFA(contrat.prix_kwh)} /> : null}
          {suivi.electricite ? <LigneInfo libelle={tr`Relevé initial`} valeur={`${contrat.releve_initial} kWh`} /> : null}
          {contrat.prix_m3 && suivi.eau ? (
            <>
              <LigneInfo libelle={tr`Eau au compteur`} valeur={`${formatFCFA(contrat.prix_m3)} / m³`} />
              <LigneInfo libelle={tr`Index initial de l’eau`} valeur={`${String(contrat.releve_initial_eau).replace('.', ',')} m³`} />
            </>
          ) : null}
        </Carte>
      ) : null}

      {locataire.piece_identite || locataire.notes ? (
        <Carte>
          {locataire.piece_identite ? <LigneInfo libelle={tr`Pièce d’identité`} valeur={locataire.piece_identite} /> : null}
          {locataire.notes ? <Text className="text-muted pt-2">{locataire.notes}</Text> : null}
        </Carte>
      ) : null}

      {historique.filter((c) => c.statut === 'termine').length ? (
        <Carte>
          <Text className="text-base font-bold text-ink tracking-[-0.2px] mb-1">{tr`Contrats terminés`}</Text>
          {historique
            .filter((c) => c.statut === 'termine')
            .map((c) => (
              <LigneInfo
                key={c.id}
                libelle={c.logement_reference}
                valeur={`${formatDate(c.date_debut)} → ${c.date_sortie ? formatDate(c.date_sortie) : '—'}`}
              />
            ))}
        </Carte>
      ) : null}

      {paiements.length ? (
        <Carte>
          <Text className="text-base font-bold text-ink tracking-[-0.2px] mb-1">{tr`Paiements`}</Text>
          {paiements.slice(0, 10).map((p) => (
            <LigneInfo
              key={p.id}
              libelle={tr`${formatDate(p.date_paiement)} à ${formatHeure(p.cree_le)} · ${tr(LIBELLES_MODE[p.mode])}${p.annule_le ? tr` · annulé` : ''}`}
              valeur={
                <Text
                  onPress={() => ouvrirApercu(() => preparerRecu(p.id))}
                  className={`font-semibold ${p.annule_le ? 'text-muted line-through' : 'text-primary'}`}
                  accessibilityRole="button"
                  accessibilityHint={tr`Voir le reçu`}
                >
                  {formatFCFA(p.montant)}
                </Text>
              }
            />
          ))}
          <Text className="text-muted text-xs pt-2">{tr`Touchez un montant pour partager son reçu.`}</Text>
        </Carte>
      ) : null}

      <ElectriciteDetail
        compteur={compteurOuvert ?? 'electricite'}
        contratId={compteurOuvert && contrat ? contrat.id : null}
        onFermer={() => setCompteurOuvert(null)}
        onModifie={apres}
      />

      <PaiementForm
        ouverte={encaisser}
        locataire={{ id: locataire.id, nom: locataire.nom_complet }}
        montantSuggere={situation.dette}
        onFermer={() => setEncaisser(false)}
        onEnregistre={apres}
      />

      <Bouton titre={tr`Modifier la fiche`} variante="secondaire" icone={<Pencil size={18} color={colors.primary} />} onPress={() => setVue('modifier')} />
      {contrat ? (
        <>
          <Bouton
            titre={tr`Modifier les conditions`}
            variante="secondaire"
            icone={<FileSignature size={18} color={colors.primary} />}
            onPress={() => setVue('conditions')}
          />
          <Bouton titre={tr`Enregistrer le départ`} variante="danger" icone={<DoorOpen size={18} color={colors.danger} />} onPress={() => setVue('depart')} />
        </>
      ) : (
        <Bouton titre={tr`Retirer de la liste`} variante="danger" icone={<Trash2 size={18} color={colors.danger} />} onPress={retirer} />
      )}

      <View className="mt-2 pt-3 border-t border-border gap-2">
        <Text className="text-base font-bold text-ink tracking-[-0.2px]">{tr`Corrections (code PIN et motif)`}</Text>
        {contrat ? (
          <Bouton titre={tr`Corriger toutes les informations`} variante="discret" icone={<ShieldAlert size={18} color={colors.primary} />} onPress={() => setVue('correction')} />
        ) : null}
        <Bouton titre={tr`Supprimer définitivement`} variante="discret" icone={<Trash2 size={18} color={colors.danger} />} onPress={() => setVue('suppression')} />
      </View>
    </>
  );
}

function FormFiche({ locataire, onEnregistre }: { locataire: LocataireAvecContrat; onEnregistre: () => void }) {
  const [nom, setNom] = useState(locataire.nom_complet);
  const [telephone, setTelephone] = useState(locataire.telephone ?? '');
  const [piece, setPiece] = useState(locataire.piece_identite ?? '');
  const [notes, setNotes] = useState(locataire.notes ?? '');
  const [langue, setLangue] = useState<Langue>(locataire.langue);
  const [erreur, setErreur] = useState('');
  const [enCours, setEnCours] = useState(false);

  const enregistrer = async () => {
    setEnCours(true);
    setErreur('');
    try {
      await modifierFicheLocataire(await getDatabase(), locataire.id, { nom_complet: nom, telephone, piece_identite: piece, notes, langue });
      onEnregistre();
    } catch (error) {
      setErreur(messageErreur(error, tr`Enregistrement impossible.`));
      setEnCours(false);
    }
  };

  return (
    <>
      <Champ libelle={tr`Nom complet`} obligatoire value={nom} onChangeText={setNom} />
      <Champ
        libelle={tr`Téléphone (WhatsApp)`}
        value={telephone}
        onChangeText={setTelephone}
        keyboardType="phone-pad"
        placeholder={tr`01 XX XX XX XX`}
        aide={tr`Le numéro WhatsApp de préférence : reçus et factures lui sont envoyés directement.`}
      />
      <Champ libelle={tr`Pièce d’identité`} value={piece} onChangeText={setPiece} />
      <ChoixLangue valeur={langue} onChange={setLangue} />
      <Champ libelle={tr`Notes internes`} value={notes} onChangeText={setNotes} multiline placeholder={tr`Visibles par vous seul`} />
      {erreur ? <Text className="text-danger text-center">{erreur}</Text> : null}
      <Bouton titre={tr`Enregistrer`} onPress={enregistrer} chargement={enCours} />
    </>
  );
}

function FormConditions({ contrat, charges, onEnregistre }: { contrat: Contrat; charges: ChargeContrat[]; onEnregistre: () => void }) {
  const [frais, setFrais] = useState<LigneFrais[]>(() => lignesDepuis(charges));
  const suivi = useSuivi();
  const [eau, setEau] = useState<'sans' | 'compteur'>(contrat.prix_m3 ? 'compteur' : 'sans');
  const [prixM3, setPrixM3] = useState(contrat.prix_m3 ? String(contrat.prix_m3) : '600');
  const [releveEau, setReleveEau] = useState(contrat.prix_m3 ? String(contrat.releve_initial_eau).replace('.', ',') : '');
  const [loyer, setLoyer] = useState(String(contrat.loyer));
  const [toilettes, setToilettes] = useState(String(contrat.toilettes));
  const [caution, setCaution] = useState(String(contrat.caution));
  const [cautionElec, setCautionElec] = useState(String(contrat.caution_electricite ?? 0));
  const [cautionEau, setCautionEau] = useState(String(contrat.caution_eau ?? 0));
  const [prixKwh, setPrixKwh] = useState(String(contrat.prix_kwh));
  const [jour, setJour] = useState(String(contrat.jour_echeance));
  const [avecFin, setAvecFin] = useState<'non' | 'oui'>(contrat.date_fin ? 'oui' : 'non');
  const [dateFin, setDateFin] = useState(contrat.date_fin ?? contrat.date_debut);
  const [erreur, setErreur] = useState('');
  const [enCours, setEnCours] = useState(false);

  const enregistrer = async () => {
    const v = [loyer, toilettes, caution, prixKwh, jour, cautionElec, cautionEau].map(lireMontant);
    if (v.some((x) => x === null)) {
      setErreur(tr`Montants en FCFA, chiffres uniquement.`);
      return;
    }
    const lecture = lireFrais(frais);
    if ('erreur' in lecture) return setErreur(lecture.erreur);
    const m3 = eau === 'compteur' ? lireMontant(prixM3) : null;
    if (eau === 'compteur' && !m3) return setErreur(tr`Indiquez le prix du m³ d’eau (FCFA, supérieur à 0).`);
    const indexEau = releveEau.trim() === '' ? 0 : Number(releveEau.replace(',', '.'));
    if (!Number.isFinite(indexEau) || indexEau < 0) return setErreur(tr`Index du compteur d’eau invalide.`);
    setEnCours(true);
    setErreur('');
    try {
      await modifierConditionsContrat(await getDatabase(), contrat.id, {
        date_fin: avecFin === 'oui' ? dateFin : null,
        loyer: v[0]!,
        toilettes: v[1]!,
        caution: v[2]!,
        caution_electricite: v[5]!,
        caution_eau: v[6]!,
        prix_kwh: v[3]!,
        jour_echeance: v[4]!,
        charges: lecture.charges,
        prix_m3: m3,
        // L'index de départ ne compte que si l'eau passe au compteur maintenant.
        releve_initial_eau: contrat.prix_m3 ? contrat.releve_initial_eau : indexEau,
      });
      onEnregistre();
    } catch (error) {
      setErreur(messageErreur(error, tr`Enregistrement impossible.`));
      setEnCours(false);
    }
  };

  return (
    <>
      <Text className="text-muted">
        {tr`Les nouveaux montants s’appliqueront aux prochaines échéances. Les échéances déjà créées ne changent pas.`}
      </Text>
      <Rangee>
        <View className="flex-1">
          <Champ libelle={tr`Loyer (FCFA)`} value={loyer} onChangeText={setLoyer} keyboardType="number-pad" />
        </View>
        <View className="flex-1">
          <Champ libelle={tr`Toilettes (FCFA)`} value={toilettes} onChangeText={setToilettes} keyboardType="number-pad" />
        </View>
      </Rangee>
      <Rangee>
        <View className="flex-1">
          <Champ libelle={tr`Caution loyer (FCFA)`} value={caution} onChangeText={setCaution} keyboardType="number-pad" />
        </View>
        <View className="flex-1">
          <Champ libelle={tr`Échéance (jour)`} value={jour} onChangeText={setJour} keyboardType="number-pad" />
        </View>
      </Rangee>
      {suivi.electricite ? (
        <>
          <Champ libelle={tr`Caution électricité`} value={cautionElec} onChangeText={setCautionElec} keyboardType="number-pad" />
          <Champ libelle={tr`Prix du kWh (FCFA)`} value={prixKwh} onChangeText={setPrixKwh} keyboardType="number-pad" />
        </>
      ) : null}

      <Text className="text-base font-bold text-ink tracking-[-0.2px] mt-2">{tr`Frais en plus du loyer`}</Text>
      <ChargesEditeur lignes={frais} onChange={setFrais} />

      {suivi.eau ? (
        <>
          <Text className="text-base font-bold text-ink tracking-[-0.2px] mt-2">{tr`Eau`}</Text>
          <Champ libelle={tr`Caution eau`} value={cautionEau} onChangeText={setCautionEau} keyboardType="number-pad" />
          <Choix
            libelle=""
            options={[
              { valeur: 'sans', libelle: tr`Sans compteur`, detail: tr`Rien, ou forfait dans les frais` },
              { valeur: 'compteur', libelle: tr`Au compteur`, detail: tr`Comme l’électricité` },
            ]}
            valeur={eau}
            onChange={setEau}
          />
        </>
      ) : null}
      {suivi.eau && eau === 'compteur' ? (
        <>
          <Champ libelle={tr`Prix du m³ (FCFA)`} value={prixM3} onChangeText={setPrixM3} keyboardType="number-pad" />
          {contrat.prix_m3 ? null : (
            <ChampIndex
              libelle={tr`Index du compteur d’eau aujourd’hui`}
              valeur={releveEau}
              onChange={setReleveEau}
              compteur="eau"
              indexPrecedent={null}
              placeholder="0"
              aide={tr`Point de départ du suivi : la consommation est comptée à partir de cet index.`}
            />
          )}
        </>
      ) : null}

      <Choix
        libelle={tr`Fin du contrat`}
        options={[
          { valeur: 'non', libelle: tr`Sans date de fin` },
          { valeur: 'oui', libelle: tr`Date de fin prévue` },
        ]}
        valeur={avecFin}
        onChange={setAvecFin}
      />
      {avecFin === 'oui' ? (
        <ChampDate libelle={tr`Date de fin`} valeur={dateFin} onChange={setDateFin} minimum={contrat.date_debut} />
      ) : null}
      <Text className="text-muted text-xs">{tr`Un rappel est envoyé 7 jours avant la date de fin.`}</Text>
      {erreur ? <Text className="text-danger text-center">{erreur}</Text> : null}
      <Bouton titre={tr`Enregistrer les conditions`} onPress={enregistrer} chargement={enCours} />
    </>
  );
}

function FormDepart({ contrat, nom, onEnregistre }: { contrat: Contrat; nom: string; onEnregistre: () => void }) {
  const [date, setDate] = useState(aujourdhui());
  const lire = useCallback(
    async (db: SqlDatabase) => {
      const [situation, entree, sortie, elec, eauCompteur] = await Promise.all([
        situationLocataire(db, contrat.locataire_id),
        getEtatDesLieux(db, contrat.id, 'entree', aujourdhui()),
        getEtatDesLieux(db, contrat.id, 'sortie', aujourdhui()),
        situationElectricite(db, contrat.id),
        situationElectricite(db, contrat.id, 'eau'),
      ]);
      return {
        dette: situation.dette,
        // Électricité (et eau au compteur) consommée au-delà du crédit payé : à retenir sur la caution.
        deficitElectricite: elec && elec.stock < 0 ? Math.round(-elec.stock * elec.prix_kwh) : 0,
        deficitEau: eauCompteur && eauCompteur.stock < 0 ? Math.round(-eauCompteur.stock * eauCompteur.prix_kwh) : 0,
        degradations: entree.enregistre && sortie.enregistre ? degradations(entree.elements, sortie.elements) : [],
      };
    },
    [contrat.id, contrat.locataire_id]
  );
  const { donnees, chargement } = useRessource(lire, { dette: 0, deficitElectricite: 0, deficitEau: 0, degradations: [] as ReturnType<typeof degradations> });
  const [reparations, setReparations] = useState('');
  const [eau, setEau] = useState('');
  const [motif, setMotif] = useState('');
  const [erreur, setErreur] = useState('');
  const [enCours, setEnCours] = useState(false);

  const montantReparations = reparations.trim() === '' ? 0 : lireMontant(reparations);
  const montantEau = eau.trim() === '' ? 0 : lireMontant(eau);
  const charges = donnees.deficitElectricite + donnees.deficitEau + (montantEau ?? 0);
  const fonds = cautionTotale(contrat);
  const d = proposerSoldeCaution(fonds, donnees.dette, montantReparations ?? 0, charges);
  const motifCharges = [
    donnees.deficitElectricite ? tr`électricité consommée ${formatFCFA(donnees.deficitElectricite)}` : '',
    donnees.deficitEau ? tr`eau consommée au compteur ${formatFCFA(donnees.deficitEau)}` : '',
    montantEau ? tr`eau ou frais ${formatFCFA(montantEau)}` : '',
  ]
    .filter(Boolean)
    .join(', ');

  const enregistrer = async () => {
    if (montantReparations === null) return setErreur(tr`Montant des réparations invalide.`);
    if (montantEau === null) return setErreur(tr`Montant de l’eau invalide.`);
    const ok = await confirmer(
      tr`Confirmer le départ ?`,
      tr`Le contrat de ${nom} sera terminé le ${formatDate(date)}. Cautions : ${formatFCFA(d.retenueImpayes)} pour les loyers, ${formatFCFA(
        d.retenueCharges
      )} pour les charges, ${formatFCFA(d.retenueReparations)} pour les réparations, ${formatFCFA(d.cautionRendue)} rendus au locataire.`,
      tr`Confirmer le départ`
    );
    if (!ok) return;
    setEnCours(true);
    setErreur('');
    try {
      await terminerContrat(await getDatabase(), contrat.id, date, {
        retenueImpayes: d.retenueImpayes,
        retenueReparations: d.retenueReparations,
        retenueCharges: d.retenueCharges,
        motifCharges,
        motifReparations: motif,
        cautionRendue: d.cautionRendue,
      });
      onEnregistre();
    } catch (error) {
      setErreur(messageErreur(error, tr`Enregistrement impossible.`));
      setEnCours(false);
    }
  };

  if (chargement) return <Chargement />;

  return (
    <>
      <Text className="text-muted">
        {tr`Le contrat est terminé à cette date et le logement redevient libre. La caution n’est pas un loyer : on en retire les loyers impayés et les réparations, et on rend le reste.`}
      </Text>
      <ChampDate libelle={tr`Date de sortie`} valeur={date} onChange={setDate} minimum={contrat.date_debut} />
      {donnees.degradations.length ? (
        <View className="rounded-xl p-3 bg-danger/10">
          <Text className="font-semibold text-danger">{tr`Dégradations constatées (état des lieux)`}</Text>
          {donnees.degradations.map((g) => (
            <Text key={g.element} className="text-ink text-sm">
              • {g.element}
            </Text>
          ))}
        </View>
      ) : null}
      {donnees.deficitElectricite ? (
        <Text className="text-ink text-sm">
          {tr`Électricité consommée sans crédit : `}<Text className="font-bold">{formatFCFA(donnees.deficitElectricite)}</Text>{tr`, retenue sur la caution.`}
        </Text>
      ) : null}
      {donnees.deficitEau ? (
        <Text className="text-ink text-sm">
          {tr`Eau consommée sans crédit (compteur) : `}<Text className="font-bold">{formatFCFA(donnees.deficitEau)}</Text>{tr`, retenue sur la caution.`}
        </Text>
      ) : null}
      <Champ
        libelle={tr`Eau ou frais à payer (FCFA)`}
        value={eau}
        onChangeText={setEau}
        keyboardType="number-pad"
        placeholder="0"
        aide={tr`Eau ou frais restant à régler (hors compteur d’eau, déjà compté), s’il y en a.`}
      />
      <Champ
        libelle={tr`Coût des réparations (FCFA)`}
        value={reparations}
        onChangeText={setReparations}
        keyboardType="number-pad"
        placeholder="0"
        aide={tr`Dégradations à réparer aux frais du locataire.`}
      />
      {montantReparations ? <Champ libelle={tr`Réparations concernées`} obligatoire value={motif} onChangeText={setMotif} placeholder={tr`Ex. porte, robinet`} /> : null}
      <Carte>
        <Text className="text-base font-bold text-ink tracking-[-0.2px] mb-1">{tr`Décompte de la caution`}</Text>
        <LigneInfo libelle={tr`Cautions versées à l’entrée`} valeur={formatFCFA(fonds)} />
        <LigneInfo libelle={tr`− Loyers impayés`} valeur={formatFCFA(d.retenueImpayes)} />
        <LigneInfo libelle={tr`− Charges (électricité, eau, frais)`} valeur={formatFCFA(d.retenueCharges)} />
        <LigneInfo libelle={tr`− Réparations`} valeur={formatFCFA(d.retenueReparations)} />
        <LigneInfo libelle={tr`À rendre au locataire`} valeur={<Text className="font-bold text-primary">{formatFCFA(d.cautionRendue)}</Text>} />
        {d.resteDu > 0 ? (
          <Text className="text-danger text-sm pt-2">{tr`Les cautions ne suffisent pas : ${nom} doit encore ${formatFCFA(d.resteDu)}.`}</Text>
        ) : null}
      </Carte>
      {erreur ? <Text className="text-danger text-center">{erreur}</Text> : null}
      <Bouton titre={tr`Enregistrer le départ`} variante="danger" onPress={enregistrer} chargement={enCours} />
    </>
  );
}

const STATUTS_LIGNE: Record<StatutLigne, { libelle: string; ton: 'succes' | 'attention' | 'erreur' | 'neutre' }> = {
  payee: { libelle: tr`Payé`, ton: 'succes' },
  avance: { libelle: tr`Payé`, ton: 'succes' },
  partielle: { libelle: tr`Partiel`, ton: 'attention' },
  en_attente: { libelle: tr`À payer`, ton: 'attention' },
  en_retard: { libelle: tr`En retard`, ton: 'erreur' },
  a_venir: { libelle: tr`À venir`, ton: 'neutre' },
};

/** Échéancier : où en est le locataire (payé jusqu'à…), prochain paiement, mois passés et à venir. */
function CarteEcheancier({ echeancier: e }: { echeancier: Echeancier }) {
  const [tout, setTout] = useState(false);
  // Par défaut : les 3 derniers mois facturés et les 4 suivants.
  const premierFutur = e.lignes.findIndex((l) => l.futur);
  const pivot = premierFutur === -1 ? e.lignes.length : premierFutur;
  const visibles = tout ? e.lignes : e.lignes.slice(Math.max(0, pivot - 3), pivot + 4);
  const enRetard = e.prochain?.enRetard ?? false;
  return (
    <Carte>
      <Text className="text-base font-bold text-ink tracking-[-0.2px] mb-2">{tr`Échéancier`}</Text>
      <Rangee className="gap-3 mb-2">
        <View className="flex-1 rounded-xl bg-primary/10 p-3">
          <Text className="text-xs text-muted">{tr`Payé jusqu’à`}</Text>
          <Text className="font-bold text-primary mt-0.5">{e.payeJusqua ? formatMois(e.payeJusqua.mois, e.payeJusqua.annee) : tr`Aucun mois`}</Text>
        </View>
        <View className={`flex-1 rounded-xl p-3 ${enRetard ? 'bg-danger/10' : 'bg-accent/15'}`}>
          <Text className="text-xs text-muted">{enRetard ? tr`En retard depuis le` : tr`Prochain paiement`}</Text>
          <Text className={`font-bold mt-0.5 ${enRetard ? 'text-danger' : 'text-ink'}`}>
            {e.prochain ? `${formatDate(e.prochain.date)}` : '—'}
          </Text>
          {e.prochain ? <Text className="text-xs text-muted">{formatFCFA(e.prochain.montant)}</Text> : null}
        </View>
      </Rangee>
      {visibles.map((l) => {
        const st = STATUTS_LIGNE[l.statut];
        return (
          <View key={`${l.annee}-${l.mois}`} className="flex-row items-center py-2 border-b border-border">
            <View className="flex-1">
              <Text className={`font-medium ${l.futur ? 'text-muted' : 'text-ink'}`}>{formatMois(l.mois, l.annee)}</Text>
              <Text className="text-xs text-muted">
                {tr`Échéance ${formatDate(l.date)} · ${formatFCFA(l.montant)}`}
              </Text>
            </View>
            <Badge libelle={st.libelle} ton={st.ton} />
          </View>
        );
      })}
      {e.lignes.length > visibles.length || tout ? (
        <Pressable onPress={() => setTout((t) => !t)} accessibilityRole="button" className="pt-2">
          <Text className="text-primary text-sm font-medium text-center">{tout ? tr`Réduire` : tr`Tout afficher (${e.lignes.length} mois)`}</Text>
        </Pressable>
      ) : null}
    </Carte>
  );
}

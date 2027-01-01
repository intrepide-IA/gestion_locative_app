import { useCallback, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { BellRing, Camera, Droplet, Gauge, Power, Share2, Zap } from 'lucide-react-native';

import { ChampDate } from '../../components/ui/ChampDate';
import { ChampIndex } from '../../components/ui/ChampIndex';
import { BoutonsContact } from '../../components/ui/Contact';
import { confirmer, informer } from '../../components/ui/confirmer';
import { Feuille, useDefilerFeuille } from '../../components/ui/Feuille';
import { DemandeMotif } from '../../components/ui/DemandeMotif';
import { Badge, Bouton, Carte, Champ, Chargement, Choix, LigneInfo } from '../../components/ui/kit';
import { Cible, useVisiteSi } from '../../components/visite/Visite';
import { VISITES } from '../../components/visite/visites';
import { Text } from '../../components/ui/Text';
import { getDatabase } from '../../db/client';
import type { SqlDatabase } from '../../db/types';
import { preparerAvisElectricite, preparerFactureElectricite } from '../../documents';
import { useApercu } from '../../components/documents/Apercu';
import { COMPTEURS, formatQuantite, type Compteur } from '../../domain/compteurs';
import { ajouterJours, calculerAchat, LIBELLES_STOCK, type EtatStock } from '../../domain/electricite';
import { messageErreur } from '../../domain/erreurs';
import { aujourdhui, formatDate, formatFCFA, lireMontant, formatHeure } from '../../domain/format';
import { useRessource } from '../../hooks/useRessource';
import {
  achatsDuContrat,
  acheterElectricite,
  annulerAchat,
  arreterClientElectricite,
  enregistrerReleve,
  photoDuReleve,
  relevesDuContrat,
  situationElectricite,
  type Achat,
  type Releve,
  type ResultatAchat,
  type SituationElectricite,
} from '../../repositories/electriciteRepository';
import { LIBELLES_MODE, type ModePaiement } from '../../repositories/loyerRepository';
import { colors } from '../../theme/colors';
import { tr } from '../../i18n';
import { Rangee } from '../../components/ui/Rangee';

export const formatKwh = (kwh: number) => `${String(kwh).replace('.', ',')} kWh`;

/** Icône du compteur : éclair (électricité) ou goutte (eau). */
export function IconeCompteur({ compteur, size = 18, color }: { compteur: Compteur; size?: number; color: string }) {
  return compteur === 'eau' ? <Droplet size={size} color={color} /> : <Zap size={size} color={color} />;
}

export function tonStock(etat: EtatStock): 'succes' | 'attention' | 'erreur' {
  return etat === 'ok' ? 'succes' : etat === 'bas' ? 'attention' : 'erreur';
}

type Vue = 'detail' | 'vente' | 'releve' | 'avis';

/** Fiche d'un compteur (électricité ou eau) d'un contrat : stock, ventes, relevés et historiques. */
export function ElectriciteDetail({
  contratId,
  onFermer,
  onModifie,
  compteur = 'electricite',
}: {
  contratId: number | null;
  onFermer: () => void;
  onModifie: () => void;
  compteur?: Compteur;
}) {
  const [vue, setVue] = useState<Vue>('detail');
  const fermer = () => {
    setVue('detail');
    onFermer();
  };
  const c = COMPTEURS[compteur];
  const titres: Record<Vue, string> = { detail: c.nom, vente: tr`Vendre des ${c.unite}`, releve: tr`Relevé du compteur`, avis: tr`Avertir le locataire` };
  return (
    <Feuille ouverte={contratId !== null} onFermer={fermer} titre={titres[vue]}>
      {contratId !== null ? (
        <Contenu
          key={`${compteur}-${contratId}`}
          compteur={compteur}
          contratId={contratId}
          vue={vue}
          setVue={setVue}
          onModifie={onModifie}
          onArrete={() => {
            onModifie();
            fermer();
          }}
        />
      ) : null}
    </Feuille>
  );
}

interface Donnees {
  situation: SituationElectricite | null;
  achats: Achat[];
  releves: Releve[];
}

function Contenu({
  compteur,
  contratId,
  vue,
  setVue,
  onModifie,
  onArrete,
}: {
  compteur: Compteur;
  contratId: number;
  vue: Vue;
  setVue: (v: Vue) => void;
  onModifie: () => void;
  onArrete: () => void;
}) {
  const lire = useCallback(
    async (db: SqlDatabase): Promise<Donnees> => {
      const [situation, achats, releves] = await Promise.all([
        situationElectricite(db, contratId, compteur),
        achatsDuContrat(db, contratId, compteur),
        relevesDuContrat(db, contratId, compteur),
      ]);
      return { situation, achats, releves };
    },
    [contratId, compteur]
  );
  const { donnees, chargement, rafraichir } = useRessource(lire, { situation: null, achats: [], releves: [] });
  const { situation: s, achats, releves } = donnees;
  const ouvrirApercu = useApercu();
  const [aAnnuler, setAAnnuler] = useState<number | null>(null);
  const [photo, setPhoto] = useState<{ releveId: number; image: string | null } | null>(null);
  useVisiteSi('compteur', VISITES.compteur, vue === 'detail' && s !== null && compteur === 'electricite', useDefilerFeuille());
  const formatKwh = (n: number) => formatQuantite(n, compteur);
  const d = COMPTEURS[compteur];
  const voirPhoto = async (releveId: number) => {
    if (photo?.releveId === releveId) return setPhoto(null);
    setPhoto({ releveId, image: null });
    try {
      setPhoto({ releveId, image: await photoDuReleve(await getDatabase(), releveId) });
    } catch (error) {
      setPhoto(null);
      informer(tr`Photo indisponible`, messageErreur(error));
    }
  };

  if (chargement && !s) return <Chargement />;
  if (!s)
    return (
      <Text className="text-muted text-center py-8">
        {compteur === 'eau' ? tr`L’eau de ce contrat n’est pas suivie au compteur : indiquez le prix du m³ dans les conditions du contrat.` : tr`Contrat introuvable.`}
      </Text>
    );

  const apres = () => {
    rafraichir();
    onModifie();
  };

  if (vue === 'vente') return <FormVente situation={s} onEnregistre={apres} onTerminer={() => setVue('detail')} />;
  if (vue === 'releve')
    return (
      <FormReleve
        situation={s}
        onEnregistre={() => {
          apres();
          setVue('avis');
        }}
      />
    );
  if (vue === 'avis') return <FormAvis situation={s} onTerminer={() => setVue('detail')} />;

  const client = s.type_contrat === 'electricite';
  const arreter = async () => {
    const ok = await confirmer(
      tr`Arrêter le suivi de ce client ?`,
      tr`Son compteur sera archivé et son historique conservé. L’électricité consommée sans crédit est retenue sur sa caution, le reste lui est rendu.`,
      tr`Arrêter le suivi`,
      true
    );
    if (!ok) return;
    try {
      const r = await arreterClientElectricite(await getDatabase(), s.contrat_id, aujourdhui());
      informer(
        tr`Suivi arrêté`,
        [
          r.retenue ? tr`Retenu sur la caution : ${formatFCFA(r.retenue)}.` : '',
          r.rendue ? tr`À rendre au client : ${formatFCFA(r.rendue)}.` : '',
          r.resteDu ? tr`Le client doit encore ${formatFCFA(r.resteDu)}.` : '',
        ]
          .filter(Boolean)
          .join(' ') || tr`Le compteur est archivé.`
      );
      onArrete();
    } catch (error) {
      informer(tr`Impossible d’arrêter le suivi`, messageErreur(error));
    }
  };

  return (
    <>
      <View className="flex-row items-center justify-between">
        <View className="flex-1">
          <Text className="text-lg font-bold text-ink">{s.locataire_nom}</Text>
          <Text className="text-muted">
            {s.logement_reference} · {formatFCFA(s.prix_kwh)} / {d.unite}
          </Text>
          {client ? <Text className="text-xs text-muted">{tr`Client électricité (sans location)`}</Text> : null}
        </View>
        <Badge libelle={LIBELLES_STOCK[s.etat]} ton={tonStock(s.etat)} />
      </View>
      <BoutonsContact telephone={s.locataire_telephone} />

      <View className={`rounded-3xl p-5 ${s.etat === 'ok' ? 'bg-primary' : s.etat === 'bas' ? 'bg-accent' : 'bg-danger'}`}>
        <Text className={s.etat === 'bas' ? 'text-ink' : 'text-white/80'}>{s.stock < 0 ? tr`Déficit` : tr`Stock restant`}</Text>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} className={`text-4xl font-bold ${s.etat === 'bas' ? 'text-ink' : 'text-white'}`}>{formatKwh(Math.abs(s.stock))}</Text>
        <Text className={`mt-1 ${s.etat === 'bas' ? 'text-ink' : 'text-white/80'}`}>
          {tr`${formatKwh(s.achetes)} achetés · ${formatKwh(s.consommes)} consommés`}
        </Text>
      </View>

      <Carte>
        <View className="flex-row flex-wrap items-center justify-between gap-x-3 pb-2.5 border-b border-border">
          <View>
            <Text className="text-muted">{tr`Index de coupure`}</Text>
            <Text className="text-xs text-muted">{tr`Couper le compteur à cet index`}</Text>
          </View>
          <Text className="text-2xl font-bold text-danger">{indexTexte(s.index_coupure)}</Text>
        </View>
        <LigneInfo libelle={tr`Dernier index relevé`} valeur={indexTexte(s.dernier_index)} />
        <LigneInfo libelle={tr`Relevé le`} valeur={s.dernier_releve_le ? formatDate(s.dernier_releve_le) : tr`Index initial du contrat`} />
        <LigneInfo
          libelle={tr`Consommation moyenne`}
          valeur={s.kwh_par_jour !== null ? tr`${String(s.kwh_par_jour).replace('.', ',')} ${d.unite} / jour` : tr`Après un premier relevé`}
        />
        {s.epuisement_estime && s.stock > 0 ? (
          <LigneInfo libelle={tr`Épuisement estimé`} valeur={<Text className="font-bold text-ink">{formatDate(s.epuisement_estime)}</Text>} />
        ) : null}
        <Text className="text-muted text-xs pt-2">
          {tr`Un rappel vous est envoyé la veille et le jour de l’épuisement estimé pour aller vérifier le compteur.`}
        </Text>
      </Carte>

      <Cible id="compteur.vendre">
        <Bouton titre={tr`Vendre des ${d.unite}`} icone={<IconeCompteur compteur={compteur} color={colors.white} />} onPress={() => setVue('vente')} />
      </Cible>
      <Cible id="compteur.releve">
        <Bouton titre={tr`Saisir un relevé`} variante="secondaire" icone={<Gauge size={18} color={colors.primary} />} onPress={() => setVue('releve')} />
      </Cible>
      <Cible id="compteur.avertir">
        <Bouton
          titre={client ? tr`Avertir le client` : tr`Avertir le locataire`}
          variante="secondaire"
          icone={<BellRing size={18} color={colors.primary} />}
          onPress={() => setVue('avis')}
        />
      </Cible>

      {achats.length ? (
        <>
          <Text className="text-base font-bold text-ink tracking-[-0.2px] mt-2">{tr`Ventes`}</Text>
          {achats.map((a) => (
            <Carte key={a.id}>
              <View className="flex-row justify-between">
                <View className="flex-1">
                  <Text className={`font-semibold ${a.annule_le ? 'text-muted line-through' : 'text-ink'}`}>
                    {formatKwh(a.kwh)} · {formatFCFA(a.montant_facture)}
                  </Text>
                  <Text className="text-muted text-sm">
                    {formatDate(a.date_achat)} à {formatHeure(a.cree_le)} · {LIBELLES_MODE[a.mode]}
                    {a.facture_numero ? ` · ${a.facture_numero}` : ''}
                  </Text>
                  {a.index_achat !== null && a.index_coupure !== null ? (
                    <Text className="text-muted text-sm">
                      {tr`Index ${indexTexte(a.index_achat)} → coupure à ${indexTexte(a.index_coupure)}`}
                    </Text>
                  ) : null}
                  {a.annule_le ? <Text className="text-danger text-xs mt-1">{tr`Annulée : ${a.motif_annulation}`}</Text> : null}
                </View>
                {a.annule_le ? <Badge libelle={tr`Annulée`} ton="neutre" /> : null}
              </View>
              <Rangee className="gap-2 mt-3">
                <Bouton
                  titre={tr`Facture`}
                  variante="secondaire"
                  className="flex-1 py-2.5"
                  onPress={() => ouvrirApercu(() => preparerFactureElectricite(a.id))}
                />
                {!a.annule_le ? (
                  <Bouton
                    titre={tr`Annuler`}
                    variante="danger"
                    className="flex-1 py-2.5"
                    onPress={() => setAAnnuler(a.id)}
                  />
                ) : null}
              </Rangee>
            </Carte>
          ))}
        </>
      ) : null}

      <DemandeMotif
        ouverte={aAnnuler !== null}
        titre={tr`Annuler cette vente`}
        explication={tr`Les ${d.unite} seront retirés du stock, la facture marquée annulée et l’encaissement retiré de la trésorerie. La trace reste visible.`}
        libelleAction={tr`Annuler la vente`}
        onFermer={() => setAAnnuler(null)}
        onValider={async (motif) => {
          await annulerAchat(await getDatabase(), aAnnuler!, motif);
          setAAnnuler(null);
          apres();
        }}
      />

      {client && compteur === 'electricite' ? (
        <Bouton titre={tr`Arrêter le suivi de ce client`} variante="danger" icone={<Power size={18} color={colors.danger} />} onPress={arreter} />
      ) : null}

      {releves.length ? (
        <Carte>
          <Text className="text-base font-bold text-ink tracking-[-0.2px] mb-1">{tr`Relevés`}</Text>
          {releves.map((r) => (
            <View key={r.id}>
              <LigneInfo
                libelle={tr`${formatDate(r.date_releve)} · index ${String(r.nouvel_index).replace('.', ',')}`}
                valeur={
                  <View className="flex-row items-center">
                    {r.a_photo ? (
                      <Pressable
                        onPress={() => void voirPhoto(r.id)}
                        accessibilityRole="button"
                        accessibilityLabel={tr`Voir la photo du relevé du ${formatDate(r.date_releve)}`}
                        hitSlop={10}
                        className="mr-2"
                      >
                        <Camera size={16} color={colors.primary} />
                      </Pressable>
                    ) : null}
                    <Text className="text-ink font-medium">{r.motif_correction ? tr`Nouveau compteur` : `+${formatKwh(r.consommation)}`}</Text>
                  </View>
                }
              />
              {photo?.releveId === r.id ? (
                photo.image ? (
                  <Image
                    source={{ uri: photo.image }}
                    style={{ width: '100%', aspectRatio: 2.6, borderRadius: 8, marginVertical: 6 }}
                    resizeMode="contain"
                    accessibilityLabel={tr`Photo du compteur, index ${String(r.nouvel_index).replace('.', ',')}`}
                  />
                ) : (
                  <Chargement />
                )
              ) : null}
            </View>
          ))}
          {releves.some((r) => r.a_photo) ? <Text className="text-muted text-xs pt-2">{tr`Touchez l’appareil photo pour revoir la photo du compteur.`}</Text> : null}
        </Carte>
      ) : null}
    </>
  );
}

const indexTexte = (n: number) => String(n).replace('.', ',');

const MODES = (Object.keys(LIBELLES_MODE) as ModePaiement[]).map((m) => ({ valeur: m, libelle: LIBELLES_MODE[m] }));

function FormVente({ situation, onEnregistre, onTerminer }: { situation: SituationElectricite; onEnregistre: () => void; onTerminer: () => void }) {
  const [montant, setMontant] = useState('');
  const [indexActuel, setIndexActuel] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [coupureFinale, setCoupureFinale] = useState<number | null>(null);
  const compteur = situation.compteur;
  const d = COMPTEURS[compteur];
  const formatKwh = (n: number) => formatQuantite(n, compteur);
  const [mode, setMode] = useState<ModePaiement>('especes');
  const [date, setDate] = useState(aujourdhui());
  const [erreur, setErreur] = useState('');
  const [enCours, setEnCours] = useState(false);
  const [resultat, setResultat] = useState<ResultatAchat | null>(null);
  const ouvrirApercu = useApercu();

  const m = lireMontant(montant);
  const apercu = m ? calculerAchat(m, situation.prix_kwh) : null;
  const index = indexActuel.trim() === '' ? null : Number(indexActuel.replace(',', '.'));
  const indexValide = index !== null && Number.isFinite(index) && index >= situation.dernier_index;
  // Le crédit restant s'ajoute au compteur tel qu'il est lu aujourd'hui.
  const stockApres = index !== null && indexValide ? situation.stock - (index - situation.dernier_index) : situation.stock;
  const coupureApres = apercu ? Math.round(((indexValide ? index! : situation.dernier_index) + stockApres + apercu.kwh) * 10) / 10 : null;

  const enregistrer = async () => {
    if (!m) return setErreur(tr`Indiquez le montant reçu en FCFA.`);
    if (index !== null && !indexValide)
      return setErreur(tr`L’index lu doit être au moins ${indexTexte(situation.dernier_index)}. Nouveau compteur : utilisez « Saisir un relevé ».`);
    setEnCours(true);
    setErreur('');
    try {
      if (index !== null && index > situation.dernier_index) {
        await enregistrerReleve(await getDatabase(), { contratId: situation.contrat_id, nouvelIndex: index, date, compteur, photo });
      }
      setCoupureFinale(coupureApres);
      setResultat(await acheterElectricite(await getDatabase(), { contratId: situation.contrat_id, montantRecu: m, mode, date, compteur }));
      onEnregistre();
    } catch (error) {
      setErreur(messageErreur(error, tr`Enregistrement impossible.`));
    } finally {
      setEnCours(false);
    }
  };

  if (resultat) {
    return (
      <>
        <View className="items-center py-2">
          <IconeCompteur compteur={compteur} size={48} color={compteur === 'eau' ? colors.primary : colors.accent} />
          <Text className="text-xl font-bold text-ink mt-2">{tr`${formatKwh(resultat.kwh)} ajoutés`}</Text>
          <Text className="text-muted">{tr`Facture ${resultat.factureNumero}`}</Text>
        </View>
        <Carte>
          <LigneInfo libelle={tr`Montant facturé`} valeur={formatFCFA(resultat.montantFacture)} />
          {resultat.ecart > 0 ? <LigneInfo libelle={tr`À rendre au locataire`} valeur={formatFCFA(resultat.ecart)} /> : null}
          {coupureFinale !== null ? (
            <LigneInfo libelle={tr`Nouvel index de coupure`} valeur={<Text className="font-bold text-danger">{indexTexte(coupureFinale)}</Text>} />
          ) : null}
        </Carte>
        <Bouton
          titre={tr`Voir et partager la facture`}
          variante="action"
          icone={<Share2 size={18} color={colors.ink} />}
          onPress={() => ouvrirApercu(() => preparerFactureElectricite(resultat.achatId))}
        />
        <Bouton titre={tr`Terminer`} variante="secondaire" onPress={onTerminer} />
      </>
    );
  }

  return (
    <>
      <Text className="text-muted">
        {tr`Prix du contrat : ${formatFCFA(situation.prix_kwh)} / ${d.unite}. La quantité est arrondie à 0,1 ${d.unite} inférieur ; la différence est à rendre.`}
      </Text>
      <Champ libelle={tr`Montant reçu (FCFA)`} obligatoire value={montant} onChangeText={setMontant} keyboardType="number-pad" placeholder="2000" />
      <ChampIndex
        libelle={tr`Index lu sur le compteur maintenant`}
        valeur={indexActuel}
        onChange={setIndexActuel}
        compteur={compteur}
        indexPrecedent={situation.dernier_index}
        onPhoto={setPhoto}
        placeholder={tr`Dernier : ${indexTexte(situation.dernier_index)}`}
        aide={tr`Facultatif, mais conseillé : photographiez ou saisissez l’index ; il enregistre un relevé et rend le calcul de coupure exact.`}
      />
      {apercu ? (
        <Carte>
          <LigneInfo libelle={d.unite} valeur={formatKwh(apercu.kwh)} />
          {coupureApres !== null ? (
            <LigneInfo libelle={tr`Couper à l’index`} valeur={<Text className="font-bold text-danger">{indexTexte(coupureApres)}</Text>} />
          ) : null}
          <LigneInfo libelle={tr`Montant facturé`} valeur={formatFCFA(apercu.montantFacture)} />
          {apercu.ecart > 0 ? <LigneInfo libelle={tr`À rendre`} valeur={formatFCFA(apercu.ecart)} /> : null}
        </Carte>
      ) : null}
      <Choix libelle={tr`Mode de paiement`} options={MODES} valeur={mode} onChange={setMode} />
      <ChampDate libelle={tr`Date`} valeur={date} onChange={setDate} />
      {erreur ? <Text className="text-danger text-center">{erreur}</Text> : null}
      <Bouton titre={tr`Enregistrer la vente`} onPress={enregistrer} chargement={enCours} />
    </>
  );
}

function FormReleve({ situation, onEnregistre }: { situation: SituationElectricite; onEnregistre: () => void }) {
  const [index, setIndex] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const compteur = situation.compteur;
  const formatKwh = (n: number) => formatQuantite(n, compteur);
  const [date, setDate] = useState(aujourdhui());
  const [nouveauCompteur, setNouveauCompteur] = useState(false);
  const [erreur, setErreur] = useState('');
  const [enCours, setEnCours] = useState(false);

  const valeur = Number(index.replace(',', '.'));
  const valide = index.trim() !== '' && Number.isFinite(valeur) && valeur >= 0;
  const consommation = valide && valeur >= situation.dernier_index ? Math.round((valeur - situation.dernier_index) * 10) / 10 : null;
  const recule = valide && valeur < situation.dernier_index;

  const enregistrer = async () => {
    if (!valide) return setErreur(tr`Indiquez l’index affiché sur le compteur, ou photographiez-le.`);
    setEnCours(true);
    setErreur('');
    try {
      await enregistrerReleve(await getDatabase(), {
        contratId: situation.contrat_id,
        nouvelIndex: valeur,
        date,
        motifCorrection: nouveauCompteur ? tr`Changement de compteur` : null,
        compteur,
        photo,
      });
      onEnregistre();
    } catch (error) {
      setErreur(messageErreur(error, tr`Enregistrement impossible.`));
      setEnCours(false);
    }
  };

  return (
    <>
      <Text className="text-muted">{tr`Index précédent : ${String(situation.dernier_index).replace('.', ',')}`}</Text>
      <ChampIndex
        libelle={tr`Nouvel index`}
        obligatoire
        valeur={index}
        onChange={setIndex}
        compteur={compteur}
        indexPrecedent={situation.dernier_index}
        onPhoto={setPhoto}
      />
      {consommation !== null ? (
        <Carte>
          <LigneInfo libelle={tr`Consommation`} valeur={formatKwh(consommation)} />
          <LigneInfo libelle={tr`Stock après relevé`} valeur={formatKwh(Math.round((situation.stock - consommation) * 10) / 10)} />
        </Carte>
      ) : null}
      {recule ? (
        <Carte>
          <Text className="text-ink">{tr`L’index est inférieur au précédent.`}</Text>
          <Text className="text-muted text-sm mt-1">
            {tr`S’il s’agit d’un nouveau compteur, cochez ci-dessous : la consommation sera comptée à partir de ce nouvel index.`}
          </Text>
          <Choix
            libelle=""
            options={[
              { valeur: 'non', libelle: tr`Erreur de saisie` },
              { valeur: 'oui', libelle: tr`Nouveau compteur` },
            ]}
            valeur={nouveauCompteur ? 'oui' : 'non'}
            onChange={(v) => setNouveauCompteur(v === 'oui')}
          />
        </Carte>
      ) : null}
      <ChampDate libelle={tr`Date du relevé`} valeur={date} onChange={setDate} />
      {erreur ? <Text className="text-danger text-center">{erreur}</Text> : null}
      <Bouton titre={tr`Enregistrer le relevé`} onPress={enregistrer} chargement={enCours} desactive={recule && !nouveauCompteur} />
    </>
  );
}

/**
 * Avis au locataire après un relevé : crédit restant et index de coupure, ou, s'il a dépassé,
 * la somme due et la date limite avant coupure. Fiche PDF (avec le dessin du compteur) et message WhatsApp.
 */
function FormAvis({ situation: s, onTerminer }: { situation: SituationElectricite; onTerminer: () => void }) {
  const formatKwh = (n: number) => formatQuantite(n, s.compteur);
  const [dateLimite, setDateLimite] = useState(ajouterJours(aujourdhui(), 3));
  const ouvrirApercu = useApercu();
  const depasse = s.stock < 0;
  const epuise = s.stock === 0;
  const montant = depasse ? Math.ceil(-s.stock * s.prix_kwh - 1e-9) : 0;
  return (
    <>
      <Text className="text-muted">
        {tr`Dernier relevé : index ${indexTexte(s.dernier_index)}${s.dernier_releve_le ? tr` le ${formatDate(s.dernier_releve_le)}` : tr` (index initial)`}.${s.dernier_releve_le === aujourdhui() ? '' : tr` Pour un avis exact, saisissez d’abord le relevé du jour.`}`}
      </Text>
      <Carte>
        <LigneInfo libelle={tr`Index actuel`} valeur={indexTexte(s.dernier_index)} />
        <LigneInfo libelle={tr`Index de coupure`} valeur={<Text className="font-bold text-danger">{indexTexte(s.index_coupure)}</Text>} />
        {depasse ? (
          <>
            <LigneInfo libelle={tr`Consommé sans crédit`} valeur={formatKwh(Math.abs(s.stock))} />
            <LigneInfo libelle={tr`Montant à régler`} valeur={<Text className="font-bold text-danger">{formatFCFA(montant)}</Text>} />
          </>
        ) : epuise ? (
          <LigneInfo libelle={tr`Crédit`} valeur={tr`Épuisé`} />
        ) : (
          <>
            <LigneInfo libelle={tr`Crédit restant`} valeur={formatKwh(s.stock)} />
            {s.epuisement_estime ? <LigneInfo libelle={tr`Fin estimée`} valeur={formatDate(s.epuisement_estime)} /> : null}
          </>
        )}
      </Carte>
      {depasse || epuise ? (
        <ChampDate
          libelle={depasse ? tr`À régler avant le` : tr`Recharger avant le`}
          valeur={dateLimite}
          onChange={setDateLimite}
          minimum={aujourdhui()}
        />
      ) : null}
      <Bouton
        titre={tr`Voir l’avis et l’envoyer`}
        icone={<Share2 size={18} color={colors.white} />}
        onPress={() => ouvrirApercu(() => preparerAvisElectricite(s.contrat_id, dateLimite, s.compteur))}
      />
      <Text className="text-muted text-xs text-center">
        {tr`L’avis contient un dessin du compteur. Vous pourrez l’envoyer sur WhatsApp avec un message déjà rédigé, ou le partager en PDF.`}
      </Text>
      <Bouton titre={tr`Terminer`} variante="secondaire" onPress={onTerminer} />
    </>
  );
}

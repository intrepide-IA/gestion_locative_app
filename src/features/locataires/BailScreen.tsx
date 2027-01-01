import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { AppState, Image, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Camera, CheckCircle2, ClipboardCheck, Download, FileSignature, ImageIcon, Link2, PenLine, Share2, Trash2 } from 'lucide-react-native';

import { Feuille } from '../../components/ui/Feuille';
import { confirmer, informer } from '../../components/ui/confirmer';
import { Badge, Bouton, BoutonRetour, Carte, Champ, Chargement, EnTete, EtatErreur, LigneInfo } from '../../components/ui/kit';
import { BlocSignature } from '../../components/ui/BlocSignature';
import { PadSignature } from '../../components/ui/PadSignature';
import { PrisePhoto } from '../../components/ui/PrisePhoto';
import { Text } from '../../components/ui/Text';
import { useDefilementVisite, useVisite } from '../../components/visite/Visite';
import { VISITES } from '../../components/visite/visites';
import { getDatabase } from '../../db/client';
import type { SqlDatabase } from '../../db/types';
import { preparerContrat, preparerEtatDesLieux } from '../../documents';
import { useApercu } from '../../components/documents/Apercu';
import { donneesContrat, listerModeles, type DonneesContrat } from '../../documents/contrat';
import { lireLiens, type LienSignature } from '../../documents/signatureDistance';
import { messageErreur } from '../../domain/erreurs';
import { nomModele, type ModeleContrat } from '../../domain/modeleContrat';
import { aujourdhui, formatDate, formatFCFA } from '../../domain/format';
import { useRessource } from '../../hooks/useRessource';
import { choisirModeleBail, definirPhotoPiece, enregistrerClauses, retirerSignature, signerBail, type Bail, type Signataire } from '../../repositories/bauxRepository';
import { getDocumentSigne, type DocumentSigne } from '../../repositories/documentsSignesRepository';
import { getEtatDesLieux } from '../../repositories/etatDesLieuxRepository';
import { definirSignature } from '../../repositories/proprietaireRepository';
import { importerImage, partagerImage } from '../../services/images';
import { creerLien, recevoirSignatures, recommencerSignature } from '../../services/signatureDistance';
import { colors } from '../../theme/colors';
import { SignatureDistance } from './SignatureDistance';
import { SignerPapier } from './SignerPapier';
import { tr } from '../../i18n';
import { Rangee } from '../../components/ui/Rangee';

const erreurTexte = (error: unknown) => messageErreur(error, error instanceof Error ? error.message : tr`Erreur inconnue.`);

interface Donnees {
  d: DonneesContrat;
  signatureEtat: string | null;
  modeles: ModeleContrat[];
  aEtatDesLieux: boolean;
  lien: LienSignature | null;
  lienExpire: boolean;
  papier: DocumentSigne | null;
}

/**
 * Contrat de bail numérique : clauses du modèle, photo de la pièce d'identité, signatures au doigt
 * (ou signature enregistrée du bailleur), puis PDF partagé au locataire.
 */
export function BailScreen({
  contratId,
  onRetour,
  onEtatDesLieux,
}: {
  contratId: number;
  onRetour: () => void;
  onEtatDesLieux: (type: 'entree' | 'sortie') => void;
}) {
  const lire = useCallback(
    async (db: SqlDatabase) => {
      const lien = (await lireLiens(db)).find((l) => l.contratId === contratId)?.lien ?? null;
      const entree = await getEtatDesLieux(db, contratId, 'entree', aujourdhui());
      return {
        d: await donneesContrat(db, contratId),
        signatureEtat: entree.signature_locataire,
        modeles: (await listerModeles(db)).modeles,
        aEtatDesLieux: entree.enregistre || (await getEtatDesLieux(db, contratId, 'sortie', aujourdhui())).enregistre,
        lien,
        lienExpire: lien !== null && Date.parse(lien.expire_le) < Date.now(),
        papier: await getDocumentSigne(db, contratId, 'contrat'),
      };
    },
    [contratId]
  );
  const { donnees, chargement, erreur, rafraichir } = useRessource<Donnees | null>(lire, null);
  const d = donnees?.d ?? null;
  const modeles = donnees?.modeles ?? [];

  // Le locataire a peut-être signé à distance entre-temps.
  useEffect(() => {
    const verifier = () => void recevoirSignatures().then((n) => n && rafraichir(), () => undefined);
    verifier();
    const abonnement = AppState.addEventListener('change', (etat) => etat === 'active' && verifier());
    return () => abonnement.remove();
  }, [rafraichir]);

  const [clauses, setClauses] = useState(false);
  const [choixModele, setChoixModele] = useState(false);
  const [signataire, setSignataire] = useState<Signataire | null>(null);
  const [enCours, setEnCours] = useState<string | null>(null);

  const action = async (cle: string, f: () => Promise<void>, titreErreur: string) => {
    setEnCours(cle);
    try {
      await f();
      rafraichir();
    } catch (error) {
      informer(titreErreur, erreurTexte(error));
    } finally {
      setEnCours(null);
    }
  };

  const [camera, setCamera] = useState(false);
  const ouvrirApercu = useApercu();

  /** Les clauses proposées par défaut sont enregistrées si besoin : la photo et les signatures s'y rattachent. */
  const assurerClauses = async () => {
    if (d && !d.bail.enregistre) await enregistrerClauses(await getDatabase(), contratId, d.bail);
  };

  const enregistrerPhoto = (image: string | null) =>
    action(
      'photo',
      async () => {
        if (!image) return;
        await assurerClauses();
        await definirPhotoPiece(await getDatabase(), contratId, image);
        setCamera(false);
      },
      tr`Photo impossible`
    );

  const importerPhoto = async () => {
    try {
      await enregistrerPhoto(await importerImage({ largeur: 1200, format: 'jpeg' }));
    } catch (error) {
      informer(tr`Import impossible`, erreurTexte(error));
    }
  };

  const signer = (qui: Signataire, image: string) =>
    action(
      `signer-${qui}`,
      async () => {
        await assurerClauses();
        const db = await getDatabase();
        await signerBail(db, contratId, qui, image, aujourdhui());
        // Première signature du bailleur : elle devient sa signature pour les reçus et factures.
        if (qui === 'bailleur' && !d?.bailleur.signatureProfil) await definirSignature(db, image);
        setSignataire(null);
      },
      tr`Signature impossible`
    );

  const supprimerSignature = (qui: Signataire) =>
    void action(`supprimer-${qui}`, async () => retirerSignature(await getDatabase(), contratId, qui), tr`Suppression impossible`);

  const supprimerPhoto = async () => {
    if (await confirmer(tr`Supprimer cette photo ?`, tr`La pièce d’identité ne sera plus jointe au contrat.`, tr`Supprimer`, true))
      await action('supprimer-photo', async () => definirPhotoPiece(await getDatabase(), contratId, null), tr`Suppression impossible`);
  };

  const changerModele = async (m: ModeleContrat) => {
    if (d?.bail.signature_bailleur || d?.bail.signature_locataire) {
      const accord = await confirmer(
        tr`Changer le modèle d’un contrat signé ?`,
        tr`Les signatures portaient sur l’ancien texte : elles seront effacées et il faudra signer à nouveau.`,
        tr`Changer`,
        true
      );
      if (!accord) return;
    }
    await action(
      `modele-${m.nom}`,
      async () => {
        await choisirModeleBail(await getDatabase(), contratId, m.texte);
        setChoixModele(false);
      },
      tr`Changement impossible`
    );
  };

  const envoyerNouveauLien = async () => {
    await assurerClauses();
    await creerLien(contratId);
  };

  const recommencer = async () => {
    const accord = await confirmer(
      tr`Refaire signer à distance ?`,
      tr`La signature de ${d?.locataire.nom} (contrat et état des lieux d’entrée) et la photo de sa pièce seront effacées, l’ancien lien aussi. Un nouveau lien sera prêt à envoyer.`,
      tr`Effacer et créer le lien`,
      true
    );
    if (!accord) return;
    await action(
      'recommencer',
      async () => {
        await recommencerSignature(contratId, donnees?.lien ?? null);
        rafraichir();
        await envoyerNouveauLien();
      },
      tr`Nouveau lien impossible`
    );
  };

  const { attacher, defiler, onScroll } = useDefilementVisite();
  useVisite('bail', VISITES.bail, { pret: Boolean(d), defiler });

  if (erreur) {
    return (
      <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
        <BoutonRetour onPress={onRetour} />
        <EtatErreur message={erreurTexte(erreur)} onReessayer={rafraichir} />
      </SafeAreaView>
    );
  }
  if (!d) {
    return (
      <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
        <BoutonRetour onPress={onRetour} />
        {chargement ? <Chargement /> : null}
      </SafeAreaView>
    );
  }

  const b = d.bail;
  const papier = donnees?.papier ?? null;
  const signeLe = papier?.signe_le ?? b.signe_le;
  const signe = signeLe !== null;
  // Le lien fait signer le contrat et l'état des lieux ensemble : dès que l'un est signé, il faut repartir de zéro.
  const aRefaire = !papier && Boolean(b.signature_locataire || (donnees?.signatureEtat && !donnees.lien));

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      <BoutonRetour onPress={onRetour} />
      <EnTete titre={tr`Contrat de bail`} sousTitre={`${d.locataire.nom} · ${d.logement}`} />
      <ScrollView
        ref={attacher}
        onScroll={onScroll}
        scrollEventThrottle={32}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40, gap: 14 }}
      >
        <View className={`rounded-2xl p-4 flex-row items-center ${signe ? 'bg-primary' : 'bg-accent/25'}`}>
          {signe ? <CheckCircle2 size={22} color={colors.white} /> : <FileSignature size={22} color={colors.attention} />}
          <View className="flex-1 ml-3">
            <Text className={`font-bold ${signe ? 'text-white' : 'text-ink'}`}>
              {signe ? tr`Signé${papier ? tr` sur papier` : ''} le ${formatDate(signeLe)}` : b.enregistre ? tr`En attente des signatures` : tr`À préparer`}
            </Text>
            <Text className={`text-sm ${signe ? 'text-white/80' : 'text-muted'}`}>
              {papier ? tr`Le papier signé est gardé ici. C’est lui qui fait foi.` : signe ? tr`Partagez le PDF au locataire : chacun garde son exemplaire.` : tr`Vérifiez les clauses, photographiez la pièce, puis signez.`}
            </Text>
          </View>
        </View>

        <Etape numero={1} titre={tr`Clauses du contrat`} fait={b.enregistre}>
          <LigneInfo libelle={tr`Loyer · jour de paiement`} valeur={tr`${formatFCFA(d.loyer)} · le ${d.jourEcheance}`} />
          <LigneInfo libelle={tr`Caution`} valeur={formatFCFA(d.caution)} />
          <LigneInfo libelle={tr`Prise d’effet`} valeur={formatDate(d.dateDebut)} />
          <LigneInfo libelle={tr`Durée · préavis`} valeur={tr`${b.duree_annees} an(s) · ${b.preavis_mois} mois`} />
          <LigneInfo libelle={tr`Résiliation après`} valeur={tr`${b.mois_impayes} mois d’impayés`} />
          <LigneInfo libelle={tr`Adresse du logement`} valeur={b.adresse_logement ?? tr`À compléter`} />
          <LigneInfo libelle={tr`Modèle de contrat`} valeur={nomModele(modeles, d.modele)} />
          {d.langue2 ? (
            <Text className="text-xs text-muted">{tr`Contrat en deux langues : chaque ligne en français est suivie de la même ligne en anglais.`}</Text>
          ) : d.locataire.langue !== d.langue ? (
            <Text className="text-xs text-muted">
              {b.signature_bailleur || b.signature_locataire
                ? tr`Ce contrat a été signé dans une seule langue : il reste ainsi.`
                : tr`Votre modèle personnel n’a pas de traduction. Pour un contrat en deux langues, choisissez un des trois modèles fournis.`}
            </Text>
          ) : null}
          <View className="mt-3 gap-3">
            <Bouton titre={b.enregistre ? tr`Modifier les clauses` : tr`Vérifier et enregistrer`} variante={b.enregistre ? 'secondaire' : 'principal'} onPress={() => setClauses(true)} />
            {b.enregistre ? <Bouton titre={tr`Changer de modèle`} variante="secondaire" onPress={() => setChoixModele(true)} /> : null}
          </View>
          {b.enregistre && (b.signature_bailleur || b.signature_locataire) ? (
            <Text className="text-xs text-muted mt-2">{tr`Les signatures restent enregistrées. Seul un changement réel des clauses les efface.`}</Text>
          ) : null}
        </Etape>

        <Etape numero={2} titre={tr`Pièce d’identité du locataire`} fait={Boolean(b.photo_piece)} facultatif>
          {b.photo_piece ? (
            <>
              <Image
                source={{ uri: b.photo_piece }}
                style={{ width: '100%', aspectRatio: 1.586, borderRadius: 12, backgroundColor: colors.background }}
                resizeMode="contain"
                accessibilityLabel={tr`Pièce d’identité`}
              />
              <Bouton
                titre={tr`Enregistrer / partager la photo`}
                variante="discret"
                icone={<Download size={18} color={colors.primary} />}
                onPress={() =>
                  partagerImage(b.photo_piece!, `Piece-identite-${d.locataire.nom}`).catch((error: unknown) => informer(tr`Partage impossible`, erreurTexte(error)))
                }
              />
              <Bouton
                titre={tr`Supprimer la photo`}
                variante="discret"
                icone={<Trash2 size={18} color={colors.danger} />}
                onPress={() => void supprimerPhoto()}
                chargement={enCours === 'supprimer-photo'}
              />
            </>
          ) : (
            <Text className="text-muted text-sm">{tr`Photographiez la carte d’identité (ou le passeport) : elle est jointe au contrat en annexe.`}</Text>
          )}
          <Rangee className="gap-3 mt-3">
            <Bouton
              titre={tr`Photographier`}
              className="flex-1"
              variante="secondaire"
              icone={<Camera size={18} color={colors.primary} />}
              onPress={() => setCamera(true)}
              chargement={enCours === 'photo'}
            />
            <Bouton
              titre={tr`Galerie`}
              className="flex-1"
              variante="secondaire"
              icone={<ImageIcon size={18} color={colors.primary} />}
              onPress={importerPhoto}
            />
          </Rangee>
        </Etape>

        <Etape numero={3} titre={tr`Signatures`} fait={signe}>
          <BlocSignature
            titre={tr`Le locataire`}
            nom={d.locataire.nom}
            image={b.signature_locataire}
            onSupprimer={() => supprimerSignature('locataire')}
            // Le locataire lit d'abord le contrat complet, puis signe depuis l'aperçu.
            onSigner={() =>
              ouvrirApercu(() => preparerContrat(contratId), { titre: tr`Lu et approuvé : signer`, onPress: () => setSignataire('locataire') })
            }
            supplement={
              <>
                {donnees?.signatureEtat ? (
                  <Bouton
                    titre={tr`Utiliser la signature de l’état des lieux`}
                    icone={<PenLine size={18} color={colors.white} />}
                    onPress={() => signer('locataire', donnees.signatureEtat!)}
                    chargement={enCours === 'signer-locataire'}
                  />
                ) : null}
                {aRefaire || papier ? null : (
                  <SignatureDistance
                    contratId={contratId}
                    lien={donnees?.lien ?? null}
                    expire={donnees?.lienExpire ?? false}
                    photoPresente={b.photo_piece !== null}
                    locataire={d.locataire}
                    logement={d.logement}
                    proprietaire={d.bailleur.nom}
                    onCreer={envoyerNouveauLien}
                    onChange={rafraichir}
                  />
                )}
              </>
            }
          />
          {aRefaire ? (
            <View className="mb-3 gap-2">
              <Bouton
                titre={tr`Refaire signer par lien`}
                variante="secondaire"
                icone={<Link2 size={18} color={colors.primary} />}
                onPress={() => void recommencer()}
                chargement={enCours === 'recommencer'}
              />
              <Text className="text-xs text-muted">
                {enCours === 'recommencer'
                  ? tr`Préparation du lien. Cela peut prendre une minute.`
                  : tr`Efface la signature et la photo du locataire, puis prépare un nouveau lien. Votre signature reste.`}
              </Text>
            </View>
          ) : null}
          <BlocSignature
            titre={tr`Le bailleur`}
            nom={d.bailleur.nom}
            image={b.signature_bailleur}
            onSupprimer={() => supprimerSignature('bailleur')}
            onSigner={() => setSignataire('bailleur')}
            supplement={
              d.bailleur.signatureProfil && !b.signature_bailleur ? (
                <Bouton
                  titre={tr`Apposer ma signature enregistrée`}
                  icone={<PenLine size={18} color={colors.white} />}
                  onPress={() => signer('bailleur', d.bailleur.signatureProfil!)}
                  chargement={enCours === 'signer-bailleur'}
                />
              ) : null
            }
          />
        </Etape>

        <Etape numero={4} titre={tr`État des lieux`} fait={false} facultatif>
          <Text className="text-muted text-sm">{tr`Faites le tour du logement avec le locataire : chaque élément est noté bon, moyen ou mauvais, puis signé.`}</Text>
          <Rangee className="gap-3 mt-3">
            <Bouton titre={tr`Entrée`} className="flex-1" variante="secondaire" icone={<ClipboardCheck size={18} color={colors.primary} />} onPress={() => onEtatDesLieux('entree')} />
            <Bouton titre={tr`Sortie`} className="flex-1" variante="secondaire" icone={<ClipboardCheck size={18} color={colors.primary} />} onPress={() => onEtatDesLieux('sortie')} />
          </Rangee>
        </Etape>

        <SignerPapier contratId={contratId} type="contrat" papier={papier} preparer={assurerClauses} onChange={rafraichir} />

        <Bouton
          titre={signe && !papier ? tr`Voir et partager le contrat signé` : tr`Lire le contrat`}
          variante={signe && !papier ? 'action' : 'secondaire'}
          icone={<Share2 size={18} color={signe && !papier ? colors.ink : colors.primary} />}
          onPress={() => ouvrirApercu(() => preparerContrat(contratId))}
        />
        {donnees?.aEtatDesLieux ? (
          <View>
            <Text className="text-muted text-sm mb-2">{tr`L’état des lieux est joint au contrat. Pour les imprimer ou les envoyer à part :`}</Text>
            <Rangee>
              <Bouton titre={tr`Contrat seul`} className="flex-1" variante="secondaire" onPress={() => ouvrirApercu(() => preparerContrat(contratId, false))} />
              <Bouton titre={tr`État des lieux`} className="flex-1" variante="secondaire" onPress={() => ouvrirApercu(() => preparerEtatDesLieux(contratId))} />
            </Rangee>
          </View>
        ) : null}
      </ScrollView>

      <PrisePhoto
        ouverte={camera}
        onFermer={() => setCamera(false)}
        onPhoto={(image) => void enregistrerPhoto(image)}
        consigne={tr`Placez la carte d’identité dans le cadre, bien éclairée, puis appuyez sur le bouton.`}
      />
      <Feuille ouverte={choixModele} onFermer={() => setChoixModele(false)} titre={tr`Modèle de ce contrat`}>
        <Text className="text-muted">{tr`Pour lire ou modifier un modèle : Plus, puis Modèles de contrat.`}</Text>
        {modeles.map((m) => {
          const actuel = nomModele(modeles, d.modele) === m.nom;
          return (
            <Bouton
              key={m.nom}
              titre={actuel ? tr`${m.nom} (actuel)` : m.nom}
              variante="secondaire"
              onPress={() => changerModele(m)}
              desactive={actuel}
              chargement={enCours === `modele-${m.nom}`}
            />
          );
        })}
      </Feuille>
      <Feuille ouverte={clauses} onFermer={() => setClauses(false)} titre={tr`Clauses du contrat`}>
        <FormClauses
          contratId={contratId}
          initial={b}
          onEnregistre={() => {
            setClauses(false);
            rafraichir();
          }}
        />
      </Feuille>
      <Feuille
        ouverte={signataire !== null}
        onFermer={() => setSignataire(null)}
        titre={signataire === 'bailleur' ? tr`Signature du bailleur` : tr`Signature du locataire`}
      >
        {signataire ? (
          <>
            <Text className="text-muted">
              {signataire === 'locataire'
                ? tr`${d.locataire.nom} a lu le contrat : il signe ci-dessous, au doigt.`
                : tr`Signez sur place, au doigt.`}
            </Text>
            <PadSignature
              nom={signataire === 'bailleur' ? d.bailleur.nom : d.locataire.nom}
              onValider={(image) => signer(signataire, image)}
              chargement={enCours === `signer-${signataire}`}
            />
          </>
        ) : null}
      </Feuille>
    </SafeAreaView>
  );
}

function Etape({ numero, titre, fait, facultatif, children }: { numero: number; titre: string; fait: boolean; facultatif?: boolean; children: ReactNode }) {
  return (
    <Carte>
      <View className="flex-row items-center mb-2">
        <View className={`w-7 h-7 rounded-full items-center justify-center ${fait ? 'bg-primary' : 'bg-primary/10'}`}>
          {fait ? <CheckCircle2 size={16} color={colors.white} /> : <Text className="text-primary font-bold text-sm">{numero}</Text>}
        </View>
        <Text className="font-bold text-ink ml-2 flex-1">{titre}</Text>
        {facultatif ? <Badge libelle={tr`Conseillé`} ton="neutre" /> : null}
      </View>
      {children}
    </Carte>
  );
}

function FormClauses({ contratId, initial, onEnregistre }: { contratId: number; initial: Bail; onEnregistre: () => void }) {
  const texte = (n: number | null) => (n === null ? '' : String(n));
  const depart = {
    adresse_logement: initial.adresse_logement ?? '',
    chambres: texte(initial.chambres),
    salon: texte(initial.salon),
    cuisine: texte(initial.cuisine),
    salle_de_bain: texte(initial.salle_de_bain),
    autres: initial.autres ?? '',
    locataire_adresse: initial.locataire_adresse ?? '',
    duree_annees: String(initial.duree_annees),
    preavis_mois: String(initial.preavis_mois),
    mois_impayes: String(initial.mois_impayes),
    fait_a: initial.fait_a ?? '',
  };
  const [v, setV] = useState(depart);
  const [erreur, setErreur] = useState('');
  const [enCours, setEnCours] = useState(false);
  const champ = (cle: keyof typeof v) => ({ value: v[cle], onChangeText: (t: string) => setV((x) => ({ ...x, [cle]: t })) });
  const nombre = (t: string) => (t.trim() === '' ? null : Number(t.trim()));

  const enregistrer = async () => {
    if (
      (initial.signature_bailleur || initial.signature_locataire) &&
      JSON.stringify(v) !== JSON.stringify(depart) &&
      !(await confirmer(tr`Modifier un contrat signé ?`, tr`Les signatures portaient sur l’ancien texte : elles seront effacées et il faudra signer à nouveau.`, tr`Modifier`, true))
    )
      return;
    setEnCours(true);
    setErreur('');
    try {
      await enregistrerClauses(await getDatabase(), contratId, {
        adresse_logement: v.adresse_logement,
        chambres: nombre(v.chambres),
        salon: nombre(v.salon),
        cuisine: nombre(v.cuisine),
        salle_de_bain: nombre(v.salle_de_bain),
        autres: v.autres,
        locataire_adresse: v.locataire_adresse,
        duree_annees: Number(v.duree_annees),
        preavis_mois: Number(v.preavis_mois),
        mois_impayes: Number(v.mois_impayes),
        fait_a: v.fait_a,
      });
      onEnregistre();
    } catch (error) {
      setErreur(erreurTexte(error));
      setEnCours(false);
    }
  };

  const petit = (libelle: string, cle: keyof typeof v) => (
    <View className="flex-1">
      <Champ libelle={libelle} keyboardType="number-pad" {...champ(cle)} />
    </View>
  );

  return (
    <>
      <Text className="text-muted">{tr`Loyer, caution, jour de paiement et date d’entrée viennent du contrat de location (fiche locataire).`}</Text>
      <Champ libelle={tr`Adresse du logement`} placeholder={tr`Quartier, ville`} {...champ('adresse_logement')} />
      <Rangee>
        {petit(tr`Chambres`, 'chambres')}
        {petit(tr`Salon`, 'salon')}
      </Rangee>
      <Rangee>
        {petit(tr`Cuisine`, 'cuisine')}
        {petit(tr`Salle de bain`, 'salle_de_bain')}
      </Rangee>
      <Champ libelle={tr`Autres (facultatif)`} placeholder={tr`Ex. douche interne, compteur`} {...champ('autres')} />
      <Champ libelle={tr`Adresse du locataire`} placeholder={tr`Adresse actuelle (facultatif)`} {...champ('locataire_adresse')} />
      <Rangee>
        {petit(tr`Durée (années)`, 'duree_annees')}
        {petit(tr`Préavis (mois)`, 'preavis_mois')}
      </Rangee>
      <Champ libelle={tr`Mois d’impayés avant résiliation`} keyboardType="number-pad" {...champ('mois_impayes')} />
      <Champ libelle={tr`Fait à`} placeholder={tr`Ville`} {...champ('fait_a')} />
      {erreur ? <Text className="text-danger text-center">{erreur}</Text> : null}
      <Bouton titre={tr`Enregistrer les clauses`} onPress={enregistrer} chargement={enCours} />
    </>
  );
}

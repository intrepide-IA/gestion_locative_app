import { useCallback, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Camera, ChevronRight, Check, Eye, FileText, FileUp, Images, Save, ScanText, Trash2 } from 'lucide-react-native';

import { useApercu } from '../../components/documents/Apercu';
import { confirmer, informer } from '../../components/ui/confirmer';
import { Feuille } from '../../components/ui/Feuille';
import { PhotosDocument } from '../../components/ui/PhotosDocument';
import { Bouton, BoutonRetour, Carte, Champ, Chargement, Choix, EnTete } from '../../components/ui/kit';
import { Text } from '../../components/ui/Text';
import { reglerPartout } from './reglerProfil';
import { getDatabase } from '../../db/client';
import type { SqlDatabase } from '../../db/types';
import { enregistrerModele, enregistrerModeleAilleurs, enregistrerModeleContrat, htmlApercuModele, listerModeles, supprimerModele } from '../../documents/contrat';
import { messageErreur } from '../../domain/erreurs';
import { VARIABLES_MODELE, variablesInconnues, type ModeleContrat } from '../../domain/modeleContrat';
import { useRessource } from '../../hooks/useRessource';
import { choisirFichierTexte } from '../../services/fichiers';
import { choisirPdf, choisirPhotos, lirePdf, lirePhotos, PAGES_MAX } from '../../services/lectureContrat';
import type { ContratReconnu } from '../../domain/miseEnFormeContrat';
import { colors } from '../../theme/colors';
import { tr } from '../../i18n';
import { Rangee } from '../../components/ui/Rangee';

const erreurTexte = (error: unknown) => messageErreur(error, error instanceof Error ? error.message : tr`Erreur inconnue.`);

type Modeles = Awaited<ReturnType<typeof listerModeles>>;

/** Valeur du sélecteur pour un modèle importé, pas encore enregistré. */
const NOUVEAU = '';

/**
 * Modèles de contrat : ceux fournis par Onílé, et ceux que le propriétaire écrit, colle ou importe.
 * Les informations du contrat (noms, loyer, caution…) s'insèrent entre doubles accolades.
 */
export function ModeleContratScreen({ onRetour }: { onRetour: () => void }) {
  const lire = useCallback((db: SqlDatabase) => listerModeles(db), []);
  const { donnees } = useRessource<Modeles | null>(lire, null);
  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      <BoutonRetour onPress={onRetour} />
      <EnTete titre={tr`Modèles de contrat`} sousTitre={tr`Choisissez, modifiez ou importez`} />
      {donnees ? <Editeur initial={donnees} /> : <Chargement />}
    </SafeAreaView>
  );
}

const nomPropose = (m: ModeleContrat) => (m.integre ? tr`${m.nom}, ma version` : m.nom);

function Editeur({ initial }: { initial: Modeles }) {
  const [{ modeles, parDefaut }, setListe] = useState(initial);
  const depart = modeles.find((m) => m.nom === parDefaut)!;
  /** Nom du modèle ouvert ; NOUVEAU pour un import pas encore enregistré. */
  const [choisi, setChoisi] = useState(depart.nom);
  const [nom, setNom] = useState(nomPropose(depart));
  const [texte, setTexte] = useState(depart.texte);
  const courant = modeles.find((m) => m.nom === choisi);
  const modifie = texte !== (courant?.texte ?? '');
  // Position du curseur (suivie) ; « forcee » ne sert qu'à replacer le curseur juste après une insertion.
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const [forcee, setForcee] = useState<{ start: number; end: number } | undefined>(undefined);
  const [enCours, setEnCours] = useState(false);
  const [choixImport, setChoixImport] = useState(false);
  const [camera, setCamera] = useState(false);
  const [lecture, setLecture] = useState<string | null>(null);
  const [reconnu, setReconnu] = useState<ContratReconnu | null>(null);
  const ouvrirApercu = useApercu();
  const inconnues = variablesInconnues(texte);

  const inserer = (cle: string) => {
    const balise = `{{${cle}}}`;
    setTexte((t) => t.slice(0, selection.start) + balise + t.slice(selection.end));
    const fin = selection.start + balise.length;
    setSelection({ start: fin, end: fin });
    setForcee({ start: fin, end: fin });
  };

  const ouvrir = (m: ModeleContrat) => {
    setChoisi(m.nom);
    setNom(nomPropose(m));
    setTexte(m.texte);
    setReconnu(null);
    setSelection({ start: 0, end: 0 });
  };

  const choisir = async (valeur: string) => {
    const m = modeles.find((x) => x.nom === valeur);
    if (!m || valeur === choisi) return;
    if (modifie && !(await confirmer(tr`Abandonner vos modifications ?`, tr`Le texte en cours n’est pas enregistré.`, tr`Abandonner`, true))) return;
    ouvrir(m);
  };

  /** Un import devient un nouveau modèle : il ne remplace jamais celui qui était ouvert. */
  const ouvrirImport = (contenu: string) => {
    setChoisi(NOUVEAU);
    setNom('');
    setTexte(contenu);
  };

  /** Lit les photos ou le PDF, puis met le contrat reconnu dans l'éditeur (pas encore enregistré). */
  const lire = async (travail: () => Promise<ContratReconnu>) => {
    setChoixImport(false);
    setLecture(tr`Lecture du contrat…`);
    try {
      const r = await travail();
      ouvrirImport(r.texte);
      setReconnu(r);
    } catch (error) {
      informer(tr`Lecture impossible`, erreurTexte(error));
    } finally {
      setLecture(null);
    }
  };

  const suivrePages = (rang: number, total: number) => setLecture(tr`Lecture de la page ${rang} sur ${total}…`);

  const depuisPhotos = async () => {
    try {
      const uris = await choisirPhotos();
      if (uris) await lire(() => lirePhotos(uris, suivrePages));
    } catch (error) {
      informer(tr`Import impossible`, erreurTexte(error));
    }
  };

  const depuisPdf = async () => {
    try {
      const uri = await choisirPdf();
      if (uri) await lire(() => lirePdf(uri));
    } catch (error) {
      informer(tr`Import impossible`, erreurTexte(error));
    }
  };

  const importer = async () => {
    setChoixImport(false);
    try {
      const f = await choisirFichierTexte();
      if (!f) return;
      if (!f.contenu.trim()) return informer(tr`Fichier vide`, tr`Ce fichier ne contient pas de texte.`);
      if (/^\s*[{[<]|%PDF|PK\u0003\u0004/.test(f.contenu.slice(0, 10))) {
        return informer(
          tr`Format non pris en charge`,
          tr`Choisissez un fichier texte (.txt). Depuis Word : Fichier → Enregistrer sous → Texte brut (.txt), ou copiez le texte et collez-le ici.`
        );
      }
      ouvrirImport(f.contenu.replace(/\r\n?/g, '\n'));
      setReconnu(null);
      informer(tr`Modèle importé`, tr`« ${f.nom} » est chargé. Ajoutez les informations à remplir avec les boutons, puis enregistrez.`);
    } catch (error) {
      informer(tr`Import impossible`, erreurTexte(error));
    }
  };

  /** Les modèles valent pour toutes les maisons. */
  const agir = async (travail: (db: SqlDatabase) => Promise<unknown>, ailleurs = travail) => {
    setEnCours(true);
    try {
      const db = await getDatabase();
      await reglerPartout((x) => (x === db ? travail(x) : ailleurs(x)));
      const liste = await listerModeles(db);
      setListe(liste);
      return liste;
    } catch (error) {
      informer(tr`Enregistrement impossible`, erreurTexte(error));
      return null;
    } finally {
      setEnCours(false);
    }
  };

  const enregistrer = async () => {
    const ancien = courant && !courant.integre ? courant.nom : null;
    if (!(await agir((db) => enregistrerModele(db, nom, texte, ancien), (db) => enregistrerModeleAilleurs(db, nom, texte, ancien)))) return;
    setChoisi(nom.trim());
    setNom(nom.trim());
    setReconnu(null);
    informer(tr`Modèle enregistré`, tr`Choisissez-le dans le contrat d’un locataire, ou touchez « Utiliser par défaut ».`);
  };

  const utiliserParDefaut = () => agir((db) => enregistrerModeleContrat(db, courant!.texte));

  const supprimer = async () => {
    if (!(await confirmer(tr`Supprimer ce modèle ?`, tr`Les contrats qui l’utilisent déjà gardent leur texte.`, tr`Supprimer`, true))) return;
    const liste = await agir((db) => supprimerModele(db, choisi));
    if (liste) ouvrir(liste.modeles.find((m) => m.nom === liste.parDefaut)!);
  };

  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40, gap: 14 }} keyboardShouldPersistTaps="handled">
      <Choix
        libelle={tr`Modèle`}
        options={[
          ...modeles.map((m) => ({ valeur: m.nom, libelle: m.nom, detail: m.nom === parDefaut ? tr`Par défaut` : undefined })),
          ...(choisi === NOUVEAU ? [{ valeur: NOUVEAU, libelle: tr`Nouveau modèle` }] : []),
        ]}
        valeur={choisi}
        onChange={choisir}
      />

      <Carte>
        <Text className="text-ink font-semibold">{tr`Comment ça marche`}</Text>
        <Text className="text-muted text-sm mt-1">
          {tr`Écrivez ou collez votre contrat. Les informations entre doubles accolades, comme ${'{{locataire_nom}}'}, sont remplies automatiquement pour chaque locataire. Une ligne « # … » devient le titre, « Article … » un intertitre, « - … » une puce. Les signatures et la photo de la pièce sont ajoutées à la fin.`}
        </Text>
        <Text className="text-muted text-sm mt-2">
          {tr`Vous avez déjà un contrat papier ? Touchez « Importer » : photographiez-le ou choisissez un PDF, Onílé le transforme en modèle à vérifier.`}
        </Text>
      </Carte>

      <Rangee>
        <Bouton
          titre={tr`Importer`}
          variante="secondaire"
          className="flex-1"
          icone={<FileUp size={18} color={colors.primary} />}
          onPress={() => setChoixImport(true)}
        />
        <Bouton
          titre={tr`Aperçu`}
          variante="secondaire"
          className="flex-1"
          icone={<Eye size={18} color={colors.primary} />}
          onPress={() => ouvrirApercu(async () => ({ html: htmlApercuModele(texte), nomFichier: 'Modele-contrat', titre: tr`Aperçu du modèle` }))}
        />
      </Rangee>

      {lecture ? (
        <View className="flex-row items-center gap-3 rounded-2xl p-4 bg-primary/5 border border-primary/20" accessibilityLiveRegion="polite">
          <ActivityIndicator color={colors.primary} />
          <Text className="flex-1 text-ink font-medium">{lecture}</Text>
        </View>
      ) : null}

      {reconnu && !lecture ? (
        <View className="rounded-2xl p-4 bg-accent/15 border border-accent/40 gap-1">
          <Text className="text-ink font-semibold">{tr`Contrat reconnu : relisez-le avant d’enregistrer`}</Text>
          <Text className="text-ink text-sm">
            {reconnu.variables
              ? tr`${reconnu.variables} information(s) placée(s) automatiquement (noms, loyer, caution…). `
              : ''}
            {reconnu.aCompleter
              ? tr`${reconnu.aCompleter} espace(s) à compléter, marqué(s) « …… » : placez le curseur dessus et touchez l’information qui convient.`
              : tr`Ajoutez les informations à remplir avec les boutons ci-dessous.`}
          </Text>
          <Text className="text-muted text-xs">
            {tr`La lecture peut confondre quelques lettres. Les titres, articles, paragraphes et puces sont remis en forme ; utilisez « Aperçu » pour voir le résultat.`}
          </Text>
        </View>
      ) : null}

      <View>
        <Text className="text-sm font-medium text-ink mb-1.5">{tr`Insérer une information (à l’endroit du curseur)`}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
          {VARIABLES_MODELE.map((v) => (
            <Pressable
              key={v.cle}
              onPress={() => inserer(v.cle)}
              accessibilityRole="button"
              accessibilityLabel={tr`Insérer : ${v.libelle}`}
              className="px-3 py-2 rounded-full bg-primary/10 border border-primary/20"
            >
              <Text className="text-primary text-sm font-medium">{v.libelle}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      <TextInput
        maxFontSizeMultiplier={1.6}
        value={texte}
        onChangeText={setTexte}
        selection={forcee}
        onSelectionChange={(e) => {
          setSelection(e.nativeEvent.selection);
          setForcee(undefined);
        }}
        multiline
        textAlignVertical="top"
        autoCorrect={false}
        className="bg-white border border-border rounded-2xl px-4 py-3 text-ink"
        style={{ minHeight: 420, fontSize: 14, lineHeight: 21, fontFamily: 'Inter' }}
        accessibilityLabel={tr`Texte du modèle de contrat`}
      />

      {inconnues.length ? (
        <View className="rounded-xl p-3 bg-danger/10">
          <Text className="text-danger text-sm">
            {tr`Informations inconnues (fautes de frappe ?) : ${inconnues.map((v) => `{{${v}}}`).join(', ')}. Utilisez les boutons ci-dessus pour les insérer correctement.`}
          </Text>
        </View>
      ) : null}

      <Champ libelle={tr`Nom du modèle`} obligatoire value={nom} onChangeText={setNom} maxLength={60} placeholder={tr`Ex. Bail boutique`} />
      <Bouton titre={courant?.integre ? tr`Enregistrer ma version` : tr`Enregistrer ce modèle`} icone={<Save size={18} color={colors.white} />} onPress={enregistrer} chargement={enCours} />
      {courant && !modifie && choisi !== parDefaut ? (
        <Bouton titre={tr`Utiliser par défaut`} variante="secondaire" icone={<Check size={18} color={colors.primary} />} onPress={utiliserParDefaut} desactive={enCours} />
      ) : null}
      {courant && !courant.integre ? (
        <Bouton titre={tr`Supprimer ce modèle`} variante="discret" icone={<Trash2 size={18} color={colors.primary} />} onPress={supprimer} desactive={enCours} />
      ) : null}

      <Feuille ouverte={choixImport} onFermer={() => setChoixImport(false)} titre={tr`Importer mon contrat`}>
        <Text className="text-muted">
          {tr`Onílé lit votre contrat et le transforme en modèle numérique : titres, articles, paragraphes. C’est un nouveau modèle : les autres ne changent pas. Rien n’est enregistré avant que vous touchiez « Enregistrer ».`}
        </Text>
        <ChoixImport
          icone={<Camera size={20} color={colors.primary} />}
          titre={tr`Photographier le contrat papier`}
          detail={tr`Une photo par page, jusqu’à ${PAGES_MAX} pages`}
          onPress={() => {
            setChoixImport(false);
            setCamera(true);
          }}
        />
        <ChoixImport icone={<Images size={20} color={colors.primary} />} titre={tr`Choisir des photos`} detail={tr`Photos déjà prises, dans l’ordre des pages`} onPress={depuisPhotos} />
        <ChoixImport icone={<FileText size={20} color={colors.primary} />} titre={tr`Importer un PDF`} detail={tr`Contrat scanné ou enregistré en PDF`} onPress={depuisPdf} />
        <ChoixImport icone={<ScanText size={20} color={colors.primary} />} titre={tr`Importer un fichier texte (.txt)`} detail={tr`Depuis Word : Enregistrer sous → Texte brut`} onPress={importer} />
      </Feuille>

      <PhotosDocument
        ouverte={camera}
        onFermer={() => setCamera(false)}
        onTermine={(uris) => {
          setCamera(false);
          void lire(() => lirePhotos(uris, suivrePages));
        }}
      />
    </ScrollView>
  );
}

function ChoixImport({ icone, titre, detail, onPress }: { icone: ReactNode; titre: string; detail: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" className="flex-row items-center bg-white rounded-2xl p-4 active:bg-background">
      <View className="w-10 h-10 rounded-xl bg-primary/10 items-center justify-center mr-3">{icone}</View>
      <View className="flex-1">
        <Text className="text-base text-ink font-medium">{titre}</Text>
        <Text className="text-xs text-muted">{detail}</Text>
      </View>
      <ChevronRight size={18} color={colors.muted} />
    </Pressable>
  );
}

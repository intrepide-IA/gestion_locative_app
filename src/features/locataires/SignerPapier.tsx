import { useState } from 'react';
import { View } from 'react-native';
import { Camera, Download, FileText, FileUp, ImageIcon, Share2, Trash2 } from 'lucide-react-native';

import { useApercu } from '../../components/documents/Apercu';
import { ChampDate } from '../../components/ui/ChampDate';
import { confirmer, informer } from '../../components/ui/confirmer';
import { Feuille } from '../../components/ui/Feuille';
import { Bouton, Carte } from '../../components/ui/kit';
import { PhotosDocument } from '../../components/ui/PhotosDocument';
import { Text } from '../../components/ui/Text';
import { Cible } from '../../components/visite/Visite';
import { getDatabase } from '../../db/client';
import { exporterContratWord, exporterEtatDesLieuxExcel, ouvrirDocumentSigne } from '../../documents';
import { messageErreur } from '../../domain/erreurs';
import { aujourdhui, formatDate } from '../../domain/format';
import {
  enregistrerDocumentSigne,
  PAGES_SIGNEES_MAX,
  supprimerDocumentSigne,
  type DocumentSigne,
  type TypeSigne,
} from '../../repositories/documentsSignesRepository';
import { choisirPagesSignees, choisirPdfSigne, photosEnPages } from '../../services/documentSigne';
import { colors } from '../../theme/colors';

/** Signer hors de l'application : fichier modifiable (Word ou Excel) à imprimer, puis papier signé à remettre ici. */
export function SignerPapier({
  contratId,
  type,
  papier,
  modifications = false,
  preparer,
  onChange,
}: {
  contratId: number;
  type: TypeSigne;
  papier: DocumentSigne | null;
  /** Des changements à l'écran ne sont pas encore enregistrés : le fichier ne les contiendrait pas. */
  modifications?: boolean;
  preparer?: () => Promise<void>;
  onChange: () => void;
}) {
  const ouvrirApercu = useApercu();
  const [choix, setChoix] = useState(false);
  const [camera, setCamera] = useState(false);
  const [date, setDate] = useState(aujourdhui());
  const [enCours, setEnCours] = useState<string | null>(null);
  const contrat = type === 'contrat';

  const action = async (cle: string, f: () => Promise<void>, titreErreur: string) => {
    setEnCours(cle);
    try {
      await f();
    } catch (error) {
      informer(titreErreur, messageErreur(error, error instanceof Error ? error.message : 'Erreur inconnue.'));
    } finally {
      setEnCours(null);
    }
  };

  const importer = (cle: string, lire: () => Promise<string[] | null>) =>
    action(
      cle,
      async () => {
        const fichiers = await lire();
        if (!fichiers) return;
        await preparer?.();
        await enregistrerDocumentSigne(await getDatabase(), contratId, type, fichiers, date);
        setChoix(false);
        onChange();
      },
      'Import impossible'
    );

  const voir = () =>
    action(
      'voir',
      async () => {
        const doc = await ouvrirDocumentSigne(contratId, type);
        if (doc) ouvrirApercu(async () => doc);
      },
      'Ouverture impossible'
    );

  const supprimer = async () => {
    if (await confirmer('Supprimer le papier signé ?', 'Il sera effacé d’Onílé. Gardez bien l’original.', 'Supprimer', true))
      await action(
        'supprimer',
        async () => {
          await supprimerDocumentSigne(await getDatabase(), contratId, type);
          onChange();
        },
        'Suppression impossible'
      );
  };

  return (
    <>
      <Cible id={contrat ? 'bail.papier' : 'etat.papier'}>
        <Carte>
          <Text className="font-bold text-ink mb-1">Signer sur papier</Text>
          {papier ? (
            <Text className="text-muted text-sm">
              {`Papier signé le ${formatDate(papier.signe_le)}, ${papier.format === 'pdf' ? 'en PDF' : `${papier.pages} page(s) en photo`}.`}
            </Text>
          ) : (
            <Text className="text-muted text-sm">
              {`Exportez le fichier, modifiez-le dans ${contrat ? 'Word' : 'Excel'}, imprimez et signez. Puis remettez ici le papier signé.`}
            </Text>
          )}
          <View className="mt-3 gap-3">
            {papier ? (
              <Bouton
                titre={papier.format === 'pdf' ? 'Ouvrir ou partager le PDF' : 'Voir et partager'}
                icone={<Share2 size={18} color={colors.white} />}
                onPress={() => void voir()}
                chargement={enCours === 'voir'}
              />
            ) : null}
            <Bouton
              titre={contrat ? 'Exporter en Word' : 'Exporter en Excel'}
              variante="secondaire"
              icone={<Download size={18} color={colors.primary} />}
              onPress={() => void action('exporter', () => (contrat ? exporterContratWord(contratId) : exporterEtatDesLieuxExcel(contratId)), 'Export impossible')}
              chargement={enCours === 'exporter'}
              desactive={modifications}
            />
            {modifications ? <Text className="text-xs text-muted">Enregistrez d’abord vos changements pour les retrouver dans le fichier.</Text> : null}
            {contrat ? null : (
              <Bouton
                titre="Grille Excel vide"
                variante="secondaire"
                icone={<FileText size={18} color={colors.primary} />}
                onPress={() => void action('vide', () => exporterEtatDesLieuxExcel(null), 'Export impossible')}
                chargement={enCours === 'vide'}
              />
            )}
            <Bouton
              titre={papier ? 'Remplacer le papier signé' : 'Importer le papier signé'}
              variante="secondaire"
              icone={<FileUp size={18} color={colors.primary} />}
              onPress={() => {
                setDate(papier?.signe_le ?? aujourdhui());
                setChoix(true);
              }}
              desactive={modifications}
            />
            {papier ? (
              <Bouton
                titre="Supprimer le papier signé"
                variante="discret"
                icone={<Trash2 size={18} color={colors.danger} />}
                onPress={() => void supprimer()}
                chargement={enCours === 'supprimer'}
              />
            ) : null}
          </View>
        </Carte>
      </Cible>

      <Feuille ouverte={choix} onFermer={() => setChoix(false)} titre="Importer le papier signé">
        <ChampDate libelle="Signé le" valeur={date} onChange={setDate} />
        <Bouton
          titre="Photographier les pages"
          icone={<Camera size={18} color={colors.white} />}
          onPress={() => {
            setChoix(false);
            setCamera(true);
          }}
          chargement={enCours === 'photos'}
          desactive={enCours !== null}
        />
        <Bouton
          titre="Choisir des photos"
          variante="secondaire"
          icone={<ImageIcon size={18} color={colors.primary} />}
          onPress={() => void importer('galerie', choisirPagesSignees)}
          chargement={enCours === 'galerie'}
          desactive={enCours !== null}
        />
        <Bouton
          titre="Choisir un PDF"
          variante="secondaire"
          icone={<FileText size={18} color={colors.primary} />}
          onPress={() => void importer('pdf', choisirPdfSigne)}
          chargement={enCours === 'pdf'}
          desactive={enCours !== null}
        />
        <Text className="text-xs text-muted">{`${PAGES_SIGNEES_MAX} pages au maximum. Un fichier Word ou Excel ne porte pas de signature : imprimez-le et signez-le d’abord.`}</Text>
      </Feuille>
      <PhotosDocument
        ouverte={camera}
        onFermer={() => setCamera(false)}
        onTermine={(uris) => {
          setCamera(false);
          setChoix(true);
          void importer('photos', () => photosEnPages(uris));
        }}
      />
    </>
  );
}

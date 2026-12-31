import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { Detourage } from '../../components/documents/Detourage';
import { ApercuSignature } from '../../components/ui/ApercuSignature';
import { informer } from '../../components/ui/confirmer';
import { Bouton } from '../../components/ui/kit';
import { Text } from '../../components/ui/Text';
import { cachetParDefaut } from '../../documents/commun';
import { messageErreur } from '../../domain/erreurs';
import { definirImage } from '../../repositories/proprietaireRepository';
import { importerImage } from '../../services/images';
import { reglerProfil } from './reglerProfil';
import { tr } from '../../i18n';

const TEXTES = {
  logo: {
    explication: tr`Il remplace le logo Onílé en haut de vos reçus et factures. Vous pouvez aussi mettre votre photo.`,
    vide: tr`Aucun logo enregistré`,
    conseil: tr`Image conseillée : carrée, bien nette, PNG ou JPEG.`,
    retirer: tr`Retirer le logo`,
  },
  cachet: {
    explication: tr`Il est apposé en bas de vos reçus et factures, à côté de la signature.`,
    vide: tr`Aucun cachet enregistré`,
    conseil:
      tr`Le mieux est une image sans fond (PNG transparent). Si votre image a un fond, Onílé le retire : photographiez alors le cachet à plat, sur une feuille blanche et sans ombre.`,
    retirer: tr`Retirer le cachet`,
  },
} as const;

/** Logo (ou photo) et cachet, importés comme images. Le fond du cachet est retiré avant l'enregistrement. */
export function ImageProfilForm({ laquelle, actuelle, nom, onModifiee }: { laquelle: 'logo' | 'cachet'; actuelle: string | null; nom: string; onModifiee: () => void }) {
  const textes = TEXTES[laquelle];
  const [aDetourer, setADetourer] = useState<string | null>(null);
  const [nouvelle, setNouvelle] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  const enregistrer = async (image: string | null) => {
    setEnCours(true);
    try {
      await reglerProfil((db) => definirImage(db, laquelle, image));
      onModifiee();
    } catch (error) {
      informer(tr`Enregistrement impossible`, messageErreur(error, error instanceof Error ? error.message : tr`Erreur inconnue.`));
      setEnCours(false);
    }
  };

  const importer = async () => {
    try {
      const image = await importerImage({ largeur: laquelle === 'logo' ? 400 : 600, format: 'png' });
      if (!image) return;
      if (laquelle === 'logo') setNouvelle(image);
      else {
        setNouvelle(null);
        setADetourer(image);
      }
    } catch (error) {
      informer(tr`Import impossible`, messageErreur(error, error instanceof Error ? error.message : tr`Erreur inconnue.`));
    }
  };

  const detourageFini = useCallback((image: string | null) => {
    setADetourer(null);
    if (image) setNouvelle(image);
    else informer(tr`Fond non retiré`, tr`Le cachet n’a pas été reconnu sur cette image. Reprenez la photo à plat, sur une feuille blanche et sans ombre.`);
  }, []);

  const visible = nouvelle ?? actuelle;
  return (
    <>
      <Text className="text-muted">{textes.explication}</Text>
      <View className={`bg-white rounded-2xl p-4 items-center ${visible ? '' : 'border border-dashed border-border'}`}>
        {aDetourer ? (
          <Text className="text-muted py-6">{tr`Retrait du fond…`}</Text>
        ) : visible ? (
          <View className="self-stretch">
            <ApercuSignature image={visible} hauteur={140} />
          </View>
        ) : (
          <Text className="text-muted py-6">{textes.vide}</Text>
        )}
      </View>
      {aDetourer ? <Detourage image={aDetourer} onFini={detourageFini} /> : null}
      {nouvelle ? <Bouton titre={tr`Enregistrer`} onPress={() => enregistrer(nouvelle)} chargement={enCours} /> : null}
      <Bouton
        titre={visible ? tr`Choisir une autre image` : tr`Choisir une image`}
        variante={nouvelle ? 'secondaire' : undefined}
        onPress={importer}
        chargement={!!aDetourer}
      />
      {laquelle === 'cachet' && nom ? (
        <Bouton titre={tr`Utiliser le cachet Onílé à mon nom`} variante="secondaire" onPress={() => setNouvelle(cachetParDefaut(nom))} />
      ) : null}
      <Text className="text-muted text-xs">{textes.conseil}</Text>
      {actuelle && !nouvelle ? <Bouton titre={textes.retirer} variante="danger" onPress={() => enregistrer(null)} chargement={enCours} /> : null}
    </>
  );
}

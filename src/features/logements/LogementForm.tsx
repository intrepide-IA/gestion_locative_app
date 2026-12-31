import { useState } from 'react';

import { Feuille } from '../../components/ui/Feuille';
import { Bouton, Champ, Choix } from '../../components/ui/kit';
import { Text } from '../../components/ui/Text';
import { getDatabase } from '../../db/client';
import { messageErreur } from '../../domain/erreurs';
import { lireMontant } from '../../domain/format';
import {
  BIENS_COURANTS,
  creerLogement,
  libelleType,
  modifierLogement,
  typeDepuisLibelle,
  type Logement,
} from '../../repositories/logementRepository';
import { tr } from '../../i18n';

const AUTRE = 'Autre';
const TYPES = [...BIENS_COURANTS, AUTRE].map((t) => ({ valeur: t as string, libelle: t }));

interface Props {
  ouverte: boolean;
  onFermer: () => void;
  /** Logement à modifier ; absent pour une création. */
  logement?: Logement | null;
  onEnregistre: (id: number) => void;
}

export function LogementForm({ ouverte, onFermer, logement, onEnregistre }: Props) {
  return (
    <Feuille ouverte={ouverte} onFermer={onFermer} titre={logement ? tr`Modifier le logement` : tr`Nouveau logement`}>
      <Formulaire logement={logement ?? null} onEnregistre={onEnregistre} />
    </Feuille>
  );
}

function Formulaire({ logement, onEnregistre }: { logement: Logement | null; onEnregistre: (id: number) => void }) {
  const [reference, setReference] = useState(logement?.reference ?? '');
  const libelleInitial = logement ? libelleType(logement) : 'Chambre-salon';
  const propose = TYPES.some((t) => t.valeur === libelleInitial);
  const [type, setType] = useState(propose ? libelleInitial : AUTRE);
  const [precision, setPrecision] = useState(propose ? '' : libelleInitial);
  const [loyer, setLoyer] = useState(logement ? String(logement.loyer_indicatif) : '');
  const [toilettes, setToilettes] = useState(logement ? String(logement.toilettes) : '1000');
  const [description, setDescription] = useState(logement?.description ?? '');
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [erreurGenerale, setErreurGenerale] = useState('');
  const [enCours, setEnCours] = useState(false);

  const enregistrer = async () => {
    const loyerNombre = lireMontant(loyer);
    const toilettesNombre = toilettes.trim() === '' ? 0 : lireMontant(toilettes);
    const nouvellesErreurs: Record<string, string> = {};
    if (!reference.trim()) nouvellesErreurs.reference = tr`Indiquez une référence (ex. Chambre 1).`;
    if (loyerNombre === null) nouvellesErreurs.loyer = tr`Montant en FCFA, chiffres uniquement.`;
    if (toilettesNombre === null) nouvellesErreurs.toilettes = tr`Montant en FCFA, chiffres uniquement.`;
    setErreurs(nouvellesErreurs);
    if (Object.keys(nouvellesErreurs).length) return;

    setEnCours(true);
    setErreurGenerale('');
    try {
      const db = await getDatabase();
      const donnees = { reference, ...typeDepuisLibelle((type === AUTRE && precision.trim()) || type), description, loyer_indicatif: loyerNombre!, toilettes: toilettesNombre! };
      if (logement) {
        await modifierLogement(db, logement.id, donnees);
        onEnregistre(logement.id);
      } else {
        onEnregistre(await creerLogement(db, donnees));
      }
    } catch (error) {
      setErreurGenerale(messageErreur(error, tr`Enregistrement impossible.`));
      setEnCours(false);
    }
  };

  return (
    <>
      <Champ
        libelle={tr`Référence`}
        obligatoire
        value={reference}
        onChangeText={setReference}
        placeholder={tr`Ex. Chambre 1, Appartement A`}
        erreur={erreurs.reference}
      />
      <Choix libelle={tr`Type`} options={TYPES} valeur={type} onChange={setType} />
      {type === AUTRE ? (
        <Champ libelle={tr`Précisez le type`} value={precision} onChangeText={setPrecision} maxLength={60} placeholder={tr`Ex. Kiosque, Hangar, Étage entier`} />
      ) : null}
      <Champ
        libelle={tr`Loyer mensuel (FCFA)`}
        obligatoire
        value={loyer}
        onChangeText={setLoyer}
        keyboardType="number-pad"
        placeholder="25000"
        erreur={erreurs.loyer}
        aide={tr`Montant proposé par défaut aux nouveaux locataires.`}
      />
      <Champ
        libelle={tr`Contribution toilettes (FCFA / mois)`}
        value={toilettes}
        onChangeText={setToilettes}
        keyboardType="number-pad"
        erreur={erreurs.toilettes}
        aide={tr`Laissez 0 si elle ne s’applique pas.`}
      />
      <Champ
        libelle={tr`Description`}
        value={description}
        onChangeText={setDescription}
        placeholder={tr`Étage, équipements… (facultatif)`}
        multiline
      />
      {erreurGenerale ? <Text className="text-danger text-center">{erreurGenerale}</Text> : null}
      <Bouton titre={logement ? tr`Enregistrer les modifications` : tr`Ajouter le logement`} onPress={enregistrer} chargement={enCours} />
    </>
  );
}

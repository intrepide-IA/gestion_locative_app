import { useState } from 'react';
import { View } from 'react-native';

import { useApercu } from '../../components/documents/Apercu';
import { informer } from '../../components/ui/confirmer';
import { Bouton, Choix } from '../../components/ui/kit';
import { preparerExemple } from '../../documents';
import { useSuivi } from '../../hooks/useSuivi';
import { messageErreur } from '../../domain/erreurs';
import { definirModeles, type ModeleElectricite, type ModeleRecu } from '../../repositories/proprietaireRepository';
import { reglerPartout } from './reglerProfil';
import { tr } from '../../i18n';

/** Choix du modèle de reçu de loyer et du modèle de reçu de compteur, avec un exemple de chacun. */
export function ModelesRecusForm({ recu: r, electricite: e, onEnregistre }: { recu: ModeleRecu; electricite: ModeleElectricite; onEnregistre: () => void }) {
  const suivi = useSuivi();
  const [recu, setRecu] = useState(r);
  const [electricite, setElectricite] = useState(e);
  const [envoi, setEnvoi] = useState(false);
  const ouvrir = useApercu();
  const enregistrer = async () => {
    setEnvoi(true);
    try {
      await reglerPartout((db) => definirModeles(db, recu, electricite));
      onEnregistre();
    } catch (error) {
      informer(tr`Enregistrement impossible`, messageErreur(error, tr`Réessayez dans un instant.`));
    } finally {
      setEnvoi(false);
    }
  };
  return (
    <View className="gap-3">
      <Choix<ModeleRecu>
        libelle={tr`Reçu de loyer`}
        valeur={recu}
        onChange={setRecu}
        options={[
          { valeur: 'onile', libelle: tr`Onílé`, detail: tr`Page complète, avec tableau` },
          { valeur: 'quittance', libelle: tr`Quittance`, detail: tr`Une bande, comme en agence` },
          { valeur: 'carnet', libelle: tr`Carnet à souche`, detail: tr`Le locataire reçoit le reçu ; votre souche s’imprime à côté` },
        ]}
      />
      <Bouton titre={tr`Voir un exemple`} variante="secondaire" onPress={() => ouvrir(() => preparerExemple('loyer', recu, electricite))} />
      {suivi.electricite || suivi.eau ? (
        <>
      <Choix<ModeleElectricite>
        libelle={tr`Reçu d’électricité et d’eau`}
        valeur={electricite}
        onChange={setElectricite}
        options={[
          { valeur: 'simple', libelle: tr`Simple`, detail: tr`Deux grands chiffres, facile à lire` },
          { valeur: 'complet', libelle: tr`Complet`, detail: tr`Page complète, avec tableau` },
        ]}
      />
      <Bouton titre={tr`Voir un exemple`} variante="secondaire" onPress={() => ouvrir(() => preparerExemple('compteur', recu, electricite))} />
        </>
      ) : null}
      <Bouton titre={tr`Enregistrer`} onPress={enregistrer} chargement={envoi} />
    </View>
  );
}

import { useState } from 'react';
import { View } from 'react-native';

import { useApercu } from '../../components/documents/Apercu';
import { informer } from '../../components/ui/confirmer';
import { Bouton, Choix } from '../../components/ui/kit';
import { preparerExemple } from '../../documents';
import { messageErreur } from '../../domain/erreurs';
import { definirModeles, type ModeleElectricite, type ModeleRecu } from '../../repositories/proprietaireRepository';
import { reglerProfil } from './reglerProfil';

/** Choix du modèle de reçu de loyer et du modèle de reçu de compteur, avec un exemple de chacun. */
export function ModelesRecusForm({ recu: r, electricite: e, onEnregistre }: { recu: ModeleRecu; electricite: ModeleElectricite; onEnregistre: () => void }) {
  const [recu, setRecu] = useState(r);
  const [electricite, setElectricite] = useState(e);
  const [envoi, setEnvoi] = useState(false);
  const ouvrir = useApercu();
  const enregistrer = async () => {
    setEnvoi(true);
    try {
      await reglerProfil((db) => definirModeles(db, recu, electricite));
      onEnregistre();
    } catch (error) {
      informer('Enregistrement impossible', messageErreur(error, 'Réessayez dans un instant.'));
    } finally {
      setEnvoi(false);
    }
  };
  return (
    <View className="gap-3">
      <Choix<ModeleRecu>
        libelle="Reçu de loyer"
        valeur={recu}
        onChange={setRecu}
        options={[
          { valeur: 'onile', libelle: 'Onílé', detail: 'Page complète, avec tableau' },
          { valeur: 'quittance', libelle: 'Quittance', detail: 'Une bande, comme en agence' },
          { valeur: 'carnet', libelle: 'Carnet à souche', detail: 'Le locataire reçoit le reçu ; votre souche s’imprime à côté' },
        ]}
      />
      <Bouton titre="Voir un exemple" variante="secondaire" onPress={() => ouvrir(() => preparerExemple('loyer', recu, electricite))} />
      <Choix<ModeleElectricite>
        libelle="Reçu d’électricité et d’eau"
        valeur={electricite}
        onChange={setElectricite}
        options={[
          { valeur: 'simple', libelle: 'Simple', detail: 'Deux grands chiffres, facile à lire' },
          { valeur: 'complet', libelle: 'Complet', detail: 'Page complète, avec tableau' },
        ]}
      />
      <Bouton titre="Voir un exemple" variante="secondaire" onPress={() => ouvrir(() => preparerExemple('compteur', recu, electricite))} />
      <Bouton titre="Enregistrer" onPress={enregistrer} chargement={envoi} />
    </View>
  );
}

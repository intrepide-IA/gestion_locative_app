import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, Modal, Pressable, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Copy, MessageCircle, Printer, Share2, X } from 'lucide-react-native';

import { informer } from '../ui/confirmer';
import { Bouton } from '../ui/kit';
import { Text } from '../ui/Text';
import {
  applicationsWhatsApp,
  envoyerDocumentWhatsApp,
  numeroWhatsAppDocument,
  ouvrirDiscussionDocument,
  imprimerDocument,
  partagerDocument,
  type DocumentPdf,
} from '../../documents';
import { ecrirePreferences, lirePreferences } from '../../services/preferences';
import { numeroLisible } from '../../domain/whatsapp';
import { messageErreur } from '../../domain/erreurs';
import { colors } from '../../theme/colors';
import { Cible, useVisiteSi } from '../visite/Visite';
import { VISITES } from '../visite/visites';
import { partagerImage } from '../../services/images';
import { Capture } from './Capture';
import { VueHtml } from './VueHtml';
import { tr } from '../../i18n';
import { Rangee } from '../ui/Rangee';

export interface ActionApercu {
  titre: string;
  /** Appelée après fermeture de l'aperçu (ex. ouvrir la signature). */
  onPress: () => void;
}

type Ouvrir = (charger: () => Promise<DocumentPdf>, action?: ActionApercu) => void;

const Contexte = createContext<Ouvrir | null>(null);

/**
 * Aperçu plein écran de tout document avant partage (reçus, factures, contrat, état des lieux).
 * Fenêtre modale ouverte au-dessus de tout, y compris d'une feuille déjà ouverte.
 */
export function FournisseurApercu({ children }: { children: ReactNode }) {
  const [etat, setEtat] = useState<{ doc: DocumentPdf | null; action?: ActionApercu } | null>(null);
  const [partage, setPartage] = useState(false);
  const [impression, setImpression] = useState(false);
  const [envoiWhatsApp, setEnvoiWhatsApp] = useState(false);
  const [capture, setCapture] = useState(false);
  // Message qui accompagne le document : prérédigé, modifiable avant l'envoi.
  const [message, setMessage] = useState('');
  // WhatsApp ou WhatsApp Business : choix retenu sur l'appareil (Business par défaut s'il est installé).
  const [applis] = useState(applicationsWhatsApp);
  const [appli, setAppli] = useState<string | null>(null);
  useEffect(() => {
    lirePreferences().then((p) => {
      const choisie = typeof p['whatsapp.application'] === 'string' ? (p['whatsapp.application'] as string) : null;
      setAppli(choisie && applis.includes(choisie) ? choisie : (applis[0] ?? null));
    });
  }, [applis]);
  const choisirAppli = (a: string) => {
    setAppli(a);
    void lirePreferences().then((p) => ecrirePreferences({ ...p, 'whatsapp.application': a }));
  };
  const insets = useSafeAreaInsets();

  const ouvrir = useCallback<Ouvrir>((charger, action) => {
    setEtat({ doc: null, action });
    charger().then(
      (doc) => {
        setMessage(doc.whatsapp?.message ?? '');
        setEtat({ doc, action });
      },
      (error: unknown) => {
        setEtat(null);
        informer(
          tr`Document indisponible`,
          messageErreur(error, error instanceof Error ? error.message : tr`Erreur inconnue.`)
        );
      }
    );
  }, []);

  const fermer = () => {
    setCapture(false);
    setEtat(null);
  };
  const partager = async () => {
    if (!etat?.doc) return;
    setPartage(true);
    try {
      await partagerDocument(etat.doc);
    } catch (error) {
      informer(tr`Partage impossible`, messageErreur(error, error instanceof Error ? error.message : tr`Erreur inconnue.`));
    } finally {
      setPartage(false);
    }
  };

  const imprimer = async () => {
    if (!etat?.doc) return;
    setImpression(true);
    try {
      await imprimerDocument(etat.doc);
    } catch (error) {
      informer(tr`Impression impossible`, messageErreur(error, error instanceof Error ? error.message : tr`Erreur inconnue.`));
    } finally {
      setImpression(false);
    }
  };

  const whatsapp = etat?.doc?.whatsapp;
  useVisiteSi('apercu', VISITES.apercu, !!etat?.doc);
  const numero = etat?.doc ? numeroWhatsAppDocument(etat.doc) : null;
  const imageFinie = useCallback(
    async (image: string | null) => {
      setCapture(false);
      try {
        if (!image) throw new Error(tr`L’image n’a pas pu être créée. Partagez plutôt le PDF.`);
        await partagerImage(image, etat?.doc?.nomFichier ?? 'document');
      } catch (error) {
        informer(tr`Image impossible`, messageErreur(error, error instanceof Error ? error.message : tr`Erreur inconnue.`));
      }
    },
    [etat]
  );
  const envoyerWhatsApp = async () => {
    if (!etat?.doc) return;
    setEnvoiWhatsApp(true);
    try {
      // Copié aussi : si WhatsApp n'affiche pas la légende avec le PDF, il suffit de coller le message.
      await Clipboard.setStringAsync(message).catch(() => undefined);
      const resultat = await envoyerDocumentWhatsApp(etat.doc, message, appli);
      if (resultat === 'texte') {
        informer(tr`Message préparé`, tr`WhatsApp n’a pas pu recevoir le PDF directement : le message est ouvert. Joignez le PDF avec « Partager ».`);
      }
    } catch (error) {
      informer(tr`Envoi impossible`, messageErreur(error, error instanceof Error ? error.message : tr`Erreur inconnue.`));
    } finally {
      setEnvoiWhatsApp(false);
    }
  };

  const ecrireDirectement = async () => {
    if (!etat?.doc) return;
    try {
      await ouvrirDiscussionDocument(etat.doc, message, appli);
    } catch (error) {
      informer(tr`Ouverture impossible`, messageErreur(error, error instanceof Error ? error.message : tr`Erreur inconnue.`));
    }
  };

  return (
    <Contexte.Provider value={ouvrir}>
      {children}
      {/* Créée à l'ouverture seulement : elle passe ainsi au-dessus d'une feuille déjà ouverte (Android et web). */}
      {etat !== null ? (
        <Modal visible animationType="slide" onRequestClose={fermer} statusBarTranslucent navigationBarTranslucent>
          <View className="flex-1 bg-background" style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
            <View className="flex-row items-center px-4 py-3">
              <Text className="flex-1 text-lg font-bold text-ink" numberOfLines={1}>
                {etat?.doc?.titre ?? tr`Préparation du document…`}
              </Text>
              <Pressable
                onPress={fermer}
                accessibilityRole="button"
                accessibilityLabel={tr`Fermer l’aperçu`}
                className="w-10 h-10 rounded-full bg-white items-center justify-center"
              >
                <X size={20} color={colors.ink} />
              </Pressable>
            </View>
            <View className="flex-1 mx-3 rounded-2xl overflow-hidden border border-border bg-white">
              {etat?.doc ? (
                <VueHtml html={etat.doc.html} />
              ) : (
                <View className="flex-1 items-center justify-center">
                  <ActivityIndicator color={colors.primary} />
                </View>
              )}
            </View>
            <View className="px-4 pt-3 pb-2 gap-2">
              {etat?.action ? (
                <Bouton
                  titre={etat.action.titre}
                  onPress={() => {
                    const a = etat.action!;
                    fermer();
                    a.onPress();
                  }}
                />
              ) : null}
              {whatsapp ? (
                numero ? (
                  <>
                    <Cible id="apercu.message">
                    <View className="bg-white border border-border rounded-xl px-3 pt-2 pb-1">
                      <View className="flex-row items-center">
                        <Text className="flex-1 text-base font-bold text-ink tracking-[-0.2px]">{tr`Message envoyé avec le document`}</Text>
                        <Pressable
                          onPress={() =>
                            Clipboard.setStringAsync(message).then(
                              () => informer(tr`Message copié`, tr`Vous pouvez le coller dans n’importe quelle discussion.`),
                              () => undefined
                            )
                          }
                          accessibilityRole="button"
                          accessibilityLabel={tr`Copier le message`}
                          hitSlop={8}
                          className="flex-row items-center"
                        >
                          <Copy size={14} color={colors.primary} />
                          <Text className="text-primary text-xs font-semibold ml-1">{tr`Copier`}</Text>
                        </Pressable>
                      </View>
                      <TextInput
                        maxFontSizeMultiplier={1.6}
                        value={message}
                        onChangeText={setMessage}
                        multiline
                        accessibilityLabel={tr`Message WhatsApp, modifiable`}
                        style={{ maxHeight: 120, minHeight: 64, color: colors.ink, fontSize: 14, paddingVertical: 6, textAlignVertical: 'top' }}
                      />
                    </View>
                    </Cible>
                    {applis.length > 1 ? (
                      <View className="flex-row items-center gap-2">
                        <Text className="text-xs text-muted">{tr`Envoyer avec :`}</Text>
                        {applis.map((a) => (
                          <Pressable
                            key={a}
                            onPress={() => choisirAppli(a)}
                            accessibilityRole="radio"
                            accessibilityState={{ selected: appli === a }}
                            className={`px-3 py-1.5 rounded-full border ${appli === a ? 'bg-primary border-primary' : 'bg-white border-border'}`}
                          >
                            <Text className={`text-xs font-semibold ${appli === a ? 'text-white' : 'text-ink'}`}>
                              {a === 'com.whatsapp.w4b' ? tr`WhatsApp Business` : 'WhatsApp'}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    ) : null}
                    <Cible id="apercu.whatsapp">
                    <Bouton
                      titre={tr`Envoyer le PDF sur WhatsApp`}
                      icone={<MessageCircle size={18} color={colors.white} />}
                      onPress={envoyerWhatsApp}
                      chargement={envoiWhatsApp}
                      desactive={!etat?.doc}
                    />
                    </Cible>
                    <Text className="text-muted text-xs text-center">
                      {tr`WhatsApp affiche la liste de vos discussions : choisissez celle de ${numeroLisible(numero)}, puis envoyez. Le message accompagne le PDF et il est aussi copié, pour le coller si besoin.`}
                    </Text>
                    <Bouton
                      titre={tr`Écrire directement à ${numeroLisible(numero)}`}
                      variante="discret"
                      icone={<MessageCircle size={18} color={colors.primary} />}
                      onPress={ecrireDirectement}
                      desactive={!etat?.doc}
                    />
                    <Text className="text-muted text-xs text-center -mt-1">
                      {tr`Ouvre directement sa discussion avec le message, même s’il n’est pas dans vos contacts (sans le PDF). Sa discussion apparaît alors en haut de la liste quand vous envoyez le PDF.`}
                    </Text>
                  </>
                ) : (
                  <Text className="text-muted text-xs text-center">
                    {tr`Ajoutez le numéro WhatsApp du locataire sur sa fiche pour lui écrire directement.`}
                  </Text>
                )
              ) : null}
              {/* Avec trois boutons, les icônes feraient déborder les libellés sur un petit écran. */}
              <Rangee className="gap-2">
              <Cible id="apercu.partager" style={{ flex: 1 }}>
              <Bouton
                titre={tr`Partager`}
                variante={etat?.action || numero ? 'secondaire' : 'action'}
                icone={etat?.doc?.largeurImage ? undefined : <Share2 size={18} color={etat?.action || numero ? colors.primary : colors.ink} />}
                onPress={partager}
                chargement={partage}
                desactive={!etat?.doc}
              />
              </Cible>
              {etat?.doc?.largeurImage ? (
                <Bouton
                  className="flex-1"
                  titre={tr`Image`}
                  variante="secondaire"
                  onPress={() => setCapture(true)}
                  chargement={capture}
                />
              ) : null}
              <Bouton
                className="flex-1"
                titre={tr`Imprimer`}
                variante="secondaire"
                icone={etat?.doc?.largeurImage ? undefined : <Printer size={18} color={colors.primary} />}
                onPress={imprimer}
                chargement={impression}
                desactive={!etat?.doc}
              />
              </Rangee>
            </View>
            {capture && etat.doc?.largeurImage ? <Capture html={etat.doc.html} largeur={etat.doc.largeurImage} onFini={imageFinie} /> : null}
          </View>
        </Modal>
      ) : null}
    </Contexte.Provider>
  );
}

/** `ouvrirApercu(() => preparerRecu(id))` affiche le document, avec le bouton « Partager ». */
export function useApercu(): Ouvrir {
  const ouvrir = useContext(Contexte);
  return useMemo(() => ouvrir ?? (() => informer(tr`Aperçu indisponible`, tr`Relancez l’application.`)), [ouvrir]);
}

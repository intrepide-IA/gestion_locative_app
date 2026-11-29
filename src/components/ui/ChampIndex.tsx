/**
 * Champ « index du compteur » avec lecture par photo : on vise l'écran du compteur, la photo est lue sur
 * le téléphone (ML Kit) et l'index (partie entière) remplit le champ. Le propriétaire vérifie, corrige si
 * besoin, puis enregistre : aucun relevé n'est enregistré sans sa validation.
 */
import { useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, StyleSheet, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Camera, Flashlight, FlashlightOff, ImageUp, TriangleAlert, X } from 'lucide-react-native';

import { Text } from './Text';
import { Bouton, Champ, Choix } from './kit';
import { getDatabase } from '../../db/client';
import { COMPTEURS, formatIndex, type Compteur } from '../../domain/compteurs';
import { messageErreur } from '../../domain/erreurs';
import {
  afficheLecture,
  avertissementIndex,
  indexAvecDecimales,
  type LectureIndex,
} from '../../domain/lectureCompteur';
import { preparerPhotoCompteur, zonePhoto, type Zone } from '../../services/images';
import { choisirPhotoCompteur, lectureDisponible, lireIndexSurPhoto } from '../../services/lectureCompteur';
import { ecrireParametreNombre, lireParametreNombre } from '../../repositories/parametresRepository';
import { colors } from '../../theme/colors';

interface Lu {
  lecture: LectureIndex;
  /** Petite photo gardée avec le relevé. */
  preuve: string;
}

interface Props {
  libelle: string;
  valeur: string;
  onChange: (valeur: string) => void;
  compteur: Compteur;
  /** Dernier index connu : repère une lecture douteuse. */
  indexPrecedent: number | null;
  /** Photo du compteur à joindre au relevé (null : aucune). */
  onPhoto?: (photo: string | null) => void;
  obligatoire?: boolean;
  placeholder?: string;
  aide?: string;
  erreur?: string;
}

const DECIMALES = [0, 1, 2, 3].map((d) => ({ valeur: d, libelle: String(d) }));

export function ChampIndex({
  libelle,
  valeur,
  onChange,
  compteur,
  indexPrecedent,
  onPhoto,
  obligatoire,
  placeholder,
  aide,
  erreur,
}: Props) {
  const [camera, setCamera] = useState(false);
  const [lu, setLu] = useState<Lu | null>(null);
  const [details, setDetails] = useState(false);
  const disponible = lectureDisponible();

  const appliquer = (r: Lu) => {
    setLu(r);
    onChange(String(r.lecture.index));
    onPhoto?.(r.preuve);
  };

  const changerDecimales = (d: number) => {
    if (!lu) return;
    const index = indexAvecDecimales(lu.lecture.chiffres, d);
    const lecture: LectureIndex = {
      ...lu.lecture,
      decimales: d,
      index,
      affiche: afficheLecture(lu.lecture.chiffres, d),
      avertissement: avertissementIndex(index, indexPrecedent),
      premierChiffreIgnore: false,
    };
    setLu({ ...lu, lecture });
    onChange(String(index));
    // Retenu pour les prochaines photos de ce type de compteur.
    void getDatabase()
      .then((db) => ecrireParametreNombre(db, COMPTEURS[compteur].parametres.decimales, d))
      .catch(() => undefined);
  };

  /** L'utilisateur choisit une autre lecture trouvée sur la photo. */
  const choisirAutre = (index: number) => {
    if (!lu) return;
    const precedent = lu.lecture.index;
    setLu({
      ...lu,
      lecture: {
        ...lu.lecture,
        index,
        premierChiffreIgnore: false,
        avertissement: avertissementIndex(index, indexPrecedent),
        autres: [precedent, ...lu.lecture.autres.filter((a) => a !== index)],
      },
    });
    onChange(String(index));
  };

  const retirer = () => {
    setLu(null);
    onPhoto?.(null);
  };

  return (
    <View>
      <View className="flex-row items-end gap-2">
        <View className="flex-1">
          <Champ
            libelle={libelle}
            obligatoire={obligatoire}
            value={valeur}
            onChangeText={onChange}
            keyboardType="decimal-pad"
            placeholder={placeholder}
            erreur={erreur}
          />
        </View>
        {disponible ? (
          <Pressable
            onPress={() => setCamera(true)}
            accessibilityRole="button"
            accessibilityLabel="Photographier le compteur pour lire l’index"
            className="w-[52px] h-[52px] rounded-xl bg-primary items-center justify-center active:opacity-80"
            style={erreur ? { marginBottom: 20 } : undefined}
          >
            <Camera size={22} color={colors.white} />
          </Pressable>
        ) : null}
      </View>
      {!lu && aide ? <Text className="text-muted text-xs mt-1">{aide}</Text> : null}
      {!lu && disponible && !aide ? (
        <Text className="text-muted text-xs mt-1">
          Touchez l’appareil photo : l’index est lu sur la photo du compteur.
        </Text>
      ) : null}

      {lu ? (
        <View className="mt-2 rounded-xl border border-border bg-white p-3">
          <Image
            source={{ uri: lu.preuve }}
            style={styles.apercu}
            resizeMode="cover"
            accessibilityLabel={`Photo du compteur, lu ${lu.lecture.affiche}`}
          />
          <View className="flex-row items-center justify-between mt-2">
            <Text className="text-sm text-muted">
              Lu : <Text className="font-semibold text-ink">{lu.lecture.affiche}</Text>
            </Text>
            <Text className="text-sm text-muted">
              Index retenu : <Text className="font-bold text-primary">{formatIndex(lu.lecture.index)}</Text>
            </Text>
          </View>
          {lu.lecture.avertissement ? (
            <View className="flex-row items-start mt-2 rounded-lg bg-accent/15 px-2.5 py-2">
              <TriangleAlert size={16} color={colors.attention} />
              <Text className="text-ink text-xs ml-2 flex-1">{lu.lecture.avertissement}</Text>
            </View>
          ) : null}
          {lu.lecture.virguleVue ? (
            <Text className="text-xs text-muted mt-2">
              Les chiffres après la virgule comptent les fractions de {COMPTEURS[compteur].unite} : ils sont ignorés.
            </Text>
          ) : (
            <View className="mt-2">
              <Choix
                libelle="Chiffres après la virgule (en rouge ou après le point), à ignorer"
                options={DECIMALES}
                valeur={lu.lecture.decimales}
                onChange={changerDecimales}
              />
            </View>
          )}
          {lu.lecture.autres.length ? (
            <View className="mt-2">
              <Text className="text-sm font-medium text-ink mb-1.5">
                Pas le bon chiffre ? Autres lectures de la photo :
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {lu.lecture.autres.map((a) => (
                  <Pressable
                    key={a}
                    onPress={() => choisirAutre(a)}
                    accessibilityRole="button"
                    accessibilityLabel={`Retenir l’index ${formatIndex(a)}`}
                    className="px-4 py-2.5 rounded-xl border border-border bg-white active:opacity-75"
                  >
                    <Text className="text-sm font-semibold text-ink">{formatIndex(a)}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}
          <Text className="text-xs text-muted mt-2">
            Vérifiez l’index avant d’enregistrer ; vous pouvez le corriger dans le champ.
          </Text>
          <View className="flex-row justify-between">
            <Pressable onPress={retirer} accessibilityRole="button" className="pt-2">
              <Text className="text-primary text-sm font-medium">Retirer la photo</Text>
            </Pressable>
            <Pressable onPress={() => setDetails((d) => !d)} accessibilityRole="button" className="pt-2">
              <Text className="text-muted text-sm">{details ? 'Masquer le texte lu' : 'Voir le texte lu'}</Text>
            </Pressable>
          </View>
          {details ? (
            <Text selectable className="text-xs text-muted mt-2 bg-background rounded-lg p-2">
              {lu.lecture.texteLu.length ? lu.lecture.texteLu.join('\n') : 'Aucun texte.'}
            </Text>
          ) : null}
        </View>
      ) : null}

      <CameraCompteur
        ouverte={camera}
        compteur={compteur}
        indexPrecedent={indexPrecedent}
        onFermer={() => setCamera(false)}
        onLu={(r) => {
          setCamera(false);
          appliquer(r);
        }}
      />
    </View>
  );
}

type Etape = { nom: 'visee' } | { nom: 'lecture' } | { nom: 'echec'; message: string };

/** Appareil photo plein écran avec un cadre large où placer les chiffres du compteur. */
function CameraCompteur({
  ouverte,
  compteur,
  indexPrecedent,
  onFermer,
  onLu,
}: {
  ouverte: boolean;
  compteur: Compteur;
  indexPrecedent: number | null;
  onFermer: () => void;
  onLu: (r: Lu) => void;
}) {
  const [permission, demander] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const insets = useSafeAreaInsets();
  const [lampe, setLampe] = useState(false);
  const [etape, setEtape] = useState<Etape>({ nom: 'visee' });
  const [ecran, setEcran] = useState({ largeur: 0, hauteur: 0 });
  const [cadre, setCadre] = useState<Zone | null>(null);

  const fermer = () => {
    setEtape({ nom: 'visee' });
    setLampe(false);
    onFermer();
  };

  /** Lit l'index sur une photo (recadrée sur le cadre si elle vient de l'appareil). */
  const lire = async (uri: string, zone: Zone | null) => {
    setEtape({ nom: 'lecture' });
    try {
      const db = await getDatabase();
      const decimales = await lireParametreNombre(db, COMPTEURS[compteur].parametres.decimales);
      const { fichier, preuve } = await preparerPhotoCompteur(uri, zone);
      const lecture = await lireIndexSurPhoto(fichier, { decimales, indexPrecedent });
      if (!lecture) {
        setEtape({
          nom: 'echec',
          message:
            'Aucun index lisible sur cette photo. Rapprochez-vous pour que les chiffres remplissent le cadre, tenez le téléphone bien droit et évitez les reflets (essayez avec ou sans la lampe).',
        });
        return;
      }
      setEtape({ nom: 'visee' });
      setLampe(false);
      onLu({ lecture, preuve });
    } catch (error) {
      setEtape({ nom: 'echec', message: messageErreur(error, 'Lecture impossible.') });
    }
  };

  const prendre = async () => {
    if (!camera.current || etape.nom === 'lecture') return;
    try {
      const photo = await camera.current.takePictureAsync({ quality: 0.9, skipProcessing: false });
      if (!photo?.uri || !cadre) throw new Error('Photo non prise.');
      await lire(photo.uri, zonePhoto(ecran, cadre, { largeur: photo.width, hauteur: photo.height }, 0.12));
    } catch (error) {
      setEtape({ nom: 'echec', message: messageErreur(error, 'Photo impossible.') });
    }
  };

  const importer = async () => {
    try {
      const uri = await choisirPhotoCompteur();
      if (uri) await lire(uri, null);
    } catch (error) {
      setEtape({ nom: 'echec', message: messageErreur(error, 'Import impossible.') });
    }
  };

  return (
    <Modal
      visible={ouverte}
      animationType="slide"
      onRequestClose={fermer}
      statusBarTranslucent
      navigationBarTranslucent
    >
      {ouverte ? (
        <View
          style={styles.fond}
          onLayout={(e) => setEcran({ largeur: e.nativeEvent.layout.width, hauteur: e.nativeEvent.layout.height })}
        >
          {!permission ? (
            <ActivityIndicator color={colors.white} />
          ) : !permission.granted ? (
            <View style={styles.permission}>
              <Text style={styles.texte}>
                Onílé a besoin de l’appareil photo pour lire l’index du compteur. La photo reste sur votre téléphone.
              </Text>
              <Bouton titre="Autoriser l’appareil photo" onPress={() => void demander()} />
              <Bouton titre="Choisir une photo existante" variante="secondaire" onPress={() => void importer()} />
              <Bouton titre="Annuler" variante="discret" onPress={fermer} />
            </View>
          ) : (
            <>
              <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="back" enableTorch={lampe} />
              <View pointerEvents="none" style={styles.calque}>
                <Text style={[styles.texte, styles.titre]}>Compteur {COMPTEURS[compteur].de}</Text>
                <View
                  style={styles.cadre}
                  onLayout={(e) => {
                    const { x, y, width, height } = e.nativeEvent.layout;
                    setCadre({ x, y, largeur: width, hauteur: height });
                  }}
                />
                <Text style={[styles.texte, { marginTop: 16 }]}>
                  Cadrez seulement l’écran des chiffres, au plus près, dans le cadre jaune.
                </Text>
              </View>

              {etape.nom !== 'visee' ? (
                <View style={styles.voile}>
                  {etape.nom === 'lecture' ? (
                    <>
                      <ActivityIndicator color={colors.white} size="large" />
                      <Text style={[styles.texte, { marginTop: 12 }]}>Lecture des chiffres…</Text>
                    </>
                  ) : (
                    <View style={styles.permission}>
                      <Text style={styles.texte}>{etape.message}</Text>
                      <Bouton titre="Reprendre la photo" onPress={() => setEtape({ nom: 'visee' })} />
                      <Bouton titre="Saisir l’index à la main" variante="discret" onPress={fermer} />
                    </View>
                  )}
                </View>
              ) : null}

              <View style={[styles.fermer, { top: insets.top + 12 }]}>
                <Pressable
                  onPress={fermer}
                  accessibilityRole="button"
                  accessibilityLabel="Fermer l’appareil photo"
                  style={styles.rond}
                >
                  <X size={22} color={colors.white} />
                </Pressable>
              </View>
              {etape.nom === 'visee' ? (
                <View style={[styles.bas, { paddingBottom: insets.bottom + 24 }]}>
                  <Pressable
                    onPress={() => void importer()}
                    accessibilityRole="button"
                    accessibilityLabel="Choisir une photo existante"
                    style={styles.rond}
                  >
                    <ImageUp size={22} color={colors.white} />
                  </Pressable>
                  <Pressable
                    onPress={() => void prendre()}
                    accessibilityRole="button"
                    accessibilityLabel="Prendre la photo et lire l’index"
                    style={styles.declencheur}
                  >
                    <View style={styles.declencheurInterieur} />
                  </Pressable>
                  <Pressable
                    onPress={() => setLampe((l) => !l)}
                    accessibilityRole="switch"
                    accessibilityState={{ checked: lampe }}
                    accessibilityLabel="Lampe"
                    style={[styles.rond, lampe ? { backgroundColor: colors.accent } : null]}
                  >
                    {lampe ? (
                      <Flashlight size={22} color={colors.ink} />
                    ) : (
                      <FlashlightOff size={22} color={colors.white} />
                    )}
                  </Pressable>
                </View>
              ) : null}
            </>
          )}
        </View>
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  fond: { flex: 1, backgroundColor: '#000', justifyContent: 'center' },
  permission: { padding: 24, gap: 14, alignSelf: 'stretch' },
  texte: { color: colors.white, textAlign: 'center', fontSize: 15, fontFamily: 'Inter' },
  titre: { fontSize: 17, fontWeight: '600', marginBottom: 16 },
  calque: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  // Écran d'un compteur : bandeau large et bas (chiffres sur une ligne).
  cadre: { width: '100%', aspectRatio: 3.2, borderRadius: 12, borderWidth: 3, borderColor: colors.accent },
  voile: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fermer: { position: 'absolute', right: 16 },
  rond: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bas: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
  },
  declencheur: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 4,
    borderColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  declencheurInterieur: { width: 58, height: 58, borderRadius: 29, backgroundColor: colors.white },
  apercu: { width: '100%', aspectRatio: 2.6, borderRadius: 8, backgroundColor: colors.border },
});

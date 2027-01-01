/**
 * Champ « index du compteur » avec lecture par photo : on vise l'écran du compteur, la photo est lue sur
 * le téléphone (ML Kit) et l'index (partie entière) remplit le champ. Le propriétaire vérifie, corrige si
 * besoin, puis enregistre : aucun relevé n'est enregistré sans sa validation.
 */
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, StyleSheet, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Camera,
  Flashlight,
  FlashlightOff,
  ImageUp,
  Minus,
  Plus,
  RotateCcw,
  TriangleAlert,
  X,
} from 'lucide-react-native';

import { Text } from './Text';
import { Bouton, Champ, Choix } from './kit';
import { getDatabase } from '../../db/client';
import { COMPTEURS, formatIndex, type Compteur } from '../../domain/compteurs';
import { messageErreur } from '../../domain/erreurs';
import {
  afficheLecture,
  avertissementIndex,
  consensus,
  IMAGES_REQUISES,
  indexAvecDecimales,
  type LectureIndex,
} from '../../domain/lectureCompteur';
import { cadrerPourLecture, effacerFichiers, preuveCompteur, zonePhoto, type Zone } from '../../services/images';
import { choisirPhotoCompteur, lectureDisponible, lireIndexSurPhoto } from '../../services/lectureCompteur';
import { ecrireParametreNombre, lireParametreNombre } from '../../repositories/parametresRepository';
import { colors } from '../../theme/colors';
import { tr } from '../../i18n';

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

  /** Correction rapide d'une unité (chiffre de droite mal vu). */
  const ajuster = (delta: number) => {
    if (!lu) return;
    const index = Math.max(0, lu.lecture.index + delta);
    setLu({
      ...lu,
      lecture: {
        ...lu.lecture,
        index,
        premierChiffreIgnore: false,
        avertissement: avertissementIndex(index, indexPrecedent),
      },
    });
    onChange(String(index));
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
            accessibilityLabel={tr`Photographier le compteur pour lire l’index`}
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
          {tr`Touchez l’appareil photo : l’index est lu sur la photo du compteur.`}
        </Text>
      ) : null}

      {lu ? (
        <View className="mt-2 rounded-xl bg-white p-3">
          <Image
            source={{ uri: lu.preuve }}
            style={styles.apercu}
            resizeMode="cover"
            accessibilityLabel={tr`Photo du compteur, lu ${lu.lecture.affiche}`}
          />
          <View className="flex-row flex-wrap items-center justify-between gap-2 mt-2">
            <Text className="text-sm text-muted">
              {tr`Lu : `}<Text className="font-semibold text-ink">{lu.lecture.affiche}</Text>
            </Text>
            <View className="flex-row items-center gap-1.5">
              <Pressable
                onPress={() => ajuster(-1)}
                accessibilityRole="button"
                accessibilityLabel={tr`Retirer 1 à l’index`}
                className="w-10 h-10 rounded-lg bg-background items-center justify-center active:opacity-70"
              >
                <Minus size={18} color={colors.ink} />
              </Pressable>
              <Text
                className="text-xl font-bold text-primary min-w-[64px] text-center"
                accessibilityLabel={tr`Index retenu ${formatIndex(lu.lecture.index)}`}
              >
                {formatIndex(lu.lecture.index)}
              </Text>
              <Pressable
                onPress={() => ajuster(1)}
                accessibilityRole="button"
                accessibilityLabel={tr`Ajouter 1 à l’index`}
                className="w-10 h-10 rounded-lg bg-background items-center justify-center active:opacity-70"
              >
                <Plus size={18} color={colors.ink} />
              </Pressable>
            </View>
          </View>
          {lu.lecture.avertissement ? (
            <View className="flex-row items-start mt-2 rounded-lg bg-accent/15 px-2.5 py-2">
              <TriangleAlert size={16} color={colors.attention} />
              <Text className="text-ink text-xs ml-2 flex-1">{lu.lecture.avertissement}</Text>
            </View>
          ) : null}
          {lu.lecture.virguleVue ? (
            <Text className="text-xs text-muted mt-2">
              {tr`Les chiffres après la virgule comptent les fractions de ${COMPTEURS[compteur].unite} : ils sont ignorés.`}
            </Text>
          ) : (
            <View className="mt-2">
              <Choix
                libelle={tr`Chiffres après la virgule (en rouge ou après le point), à ignorer`}
                options={DECIMALES}
                valeur={lu.lecture.decimales}
                onChange={changerDecimales}
              />
            </View>
          )}
          {lu.lecture.autres.length ? (
            <View className="mt-2">
              <Text className="text-sm font-medium text-ink mb-1.5">
                {tr`Pas le bon chiffre ? Autres lectures de la photo :`}
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {lu.lecture.autres.map((a) => (
                  <Pressable
                    key={a}
                    onPress={() => choisirAutre(a)}
                    accessibilityRole="button"
                    accessibilityLabel={tr`Retenir l’index ${formatIndex(a)}`}
                    className="px-4 py-2.5 rounded-xl bg-white active:opacity-75"
                  >
                    <Text className="text-sm font-semibold text-ink">{formatIndex(a)}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}
          <Text className="text-xs text-muted mt-2">
            {tr`Vérifiez l’index avant d’enregistrer ; vous pouvez le corriger dans le champ.`}
          </Text>
          <View className="flex-row flex-wrap justify-between gap-x-4">
            <Pressable
              onPress={() => setCamera(true)}
              accessibilityRole="button"
              className="pt-2 flex-row items-center"
            >
              <RotateCcw size={15} color={colors.primary} />
              <Text className="text-primary text-sm font-medium ml-1">{tr`Relire le compteur`}</Text>
            </Pressable>
            <Pressable onPress={retirer} accessibilityRole="button" className="pt-2">
              <Text className="text-muted text-sm">{tr`Retirer la photo`}</Text>
            </Pressable>
            <Pressable onPress={() => setDetails((d) => !d)} accessibilityRole="button" className="pt-2">
              <Text className="text-muted text-sm">{details ? tr`Masquer le texte lu` : tr`Voir le texte lu`}</Text>
            </Pressable>
          </View>
          {details ? (
            <Text selectable className="text-xs text-muted mt-2 bg-background rounded-lg p-2">
              {lu.lecture.texteLu.length ? lu.lecture.texteLu.join('\n') : tr`Aucun texte.`}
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

type Etape = { nom: 'scan' } | { nom: 'lecture' } | { nom: 'difficile' } | { nom: 'echec'; message: string };

/** Au-delà, on propose de se rapprocher, d'allumer la lampe ou de prendre une photo. */
const DUREE_MAX_SCAN = 20_000;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const modeleIndisponible = (e: unknown) => e instanceof Error && /télécharge/i.test(e.message);

/**
 * Appareil photo plein écran : les chiffres sont lus en continu (environ une image par seconde) et l'index
 * est validé tout seul quand plusieurs images concordent. Photo manuelle et import restent possibles.
 */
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
  const [etape, setEtape] = useState<Etape>({ nom: 'scan' });
  const [pret, setPret] = useState(false);
  const [vu, setVu] = useState<{ index: number; accord: number; lecture: LectureIndex } | null>(null);
  // Mesures lues par la boucle de lecture (toujours les dernières valeurs).
  const ecran = useRef({ largeur: 0, hauteur: 0 });
  const cadre = useRef<Zone | null>(null);
  const tour = useRef(0);
  const enCours = useRef<Promise<void> | null>(null);
  const derniereImage = useRef<string | null>(null);
  const onLuActuel = useRef(onLu);
  useEffect(() => {
    onLuActuel.current = onLu;
  });

  const fermer = () => {
    tour.current++;
    setEtape({ nom: 'scan' });
    setPret(false);
    setVu(null);
    setLampe(false);
    onFermer();
  };

  // Lecture continue tant que l'écran est ouvert en mode « scan ».
  useEffect(() => {
    if (!ouverte || !permission?.granted || !pret || etape.nom !== 'scan') return;
    const id = ++tour.current;
    let annule = false;
    const actif = () => !annule && tour.current === id;
    const debut = Date.now();
    const lectures: LectureIndex[] = [];
    const images: { chiffres: string; fichier: string }[] = [];
    const boucle = async () => {
      const db = await getDatabase();
      const decimales = await lireParametreNombre(db, COMPTEURS[compteur].parametres.decimales);
      while (actif()) {
        const zoneEcran = cadre.current;
        if (!camera.current || !zoneEcran) {
          await pause(200);
          continue;
        }
        let photo: string | null = null;
        let fichier: string | null = null;
        try {
          const p = await camera.current.takePictureAsync({ quality: 0.7, shutterSound: false });
          photo = p.uri;
          if (!actif()) break;
          fichier = await cadrerPourLecture(
            p.uri,
            zonePhoto(ecran.current, zoneEcran, { largeur: p.width, hauteur: p.height }, 0.12)
          );
          const l = await lireIndexSurPhoto(fichier, { decimales, indexPrecedent });
          if (!actif()) break;
          if (l) {
            lectures.push(l);
            images.push({ chiffres: l.chiffres, fichier });
            fichier = null;
            // On garde les dernières images seulement (preuve de la lecture retenue).
            while (images.length > 8) await effacerFichiers([images.shift()!.fichier]);
          }
          const e = consensus(lectures, { decimales, indexPrecedent });
          setVu(e.lecture ? { index: e.lecture.index, accord: e.accord, lecture: e.lecture } : null);
          if (e.stable && e.lecture) {
            const source =
              [...images].reverse().find((i) => i.chiffres === e.lecture!.chiffres) ?? images[images.length - 1];
            const preuve = await preuveCompteur(source.fichier);
            if (!actif()) break;
            tour.current++;
            setVu(null);
            setPret(false);
            onLuActuel.current({ lecture: e.lecture, preuve });
            break;
          }
        } catch (error) {
          if (modeleIndisponible(error)) {
            setEtape({ nom: 'echec', message: messageErreur(error, tr`Lecture impossible.`) });
            break;
          }
          // Image floue ou appareil occupé : on passe à la suivante.
          await pause(300);
        } finally {
          await effacerFichiers([photo, fichier]);
        }
        if (actif() && Date.now() - debut > DUREE_MAX_SCAN) {
          setEtape({ nom: 'difficile' });
          break;
        }
      }
      await effacerFichiers(images.map((i) => i.fichier));
    };
    enCours.current = boucle().catch(() => undefined);
    return () => {
      annule = true;
    };
  }, [ouverte, permission?.granted, pret, etape.nom, compteur, indexPrecedent]);

  /** Arrête la lecture continue et attend que l'image en cours soit terminée. */
  const arreterScan = async () => {
    tour.current++;
    await enCours.current;
  };

  /** Lit l'index sur une seule photo (recadrée sur le cadre si elle vient de l'appareil). */
  const lireUne = async (uri: string, zone: Zone | null) => {
    setEtape({ nom: 'lecture' });
    try {
      const db = await getDatabase();
      const decimales = await lireParametreNombre(db, COMPTEURS[compteur].parametres.decimales);
      const fichier = await cadrerPourLecture(uri, zone);
      derniereImage.current = fichier;
      const lecture = await lireIndexSurPhoto(fichier, { decimales, indexPrecedent });
      if (!lecture) {
        setEtape({
          nom: 'echec',
          message:
            tr`Aucun index lisible sur cette photo. Rapprochez-vous pour que les chiffres remplissent le cadre, tenez le téléphone bien droit et évitez les reflets (essayez avec ou sans la lampe).`,
        });
        return;
      }
      const preuve = await preuveCompteur(fichier);
      setPret(false);
      onLuActuel.current({ lecture, preuve });
    } catch (error) {
      setEtape({ nom: 'echec', message: messageErreur(error, tr`Lecture impossible.`) });
    } finally {
      await effacerFichiers([derniereImage.current]);
      derniereImage.current = null;
    }
  };

  const prendre = async () => {
    await arreterScan();
    if (!camera.current || !cadre.current) return;
    try {
      const photo = await camera.current.takePictureAsync({ quality: 0.9, shutterSound: false });
      await lireUne(
        photo.uri,
        zonePhoto(ecran.current, cadre.current, { largeur: photo.width, hauteur: photo.height }, 0.12)
      );
      await effacerFichiers([photo.uri]);
    } catch (error) {
      setEtape({ nom: 'echec', message: messageErreur(error, tr`Photo impossible.`) });
    }
  };

  /** Valide tout de suite la lecture en cours, sans attendre l'accord de plusieurs images. */
  const validerMaintenant = async () => {
    if (!vu) return;
    const lecture = vu.lecture;
    await arreterScan();
    await prendreEtValider(lecture);
  };

  const prendreEtValider = async (lecture: LectureIndex) => {
    if (!camera.current || !cadre.current) return;
    setEtape({ nom: 'lecture' });
    try {
      const photo = await camera.current.takePictureAsync({ quality: 0.8, shutterSound: false });
      const fichier = await cadrerPourLecture(
        photo.uri,
        zonePhoto(ecran.current, cadre.current, { largeur: photo.width, hauteur: photo.height }, 0.12)
      );
      const preuve = await preuveCompteur(fichier);
      await effacerFichiers([photo.uri, fichier]);
      setPret(false);
      onLuActuel.current({ lecture, preuve });
    } catch (error) {
      setEtape({ nom: 'echec', message: messageErreur(error, tr`Photo impossible.`) });
    }
  };

  const importer = async () => {
    await arreterScan();
    try {
      const uri = await choisirPhotoCompteur();
      if (uri) await lireUne(uri, null);
      else setEtape({ nom: 'scan' });
    } catch (error) {
      setEtape({ nom: 'echec', message: messageErreur(error, tr`Import impossible.`) });
    }
  };

  const reessayer = () => {
    setVu(null);
    setEtape({ nom: 'scan' });
  };

  const scan = etape.nom === 'scan';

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
          onLayout={(e) => {
            ecran.current = { largeur: e.nativeEvent.layout.width, hauteur: e.nativeEvent.layout.height };
          }}
        >
          {!permission ? (
            <ActivityIndicator color={colors.white} />
          ) : !permission.granted ? (
            <View style={styles.permission}>
              <Text style={styles.texte}>
                {tr`Onílé a besoin de l’appareil photo pour lire l’index du compteur. Les images restent sur votre téléphone.`}
              </Text>
              <Bouton titre={tr`Autoriser l’appareil photo`} onPress={() => void demander()} />
              <Bouton titre={tr`Choisir une photo existante`} variante="secondaire" onPress={() => void importer()} />
              <Bouton titre={tr`Annuler`} variante="discret" onPress={fermer} />
            </View>
          ) : (
            <>
              <CameraView
                ref={camera}
                style={StyleSheet.absoluteFill}
                facing="back"
                enableTorch={lampe}
                animateShutter={false}
                onCameraReady={() => setPret(true)}
              />
              <View pointerEvents="none" style={[styles.calque, scan ? null : { opacity: 0 }]}>
                <Text style={[styles.texte, styles.titre]}>{tr`Compteur ${COMPTEURS[compteur].de}`}</Text>
                <View
                  style={[styles.cadre, vu && scan ? { borderColor: colors.white } : null]}
                  onLayout={(e) => {
                    const { x, y, width, height } = e.nativeEvent.layout;
                    cadre.current = { x, y, largeur: width, hauteur: height };
                  }}
                />
                <Text style={[styles.texte, { marginTop: 16 }]}>
                  {tr`Visez seulement l’écran des chiffres : la lecture se fait toute seule.`}
                </Text>
              </View>

              {scan ? (
                <View style={[styles.statut, { bottom: insets.bottom + 128 }]} accessibilityLiveRegion="polite">
                  {vu ? (
                    <>
                      <Text style={[styles.texte, styles.statutIndex]}>{formatIndex(vu.index)}</Text>
                      <Text style={styles.statutDetail}>
                        {vu.accord >= 2
                          ? `Confirmation… ${Math.min(vu.accord, IMAGES_REQUISES)}/${IMAGES_REQUISES}`
                          : tr`Lecture en cours…`}
                      </Text>
                      <Pressable
                        onPress={() => void validerMaintenant()}
                        accessibilityRole="button"
                        style={styles.valider}
                      >
                        <Text style={styles.validerTexte}>{tr`Valider ${formatIndex(vu.index)}`}</Text>
                      </Pressable>
                    </>
                  ) : (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <ActivityIndicator color={colors.white} size="small" />
                      <Text style={styles.statutDetail}>
                        {pret ? tr`Recherche des chiffres…` : tr`Ouverture de l’appareil…`}
                      </Text>
                    </View>
                  )}
                </View>
              ) : null}

              {!scan ? (
                <View style={styles.voile}>
                  {etape.nom === 'lecture' ? (
                    <>
                      <ActivityIndicator color={colors.white} size="large" />
                      <Text style={[styles.texte, { marginTop: 12 }]}>{tr`Lecture des chiffres…`}</Text>
                    </>
                  ) : (
                    <View style={styles.panneau}>
                      <Text style={styles.panneauTexte}>
                        {etape.nom === 'difficile'
                          ? tr`Les chiffres sont difficiles à lire. Rapprochez-vous pour qu’ils remplissent le cadre, tenez le téléphone droit et essayez avec ou sans la lampe.`
                          : etape.message}
                      </Text>
                      <Bouton titre={tr`Réessayer la lecture`} onPress={reessayer} />
                      <Bouton titre={tr`Prendre une photo`} variante="secondaire" onPress={() => void prendre()} />
                      <Bouton titre={tr`Saisir l’index à la main`} variante="discret" onPress={fermer} />
                    </View>
                  )}
                </View>
              ) : null}

              <View style={[styles.fermer, { top: insets.top + 12 }]}>
                <Pressable
                  onPress={fermer}
                  accessibilityRole="button"
                  accessibilityLabel={tr`Fermer l’appareil photo`}
                  style={styles.rond}
                >
                  <X size={22} color={colors.white} />
                </Pressable>
              </View>
              {scan ? (
                <View style={[styles.bas, { paddingBottom: insets.bottom + 24 }]}>
                  <Pressable
                    onPress={() => void importer()}
                    accessibilityRole="button"
                    accessibilityLabel={tr`Choisir une photo existante`}
                    style={styles.rond}
                  >
                    <ImageUp size={22} color={colors.white} />
                  </Pressable>
                  <Pressable
                    onPress={() => void prendre()}
                    accessibilityRole="button"
                    accessibilityLabel={tr`Prendre une photo et lire l’index`}
                    style={styles.declencheur}
                  >
                    <View style={styles.declencheurInterieur} />
                  </Pressable>
                  <Pressable
                    onPress={() => setLampe((l) => !l)}
                    accessibilityRole="switch"
                    accessibilityState={{ checked: lampe }}
                    accessibilityLabel={tr`Lampe`}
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
  panneau: {
    alignSelf: 'stretch',
    marginHorizontal: 20,
    padding: 20,
    gap: 12,
    borderRadius: 20,
    backgroundColor: colors.background,
  },
  panneauTexte: { color: colors.ink, fontSize: 15, lineHeight: 22, textAlign: 'center', fontFamily: 'Inter' },
  statut: {
    position: 'absolute',
    left: 24,
    right: 24,
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  statutIndex: { fontSize: 30, fontWeight: '700', letterSpacing: 1 },
  statutDetail: { color: 'rgba(255,255,255,0.85)', fontSize: 14, fontFamily: 'Inter' },
  valider: {
    marginTop: 4,
    backgroundColor: colors.white,
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  validerTexte: { color: colors.primary, fontWeight: '700', fontSize: 15, fontFamily: 'Inter' },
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

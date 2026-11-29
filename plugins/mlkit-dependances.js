/**
 * Modèle ML Kit téléchargé par Google Play dès l’installation : lecture de texte (module lecture-texte).
 * Le lecteur de codes-barres d’expo-camera est désactivé (barcodeScannerEnabled: false, 9 Mo de moins) ;
 * si une bibliothèque déclare encore ce réglage, le manifeste de l'application a le dernier mot (tools:replace).
 */
const { withAndroidManifest } = require('expo/config-plugins');

const NOM = 'com.google.mlkit.vision.DEPENDENCIES';

module.exports = function withMlKitDependances(config) {
  return withAndroidManifest(config, (c) => {
    const manifeste = c.modResults.manifest;
    manifeste.$['xmlns:tools'] = manifeste.$['xmlns:tools'] ?? 'http://schemas.android.com/tools';
    const application = manifeste.application[0];
    application['meta-data'] = (application['meta-data'] ?? []).filter((m) => m.$['android:name'] !== NOM);
    application['meta-data'].push({
      $: { 'android:name': NOM, 'android:value': 'ocr', 'tools:replace': 'android:value' },
    });
    return c;
  });
};

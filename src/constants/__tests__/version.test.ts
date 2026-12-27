import app from '../../../app.json';
import paquet from '../../../package.json';
import { APP_VERSION, APP_VERSION_CODE } from '..';

// Un écart ferait proposer en boucle une mise à jour déjà installée.
test('la version est la même dans app.json, package.json et le code', () => {
  expect([APP_VERSION, APP_VERSION_CODE]).toEqual([app.expo.version, app.expo.android.versionCode]);
  expect(paquet.version).toBe(APP_VERSION);
});

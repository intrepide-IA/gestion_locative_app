# Mise en ligne d'Onílé : Supabase, Render, Vercel

Tout est prêt dans le dépôt. Il reste à créer les trois projets (gratuits) et à coller les variables.
Compte environ 20 minutes. Fais les étapes dans l'ordre : chacune donne une valeur à l'étape suivante.

| Service | Rôle | Dossier / fichier |
| --- | --- | --- |
| **Supabase** | Comptes des utilisateurs, sauvegardes chiffrées, liste des versions | `supabase/migrations/20261015000000_onile.sql` |
| **Render** | API : dernière version, lien `/telecharger`, publication | `server/`, `render.yaml` |
| **Vercel** | Site vitrine (landing page) | `landing/`, `landing/vercel.json` |
| **GitHub Releases** | Fichier APK (≈ 60 Mo, trop gros pour Vercel et Supabase gratuits) | `scripts/publier-version.mjs` |

## Comment ça marche

- Chaque propriétaire crée **son compte** (e-mail + mot de passe) dans l'application :
  Paramètres → **Synchronisation (compte)**. Supabase sait ainsi à qui appartient chaque sauvegarde.
- « Synchroniser maintenant » **chiffre toute la base sur le téléphone**, puis l'envoie dans son compte.
  Ni Supabase ni toi ne pouvez lire ces données. Chaque utilisateur ne voit que les siennes (règles RLS).
- Sur un nouveau téléphone : se connecter au même compte → **Récupérer** → mot de passe de chiffrement.
- Les 20 dernières synchronisations de chaque compte sont gardées.
- **Signature à distance** : page `/signer` du site (Vercel), qui appelle l'API (Render) ; contrat et réponse chiffrés dans le bucket privé
  Supabase `signatures` (créé tout seul au premier lien). La clé est dans la partie `#` du lien, jamais envoyée au serveur.
- La vue `synchronisations_par_utilisateur` (Supabase → Table editor) te montre qui synchronise et quand,
  sans le contenu.

## 1. Supabase

1. <https://supabase.com> → **New project** (région : `eu-west` ou la plus proche). Note le mot de passe de la base.
2. **SQL Editor** → New query → colle tout le fichier `supabase/migrations/20261015000000_onile.sql` → **Run**.
3. **Authentication → Providers → Email** : activé (par défaut). Si tu ne veux pas d'e-mail de confirmation,
   décoche « Confirm email ». Laisse « Allow new users to sign up » activé : la création de compte se fait
   depuis l'application.
   - **Email OTP Length** : 6 (l'application accepte de 6 à 10 chiffres).
   - « Secure password change » : facultatif. S'il est activé, l'application demande un code par e-mail
     avant de changer le mot de passe d'une session de plus de 24 h.
3 bis. **Authentication → Emails → Templates** : l'application demande le **code** reçu par e-mail. Par défaut,
   Supabase n'envoie qu'un lien : ajoute `{{ .Token }}` dans ces modèles (le lien peut rester) :
   - **Confirm signup** (création du compte), **Reset Password** (mot de passe oublié),
     **Reauthentication** (changement de mot de passe, si « Secure password change » est actif).

   Exemple pour « Reset Password » :

   ```html
   <h2>Onílé : nouveau mot de passe</h2>
   <p>Votre code : <strong style="font-size:22px;letter-spacing:4px">{{ .Token }}</strong></p>
   <p>Saisissez-le dans l'application (Synchronisation → Mot de passe oublié). Il expire dans une heure.</p>
   <p>Vous n'avez rien demandé ? Ignorez cet e-mail : votre mot de passe ne change pas.</p>
   ```

   Pour envoyer plus de quelques e-mails par heure, configure un SMTP (Authentication → Emails → SMTP Settings) :
   le service d'e-mails intégré de Supabase est limité et réservé aux essais.
4. **Project Settings → API** : note
   - `Project URL` → **SUPABASE_URL**
   - `anon public` → **SUPABASE_ANON_KEY**
   - `service_role` → **SUPABASE_SERVICE_ROLE_KEY** (secrète : seulement dans Render).

## 2. Render (API)

1. <https://render.com> → **New → Blueprint** → choisis le dépôt GitHub `gestion_locative_app`.
   Render lit `render.yaml` et crée le service `onile-api`.
2. Renseigne les variables demandées :
   - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (étape 1)
   - `ORIGINES_AUTORISEES` : l'adresse du site Vercel (étape 3), ex. `https://onile.vercel.app`
   - `ADMIN_TOKEN` est généré automatiquement : copie-le (sert à publier les versions).
3. Une fois déployé, ouvre `https://onile-api.onrender.com/api/sante` → `{"ok":true}`.
   Note l'adresse exacte → **API_URL**.

> Offre gratuite Render : le service s'endort après 15 min sans visite ; la première requête prend ~30 s.
> Cela ne gêne que le lien de téléchargement et l'alerte de mise à jour, jamais l'application.

## 3. Vercel (site)

1. <https://vercel.com> → **Add New → Project** → importe le dépôt.
2. **Root Directory** : `landing`. Framework : **Other**. Pas de commande de build.
3. Si l'adresse Render n'est pas `https://onile-api.onrender.com`, corrige-la dans `landing/vercel.json`
   (redirection `/telecharger`), puis commit.
4. Le bouton « Télécharger » du site pointe vers `/telecharger` → Render → dernière APK publiée.

## 4. Variables de l'application (build EAS)

Dans un terminal, à la racine du projet :

```bash
npx eas-cli@latest env:create --environment preview --visibility plaintext --name EXPO_PUBLIC_SUPABASE_URL --value "https://xxxx.supabase.co"
npx eas-cli@latest env:create --environment preview --visibility plaintext --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value "eyJ..."
npx eas-cli@latest env:create --environment preview --visibility plaintext --name EXPO_PUBLIC_API_URL --value "https://onile-api.onrender.com"
```

Puis construire : `npx eas-cli@latest build --platform android --profile preview`.
Sans ces variables, l'application fonctionne normalement ; seul l'écran Synchronisation indique
« Pas encore disponible ».

## 5. Publier une version

Après chaque build EAS terminé (lien `https://expo.dev/artifacts/...apk`), dans le terminal **PowerShell**
de VS Code (attention : `set X=...` ne marche pas dans PowerShell) :

```powershell
$env:ONILE_API_URL = "https://onile-api.onrender.com"
$env:ADMIN_TOKEN = "le-jeton-de-render"
node scripts/publier-version.mjs "https://expo.dev/artifacts/eas/....apk" "Nouveautés de la version"
```

Pour ne pas retaper les variables, crée un fichier `.env.publication` à la racine (ignoré par Git) :

```
ONILE_API_URL=https://onile-api.onrender.com
ADMIN_TOKEN=le-jeton-de-render
```

Hébergement de l'APK (au choix) :
- **GitHub Releases** (conseillé, lien permanent) : installer GitHub CLI une fois
  (`winget install GitHub.cli` puis `gh auth login`), ou ajouter `GITHUB_TOKEN=...` dans `.env.publication`.
- **Lien Expo direct** (immédiat, sans GitHub) : ajouter `--lien-direct` à la commande. Expo peut faire
  expirer ses liens : republier alors via GitHub.

Le script crée la release GitHub `vX.Y.Z` avec l'APK, puis l'enregistre dans Supabase via l'API.
Effets : le lien `/telecharger` du site sert la nouvelle APK, et les téléphones qui ont une version plus
ancienne voient « Nouvelle version disponible » dans Paramètres.

Avant chaque nouveau build, augmenter `version` et `versionCode` dans `app.json`, `version` dans
`package.json`, et `APP_VERSION` / `APP_VERSION_CODE` dans `src/constants/index.ts`.

## 7. Serveur Contabo (Coolify)

Le site et l'API tournent dans un seul conteneur (`Dockerfile`), projet Coolify `onile`, séparé de GeoBiz :
`https://onile.geobizbenin.com`. Objectif : quitter Render, Vercel et Supabase.

- `SITE_DIR` active le site dans l'API (`server/site.mjs`). Les en-têtes sont lus dans `landing/vercel.json`.
- Variables : celles de Render, plus `URL_PUBLIQUE=https://onile.geobizbenin.com`.
- Le dépôt est lu en accès public : après un push, lancer **Deploy** dans Coolify.
- Render et Vercel restent actifs tant que des versions installées et des liens de signature les utilisent.
- Test : `node --test server/site.test.mjs`.

### Comptes et sauvegardes (`onile-donnees`)

Deuxième application Coolify du projet `onile`, décrite par `supabase/docker-compose.yml` : PostgreSQL 17,
GoTrue (`/auth/v1`) et PostgREST (`/rest/v1`), à la même adresse que le site. La base n'a aucun port public.

- Le service `schema` rejoue `supabase/migrations/` à chaque déploiement : une migration doit rester rejouable.
- Secrets : `POSTGRES_PASSWORD`, `MDP_SERVICES`, `JWT_SECRET`, dans Coolify et dans `~/.onile-donnees.env` sur le
  serveur (lecture réservée au propriétaire). Les deux mots de passe ne servent qu'au premier démarrage de la base :
  les changer dans Coolify seul couperait l'accès.
- `ANON_KEY` (publique : site, application, secret GitHub `EXPO_PUBLIC_SUPABASE_ANON_KEY`) et `SERVICE_ROLE_KEY`
  (secrète : variable `SUPABASE_SERVICE_ROLE_KEY` de l'application `onile`) sont dans le même fichier. Elles dépendent
  de `JWT_SECRET` et expirent en 2036.
- `INSCRIPTIONS_FERMEES=true` ferme la création de compte ; `false` l'ouvre.
- Les contrats à signer sont dans la table `signatures`, lue seulement avec la clé `SERVICE_ROLE_KEY`.

**Compte administrateur** : les inscriptions ne vérifient pas l'adresse e-mail. Ne renseigner `ADMIN_EMAILS` dans
l'application `onile` qu'après avoir créé soi-même le compte de cette adresse : sinon, le premier qui l'enregistre
devient administrateur.

**Tant que Render sert encore** (versions 1.0.31 et antérieures, liens de signature déjà envoyés), mettre
`[skip render]` dans le message du dernier commit de chaque push : le nouveau code des signatures attend une table qui
n'existe pas dans l'ancienne base Supabase. Les secrets GitHub `ONILE_API_URL` et `ADMIN_TOKEN` restent ceux de Render
pour prévenir les téléphones encore en 1.0.31 ; le nouveau serveur lit la release GitHub tout seul.

Les comptes et sauvegardes de Supabase ne sont pas repris (décision du 24/12/2026). Il reste à :

1. configurer l'envoi des codes par e-mail (SMTP) ;
2. programmer et tester la sauvegarde de la base ;
3. arrêter Render, Vercel et Supabase, une fois les téléphones à jour.

## Vérifications rapides

- `GET {API_URL}/api/version` → la dernière version publiée.
- `GET {API_URL}/telecharger` → redirection vers l'APK.
- Dans l'application : Paramètres → Synchronisation → créer un compte → Synchroniser maintenant →
  la ligne apparaît dans la base (table `sauvegardes`, colonne `donnees` illisible : c'est normal).

## 6. Espace d'administration et lettre d'information

Adresse : `https://onile.geobizbenin.com/admin` (non indexée par les moteurs de recherche).

1. Les tables nécessaires sont créées par le service `schema` au déploiement de `onile-donnees`.
2. **Ton compte administrateur** : un compte avec l'e-mail `imdadadenon@gmail.com`, créé depuis
   l'application (Paramètres → Synchronisation → Créer mon compte).
3. **Coolify → onile → Environment Variables**, seulement après l'étape 2 : ajouter `ADMIN_EMAILS` = `imdadadenon@gmail.com`
   (plusieurs e-mails : séparés par des virgules).
4. **Envoi de la lettre (Brevo, gratuit jusqu'à 300 e-mails/jour)** :
   - créer un compte sur brevo.com, valider une adresse d'expéditeur (Senders) ;
   - SMTP & API → API Keys → créer une clé ;
   - dans Coolify : `BREVO_API_KEY` = la clé, `EXPEDITEUR_EMAIL` = l'adresse validée, `EXPEDITEUR_NOM` = `Onílé`.

Le tableau de bord montre : téléchargements (site, lien, application), comptes créés, comptes actifs,
synchronisations, abonnés, courbe sur 30 jours, versions téléchargées. La lettre peut d'abord être envoyée en
test à ta propre adresse ; chaque e-mail contient un lien de désinscription.

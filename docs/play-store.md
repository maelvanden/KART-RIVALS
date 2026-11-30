# Publication sur le Google Play Store

Identifiant de l'appli Android : **`fr.kartrivals.app`** (le même que sur iOS). Il ne pourra plus jamais changer
une fois l'appli créée dans la Play Console.

## Déjà prêt dans le dépôt

- `app.json` → `android.package`, icône adaptative, permissions inutiles retirées (`SYSTEM_ALERT_WINDOW`,
  `WRITE_EXTERNAL_STORAGE`). Permissions restantes : position (approx. + précise), micro (vidéos), internet,
  vibration, lecture des photos (Android 12 et moins seulement).
- Canal de notifications Android créé avant la demande d'autorisation (`src/features/notifications/push.ts`).
- `eas.json` → `submit.production.android` : piste **interne**, version en **brouillon**, clé du compte de
  service lue dans `google-play-service-account.json` (ignoré par git).
- Suppression du compte dans l'appli (Modifier ma licence), politique de confidentialité et CGU en ligne.

## À faire (dans l'ordre)

### 1. Carte Google Maps (obligatoire : la carte des circuits est vide sur Android sans clé)
1. Google Cloud Console → activer **Maps SDK for Android** → créer une clé API.
2. Restreindre la clé aux applis Android : paquet `fr.kartrivals.app` + empreintes SHA-1 de la clé d'importation
   (`npx eas-cli@latest credentials -p android`) et de la clé de signature Play (Play Console → Intégrité de l'appli).
3. Ajouter dans `app.json` → `plugins` :
   `["react-native-maps", { "androidGoogleMapsApiKey": "<clé>" }]`.
   La clé reste dans `app.json` (et non dans une variable d'environnement) : sinon l'empreinte native diffère
   entre les builds et les mises à jour EAS Update, qui ne s'appliqueraient plus.

### 2. Notifications push (Firebase Cloud Messaging)
1. Console Firebase → nouveau projet → ajouter une appli Android `fr.kartrivals.app` → télécharger
   `google-services.json` à la racine du dépôt, puis `"googleServicesFile": "./google-services.json"` dans
   `app.json` → `android` (ce fichier n'est pas secret, il peut être commité).
2. Firebase → Paramètres → Comptes de service → générer une clé privée, puis l'envoyer à EAS :
   `npx eas-cli@latest credentials -p android` → *Google Service Account* → *FCM V1*.

### 3. Compte et fiche Play Console
1. Compte développeur Google Play (25 $ une fois), identité vérifiée.
2. Créer l'appli : nom « Kart Rivals », langue par défaut français, appli gratuite.
3. Fiche : description courte (80 car.), description complète, icône 512×512, image de présentation 1024×500,
   au moins 2 captures téléphone.
4. Contenu de l'appli :
   - Politique de confidentialité : `https://kartrivals.fr/confidentialite`.
   - **Suppression du compte** : Google exige aussi une page web pour demander la suppression sans l'appli
     (ex. `https://kartrivals.fr/suppression-compte`, avec la marche à suivre et `contact@kartrivals.fr`).
   - Accès à l'appli : fournir un compte de test (e-mail + mot de passe) aux examinateurs.
   - Sécurité des données : position approximative et précise, photos/vidéos, e-mail, nom/pseudo, contenu
     généré par l'utilisateur, messages (Radio Paddock), identifiants d'appareil (jeton de push) ; données
     chiffrées en transit, suppression possible.
   - Classification du contenu : interactions entre utilisateurs, partage de position, contenu généré par
     l'utilisateur (signalement et modération présents).
   - Public cible : 13 ans et plus (pas destiné aux enfants).

### 4. Premier build et premier envoi
```bash
npx eas-cli@latest build -p android --profile production
```
Le **tout premier** fichier `.aab` doit être importé à la main dans la Play Console (Tests internes) : l'API
de Google refuse l'envoi automatique tant qu'aucune version n'existe. Ensuite :
```bash
npx eas-cli@latest submit -p android --profile production --latest
```
(compte de service Play Console avec accès « Publier » ; clé JSON enregistrée en
`google-play-service-account.json`).

### 5. Test fermé puis production
Pour un compte développeur **personnel** récent, Google exige un test fermé avec **au moins 12 testeurs inscrits
pendant 14 jours d'affilée** avant d'ouvrir la production. Compte **organisation** : pas d'obligation.

### 6. Après la mise en ligne
- Admin → Réglages → « Lien Google Play » :
  `https://play.google.com/store/apps/details?id=fr.kartrivals.app`.
- Vérifier sur un vrai Android : connexion Google, carte, notifications, photo de profil, vidéo, partage CSV.

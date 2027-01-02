# Synchronisation des chronos du circuit

Un pilote relie son compte client d'un circuit ; ses sessions sont importées dans Kart Rivals sans saisie. Premier
fournisseur : **Apex Timing** (126 circuits reliés, liste dans les migrations
`*_timing_*.sql` ; connexion non testée circuit par circuit). Écrans : *Modifier ma licence → Synchronisation
des chronos* (`src/app/timing/`).

## Comment ça marche

1. Le pilote choisit un circuit compatible (`tracks.timing_provider` + `timing_external_id`).
2. Une WebView **privée**, limitée au portail du fournisseur (`isAllowedApexUrl`), ouvre la page de connexion officielle :
   le pilote se connecte lui-même. L'app ne lit ni mot de passe ni champ de formulaire (testé : `apex-webview.test.mjs`).
3. Dès que la page confirme qu'il est sur **son** profil (`member_config.own_profile === true`, circuit vérifié), la
   lecture démarre sans autre étape : plus d'écran de confirmation. Le consentement est donné avant, par le texte affiché
   sous la page de connexion (ce qui sera lu, rien d'autre).
4. Un script lit le tableau « Mes résultats » page par page (pause entre deux pages, 40 pages maximum), puis
   `buildApexScan` fusionne les pages et rattache les tours de la dernière course. L'écran de progression recouvre la
   WebView : la fenêtre de connexion n'est plus visible.
5. `import_timing_sessions` (SQL) enregistre les sessions sans doublon (clé = identifiant de session du fournisseur),
   repère celles déjà validées par ticket (Time Attack) et ignore les lignes illisibles.

Ajouter un fournisseur : un module dans `src/features/timing/providers/` qui produit des `TimingSession`
(`src/features/timing/types.ts`), une valeur de `TimingProviderId`, et le circuit renseigné dans `tracks`.

## Ce que l'on ne fait pas, et pourquoi

- **Aucune lecture côté serveur du portail d'Apex** : son `robots.txt` interdit `/gokarts/` aux robots. Pas de
  synchronisation en arrière-plan ni de notification de nouvelle session tant qu'il n'y a pas d'accès autorisé (API
  Apex « liaison logiciel externe », offre Premium du circuit).
- **Aucun chrono certifié** : la lecture se fait sur le téléphone, le serveur ne peut pas la contrôler. Les sessions
  importées sont `verification = 'self_reported'`. `provider_verified` est réservé à un futur connecteur serveur ;
  aucune fonction appelable par l'app ne peut l'écrire.
- **Classement : après contrôle** (migration `…111_timing_leaderboard.sql`). Un temps importé n'alimente les records du
  circuit (`lap_times_private`, source `timing_import`, mention « Importé » dans l'app) que s'il est `approved` :
  1. *Plausibilité automatique* : plus de 10 % plus rapide que le meilleur temps des autres pilotes → `rejected`
     (`implausible`), rétablissable par un admin.
  2. *Validation des places du haut* : un temps qui entrerait dans le top 5 du circuit → `pending` (`top_rank`) jusqu'à
     l'accord d'un admin (écran **Admin → Chronos importés**). Sur un circuit qui a moins de 5 autres pilotes, tout attend.
  3. *Signalement* : « Signaler ce temps » sur la fiche du circuit ; 3 pilotes différents le remettent en `pending`
     (`reported`). Le pilote signalé ne voit pas qui a signalé.
  Un temps déjà saisi par ticket Time Attack n'est jamais compté deux fois. **L'ELO n'en dépend pas** (il ne vient que
  des matchs entre pilotes). Ce n'est pas une certification : un pilote déterminé peut envoyer de faux temps, les
  garde-fous les rendent rares et visibles. La vraie solution reste l'accès autorisé du circuit (API Apex).
- **Interrupteurs** (migration `…112_timing_controls.sql`) : `timing_providers.enabled` (par fournisseur) et
  `tracks.timing_sync_enabled` (par circuit), réglables dans **Admin → Synchronisation des chronos**. Coupés, la liaison et
  l'import sont refusés côté serveur. À couper tant qu'un accord du fournisseur manque, ou si le portail change.
- **Un compte chronométrage = un compte Kart Rivals** par circuit (index unique sur fournisseur + centre + membre, hors
  liaisons coupées). La liaison doit viser le circuit et l'identifiant de centre enregistrés par l'équipe. Le staff peut
  **suspendre** une liaison (ses temps sortent des records, plus d'import), la rétablir, ou la **transférer** à un autre
  compte ; chaque intervention est au journal admin.
- **Rien des autres pilotes** : le classement d'une session (noms, temps) n'est jamais importé.
- **Pas de session conservée** : la WebView est en mode privé ; « Actualiser » demande donc de se reconnecter.

## Import depuis le mail de résultats

Pour les circuits qui envoient les chronos par e-mail (écran **Mes chronos par mail**, `src/app/chronos/`). Le pilote
choisit une capture (lue par l'Edge Function `timing-email-ocr`, OCR.space, 10 lectures par jour) ou colle le texte,
vérifie les tours, puis enregistre. `features/chronos/parse.ts` ne retient une ligne que si S1 + S2 + S3 = temps du tour
(sinon elle est signalée pour correction). Carnet **personnel** (table `chrono_sessions`) : hors classements, records et
ELO. Des autres pilotes, seuls les meilleurs secteurs de la séance sont gardés, sans nom.

À ajouter à la politique de confidentialité avant la mise en production : la capture est transmise à OCR.space pour
lecture (elle peut contenir les noms d'autres pilotes et l'adresse e-mail du destinataire) et n'est pas conservée par
Kart Rivals.

## Données importées

Par session : date, intitulé, catégorie de kart, position, meilleur tour, et, quand le fournisseur les donne, nombre et
temps de chaque tour (uniquement la dernière course, côté Apex). Rien n'est déduit ni inventé.

## Paragraphe à ajouter à la politique de confidentialité (kartrivals.fr/confidentialite)

> **Synchronisation des chronos de circuit.** Si tu relies ton compte client d'un circuit (par exemple un circuit équipé
> d'Apex Timing), tu te connectes sur la page officielle du circuit : Kart Rivals n'a jamais accès à ton mot de passe et
> ne le conserve pas. Avec ton accord, l'application lit tes propres résultats sur cette page (date et nom de la session,
> catégorie de kart, position, meilleur temps et, lorsqu'ils existent, temps de chaque tour) et les enregistre sur ton
> compte Kart Rivals pour alimenter ton historique. Nous ne récupérons aucune donnée des autres pilotes. Ces chronos sont
> affichés comme « importés » : ils ne sont pas certifiés. Tu peux couper la liaison à tout moment depuis
> « Synchronisation des chronos » ; tu choisis alors de conserver ou de supprimer les chronos importés. Ils sont aussi
> supprimés avec ton compte. Base légale : ton consentement.

## Avant la mise en production

- [ ] Accord ou, au minimum, vérification écrite d'Apex Timing que la lecture par le pilote de son propre profil est
      acceptée (conditions d'utilisation du portail). Le message de demande d'accès partenaire est à envoyer.
- [ ] Test sur téléphone (iOS et Android) avec un vrai compte. Vérifié jusqu'ici : la lecture du tableau, sur le vrai
      HTML d'un centre ; les scripts de la WebView (profil, pagination, tours), dans Chromium sur une page simulée qui
      reproduit la structure d'Apex. **Jamais vérifié** : la WebView sur un téléphone, la connexion réelle et le chemin
      « Espace personnel → profil ».
- [ ] Nouveau build natif (EAS) : `react-native-webview` est un module natif, donc pas d'envoi par mise à jour à
      distance seule ; la politique de version d'exécution (`fingerprint`) changera.
- [ ] Publier le paragraphe de confidentialité ci-dessus.
- [ ] Prévoir un interrupteur à distance (comme `time_attack_enabled`) si la page d'Apex change et casse la lecture.
- [ ] Renseigner `tracks.timing_provider` / `timing_external_id` pour les autres circuits Apex, un par un, une fois
      leur identifiant de centre vérifié.

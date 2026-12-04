# Kart Rivals

Application mobile iOS / Android pour pilotes de karting amateurs : se trouver, se défier
sur des circuits locaux, valider les résultats à deux et grimper au classement ELO.

## Stack

- Expo (SDK 58) + Expo Router + TypeScript
- Supabase : Auth, PostgreSQL + PostGIS, Realtime, Edge Functions
- TanStack Query, React Hook Form, Zod

## Mode hors ligne

Sur un circuit, le réseau est souvent mauvais : le cache TanStack Query est gardé sur le téléphone
(`src/lib/query-client.ts`, `PersistQueryClientProvider` + AsyncStorage, 3 jours). Au lancement, les dernières données
reçues s'affichent tout de suite, puis se rafraîchissent si le réseau répond. Une requête qui échoue faute de réseau fait
passer l'appli « hors ligne » : les requêtes se mettent en pause en gardant leurs données (pas d'écran d'erreur), une
pastille « Hors ligne » s'affiche (`src/components/offline-banner.tsx`) et une sonde vers Supabase vérifie le réseau toutes
les 15 s et au retour au premier plan. Les actions ne sont jamais mises en file d'attente : sans réseau elles échouent tout
de suite avec « Pas de réseau ». Ne sont pas gardés : outils d'administration, liens signés, codes et recherches
(`src/lib/offline-rules.ts`). Le cache est effacé à la déconnexion et à chaque nouvelle version ou mise à jour OTA. Aucun
module natif : la fonctionnalité part en mise à jour OTA.

## Suivi des plantages

Sans outil tiers : les erreurs JavaScript partent dans la table `app_errors` de Supabase (migration
`20261231000104_app_errors.sql`, module `src/lib/crash-reporting.ts`). Sont captés les écrans qui plantent
(`ErrorBoundary` du layout racine, qui propose « Réessayer ») et les erreurs non gérées (`ErrorUtils`), y compris celles
qui ferment l'appli : chaque erreur est d'abord gardée sur le téléphone et part au lancement suivant si l'envoi n'a pas pu
se faire. Joints : écran ouvert, version, mise à jour OTA, système et modèle, pilote connecté. Le panel admin (« Plantages »,
admins appli) regroupe les erreurs identiques, montre les dernières occurrences avec leur pile d'appels, et un groupe se
marque corrigé ; il revient s'il se reproduit. Une alerte part aux admins appli à la première apparition d'un plantage (ou
à son retour). Garde-fous : 60 erreurs par heure et par pilote, conservation 90 jours. Rien n'est envoyé en développement
ni en mode démo. Limites : les plantages natifs et les promesses rejetées sans `catch` ne sont pas captés, et les piles
d'appels pointent vers le code compilé (pas de source maps). Aucun module natif : la fonctionnalité part en OTA.

## Tests

- `npm test` : tests unitaires (lanceur intégré de Node 22, sans dépendance) — import des résultats PRL
  (`src/features/prl/results-utils.test.mjs`), lecture des tickets Time Attack et règles d'horaire
  (`supabase/functions/_shared/test/ticket.test.mjs`), API Discord. Lancés par la CI « Vérifier l'application ».
- `npm run test:db` : tests SQL pgTAP (`supabase/tests/*.test.sql`) — moteur ELO (`confirm_match`, facteurs K, égalités,
  contestation, points), validation des tickets (`record_time_attack_ticket` : règle d'or, échéance, ticket ou photo déjà
  utilisés, abandon et vérification manuelle), défis des kartings, suivi des plantages. `scripts/db-test/run.sh` crée une base vide, imite ce que
  Supabase installe (rôles, `auth.uid()`, storage, realtime, pg_net : `scripts/db-test/supabase-stubs.sql`), rejoue toutes
  les migrations puis lance les tests, chacun dans une transaction annulée. Il faut un Postgres 16 local avec PostGIS,
  pgTAP et pg_cron (`shared_preload_libraries = 'pg_cron'`, `cron.database_name = 'kart_rivals_test'`). La CI « Tester la
  base » fait tout cela à chaque pull request qui touche aux migrations ou aux tests.

## Base de données

Migrations dans [`supabase/migrations`](./supabase/migrations) :

| Fichier | Contenu |
| --- | --- |
| `…_init_schema.sql` | tables `tracks`, `profiles`, `challenges`, `matches`, `elo_history` |
| `…_security.sql` | RLS + droits par colonne (l'ELO n'est jamais modifiable par le client) |
| `…_functions.sql` | RPC : `respond_challenge`, `cancel_challenge`, `submit_match_result`, `dispute_match`, `confirm_match` (moteur ELO), `nearby_pilots`, `leaderboard_near` + vue `leaderboard_global` |

Flux d'un défi :

1. A crée un défi (`insert` dans `challenges`) → B l'accepte / refuse (`respond_challenge`).
2. Après la course, un pilote saisit le résultat (`submit_match_result`) — sa validation est implicite.
3. L'autre confirme (`confirm_match`) → l'ELO des deux est recalculé dans la même transaction,
   ou conteste (`dispute_match`) → le résultat peut être ressaisi.

Mode solo « Time Attack » (migration `…_time_attack.sql` + Edge Function `time-attack-ticket`) :

1. Check-in « Je pars rouler » (`start_time_attack`) : l'heure est celle du serveur ; le pilote a 90 min.
2. Le pilote recopie le nom et le meilleur tour imprimés, puis photographie le ticket depuis l'app (appareil photo
   uniquement) → bucket privé `time-attack-tickets` → Edge Function : le texte est lu par OCR (OCR.space, gratuit).
   Contrôles : vrai ticket de chronométrage (≥ 3 temps au tour + vocabulaire du karting), circuit du check-in
   (nom ou ville), nom et temps déclarés présents (sur la même ligne pour une feuille de classement), date et heure
   de session repérées. Un ticket ou une photo ne valide qu'une session, tous pilotes confondus. **L'heure de session du ticket doit être strictement postérieure au check-in**, sinon refus
   (`TICKET_BEFORE_CHECK_IN`). Décision finale sous verrou en SQL (`record_time_attack_ticket`), un ticket ne sert qu'une fois.
3. Sans ticket valide 90 min après le check-in : DNF et −15 ELO (`expire_time_attack_sessions`, pg_cron toutes les 5 min).

Déploiement du backend : la GitHub Action « Déployer Supabase » applique les nouvelles migrations, enregistre
la clé OCR et déploie l'Edge Function à chaque push sur `main` qui touche `supabase/` (ou à la main depuis l'onglet
Actions). Secrets GitHub requis : `SUPABASE_ACCESS_TOKEN` (supabase.com > Account > Access Tokens) et `OCR_SPACE_API_KEY`
(clé gratuite sur ocr.space/ocrapi). Le Time Attack se met en pause sans mise à jour de l'appli depuis
Administration > Réglages de l'appli (table `app_settings`, migration `…_app_settings.sql`) : en pause, les check-in sont
refusés par le serveur et le mode disparaît des menus. `TIME_ATTACK_ENABLED` (`src/features/time-attack/config.ts`) n'est
plus que la valeur par défaut tant que les réglages ne sont pas chargés. Les mêmes réglages portent la maintenance (écran
d'attente pour les pilotes, les admins appli passent) et la version minimale (écran « Mise à jour nécessaire »).

Garage virtuel + boutique (migration `…_user_gear.sql`, écran `src/app/shop.tsx`) :

- **Points** : 200 à l'inscription, puis gagnés en roulant — défi ou course validé +20 (+30 de plus pour le vainqueur du défi ou le 1er de la course, jamais sur une égalité ; migration `…_victory_bonus_winner_only.sql`),
  Time Attack validé +30. Solde `profiles.points`, journal `point_transactions` (alimentés uniquement par des triggers).
- **Catalogue** `gear_items` : 5 slots (casque, combinaison, gants, bottines, protège-côtes), raretés Location / Commun /
  Rare / Épique / Légendaire. Les objets s'achètent en points ou se **gagnent** en atteignant un rang (Argent, Or…).
- **Missions de la semaine** (migration `…_weekly_missions.sql`, carte sur le Paddock) : 3 missions fixes (2 circuits,
  record perso en Time Attack, rejoindre une session) + 1 bonus qui tourne chaque semaine (gagner un défi, 3 résultats,
  partager un chrono, donner un avis). Progression calculée à partir de l'activité (`my_missions`), points récupérés une
  fois par semaine (`claim_mission`, raison `mission`).
- **Collection** `user_items` + **équipement porté** `user_gear` (pas de ligne = équipement de location), modifiés
  uniquement par `buy_gear_item()` et `equip_gear_item()`.
- **Visuels** : SVG génériques et fictifs (aucune marque ni logo) dans `assets/gear/`, générés par
  `node scripts/generate-gear-art.mjs` (à relancer après avoir ajouté un objet, en plus de la ligne SQL).

Dimension sociale (migration `…_social.sql`) :

- **Coéquipiers** (`friendships`) : recherche par @pseudo, demande en attente → acceptée / refusée
  (`send_friend_request`, `respond_friend_request`, `remove_friend`) ; défi et radio en un geste depuis la liste.
- **Écuries** (`teams`, `team_members`, `team_invites`, vue `team_standings`) : nom, tag (2 à 4 caractères, affiché à côté du pseudo), couleur (palette de 10, `update_team_color`), blason (bucket
  `team-logos`) ; Team Principal (créateur, recrute et libère) et Pilotes officiels ; 12 pilotes max, une écurie
  par pilote ; ELO d'écurie = moyenne de ses pilotes.
  Directeur Sportif (nommé par le Team Principal) : recrute, traite les candidatures, libère les Pilotes officiels.
  Recrutement ouvert (`set_team_recruiting`) : annuaire « Écuries qui recrutent », candidatures (`team_applications`,
  `apply_to_team`, `respond_team_application`), 3 candidatures en attente max par pilote.
- **Radio Paddock** (`conversations`, `conversation_members`, `messages`) : 1v1 entre coéquipiers
  (`get_direct_conversation`) et canal de chaque écurie, non-lus via `my_conversations`. Temps réel : canal
  Supabase `radio:<conversation>` sur les INSERT de `messages` filtrés par conversation (RLS appliquée).
  Messages typés (`kind` : texte, partage de défi / course / record / session Time Attack, sondage, photo du bucket
  privé `radio-photos`), sondages (`poll_votes`, `vote_poll`), message épinglé (`pin_message`, staff dans le canal
  d'écurie), « Vu » (`last_read_at` des membres, en temps réel) et « en train d'écrire » (diffusion Realtime, sans table).
- **Bloquer / signaler** (migration `…_safety.sql`) : `block_pilot` / `unblock_pilot` (table `blocks`, visible du seul
  bloqueur) retire la relation de coéquipier ; plus de demande, de défi, d'invitation d'écurie ni de Radio 1v1 entre les
  deux (RLS + triggers, erreur `Pilot unavailable`), le pilote bloqué disparaît des recherches et ses messages d'écurie sont
  masqués côté app. `report` enregistre un signalement de pilote ou de message (motif, précisions) dans `reports`, lisible
  uniquement depuis le tableau de bord Supabase (colonne `status` : open / reviewed / dismissed) ; 20 signalements par jour
  max, un message signalé par 3 pilotes différents est masqué pour tous (`messages.hidden_at`).

Circuits recensés : Maine-et-Loire (49) et Loudun (86) (`…_tracks_49.sql`), Vendée (85, `…_tracks_85.sql`),
Loire-Atlantique (44) et Mayenne (53) (`…_tracks_44_53.sql`), Sarthe (72, `…_tracks_72.sql`), Ille-et-Vilaine (35, `…_tracks_35.sql`), Côtes-d’Armor (22) et Morbihan (56) (`…_tracks_22_56.sql`), Finistère (29, `…_tracks_29.sql`), Normandie (14, 50, 61, 76 ; `…_tracks_normandie.sql`), Hauts-de-France (02, 59, 60, 62, 80 ; `…_tracks_hauts_de_france.sql`), Grand Est (08, 10, 51, 52, 54, 55, 57, 67, 68, 88 ; `…_tracks_grand_est.sql`), Centre-Val de Loire (18, 28, 36, 37, 41, 45 ; `…_tracks_centre_val_de_loire.sql`), Nouvelle-Aquitaine (16, 17, 19, 23, 24, 33, 40, 47, 64, 79, 86, 87 ; `…_tracks_nouvelle_aquitaine.sql`), Occitanie (09, 11, 12, 30, 31, 34, 46, 66, 81, 82 ; `…_tracks_occitanie.sql`), Provence-Alpes-Côte d’Azur (04, 05, 06, 13, 83, 84 ; `…_tracks_paca.sql`), Auvergne-Rhône-Alpes (01, 03, 07, 15, 26, 38, 42, 43, 63, 69, 73, 74 ; `…_tracks_auvergne_rhone_alpes.sql`), Bourgogne-Franche-Comté (21, 25, 39, 58, 70, 71, 89, 90 ; `…_tracks_bourgogne_franche_comte.sql`), Île-de-France (77, 78, 91, 93, 94, 95 ; `…_tracks_ile_de_france.sql`). Onglet Circuits filtrable par département.

Fiches circuit (migration `…_track_pages.sql`, écran `src/app/track/[id].tsx`) :

- **Infos pratiques** sur `tracks` : `description`, `booking_url` (bouton « Réserver une session »), `website`, `phone`,
  `instagram_url`, `facebook_url`, `tiktok_url`, `youtube_url` (adresses en https). Elles se renseignent depuis le tableau
  de bord Supabase (Table Editor > tracks) et apparaissent dans l'app sans mise à jour.
- **Photo principale** (`tracks.cover_url`, migration `…_track_cover.sql`) : en-tête plein cadre de la fiche, envoyée par
  les admins du karting (Gérer la fiche) ; à défaut la plus récente des photos des pilotes, sinon le tracé.
- **Tracé** : image embarquée dans `assets/tracks/` (déclarée dans `src/features/tracks/layouts.ts`, par nom de circuit) ou
  adresse publique dans `tracks.layout_url`.
- **Photos des pilotes** : `track_photos` + bucket public `track-photos` (`<circuit>/<pilote>/…`), 10 photos par jour et par
  pilote, suppression par l'auteur, signalement (`report_track_photo`) et masquage après 3 signalements.

Administration (migration `…_admin.sql`, écrans `src/app/admin/`, bouclier dans le Paddock) :

- **Admin appli** (`app_admins`) : toutes les fiches circuit, admins karting, demandes de gestion, signalements
  (`admin_reports`, `resolve_report` : traiter, rejeter, masquer ou rétablir un message ou une photo) et autres admins
  appli (`set_app_admin`, jamais moins d'un). Le premier se déclare depuis l'app tant qu'aucun admin n'existe
  (`claim_app_admin`).
- **Admin karting** (`track_admins`) : modifie la fiche de son circuit (`update_track_page` : infos, présentation, liens,
  téléphone, position GPS, tracé envoyé dans le bucket public `track-layouts`) et modère ses photos. Un exploitant le
  demande depuis la fiche (`request_track_admin`), un admin appli valide (`respond_track_admin_request`).
- **Panel admin appli** (migration `…_admin_panel.sql`, `src/features/admin/panel.ts`) : tableau de bord (`admin_stats`),
  pilotes (`admin_search_pilots`, `admin_pilot_detail`, `admin_moderate_pilot` : suspension, bannissement, badge vérifié ;
  `admin_set_elo`), circuits (`admin_tracks`, `admin_create_track`, `admin_set_track_hidden`, `admin_merge_tracks`,
  positions approximatives `location_approx`), modération de l'Actu (`admin_content`, `admin_set_content_hidden` :
  publications, commentaires, photos et avis masqués en un geste), statistiques avancées (`admin_activity_map` : carte
  d'activité par département et zones sans karting ; `admin_retention` : fidélité ; export CSV), remontées des pilotes (`track_corrections`, bouton
  « Signaler une erreur » sur la fiche, +20 pts si appliquée), suivi des kartings officiels (`admin_official_tracks`,
  `page_updated_at`), statistiques de sa fiche pour l'exploitant (`track_stats` : visites comptées par `log_track_view`,
  pilotes venus rouler, habitués, intérêt pour ses événements ; écran `admin/track/stats` ;
  récapitulatif du lundi à 9 h en notification, `track_weekly_digest`, réglable par exploitant ; export CSV avec la
  série par jour sur 90 jours, `track_stats_daily` ; réponses publiques de l'exploitant aux avis, `reply_to_review`,
  écran `admin/track/reviews`), tournois
  (`admin_tournaments` : tous les tournois, duels bloqués ou contestés en premier ; `admin_cancel_tournament`,
  `admin_remove_tournament_pilot`, `admin_tournament_walkover`, `admin_set_tournament_official`), écuries
  (`admin_teams` ; `admin_rename_team`, `admin_moderate_team` : blason et message de recrutement ;
  `admin_transfer_team` : nouveau Team Principal ; `admin_dissolve_team`), réglages à distance
  (`admin_update_app_settings` : pause du Time Attack, maintenance, version minimale), points et boutique
  (`admin_pilot_wallet`, `admin_adjust_points`, `admin_grant_item`, `admin_revoke_item`, `admin_set_gear_price`),
  rôle modérateur (`app_moderators`, `set_app_moderator`, `is_app_staff` : signalements, Actu, support, fiche pilote,
  avertissements et notes ; sanctions, ELO, points et réglages restent aux admins appli),
  journal filtrable (`admin_journal` : par auteur, type d'action, pilote, circuit et période, avec export CSV ;
  `resolve_report` laisse une trace),
  fiche pilote : messages signalés avec leur contexte (`admin_reported_messages`, `admin_report_context` : 5 messages
  avant et après, ouvert à la demande depuis un signalement et tracé au journal),
  réinitialisation d'un pseudo ou d'une photo inappropriés (`admin_reset_pilot_profile` + Edge Function
  `admin-reset-profile`, qui efface aussi le fichier du bucket public ; ouvert aux modérateurs sauf sur un admin appli),
  comptes probablement liés (`profile_devices`, `register_device` : identifiant aléatoire d'installation gardé dans le
  trousseau du téléphone ; `admin_linked_accounts` réservé aux admins appli, alerte quand un compte banni et un autre
  partagent un appareil ; conservation 12 mois sauf comptes bannis),
  alertes à l'équipe (`push_on_serious_report` : notification dès un signalement grave ; `team_queue_watch` : rappel
  chaque matin à 9 h des éléments en attente depuis plus de 48 h ; réglage personnel `set_my_team_alerts`),
  recours contre une sanction (`sanction_appeals` : le pilote suspendu ou banni conteste depuis son écran
  `submit_sanction_appeal` ; les admins appli lèvent la sanction ou refusent avec une réponse `admin_resolve_appeal`),
  arbitrage des résultats (`admin_disputes`,
  `admin_resolve_match`, `admin_resolve_race`, `admin_cancel_result` : ELO rendu ; `admin_time_attacks`,
  `admin_review_time_attack` : chronos suspects revus avec le ticket), avertissements avant sanction
  (`pilot_warnings`, `admin_warn_pilot` ; lus en plein écran à l'ouverture via `my_pending_warning`), annonces (`announcements`, bannière dans le Paddock et l'Actu) et journal
  (`admin_actions`). Un compte suspendu ou banni ne crée plus rien (déclencheurs `reject_restricted`) et voit le motif à
  l'ouverture (`my_account_status`) ; banni, il sort des classements et de la recherche.

Agenda & promos des kartings (migration `…_track_events.sql`, écrans `src/app/events.tsx`, `src/app/event/[id].tsx`,
`src/app/admin/event.tsx`) : les admins d'un karting publient événements (endurance, Grand Prix, nocturne, course) et
promos (`save_track_event`, `delete_track_event`). Le code promo n'est pas lisible directement : `reveal_promo` le livre et
compte les pilotes qui l'ont affiché ; « Ça m'intéresse » (`toggle_event_interest`) ; statistiques pour le karting
(`manage_track_events`) ; mise à la une par un admin appli (`set_event_featured`).

Défis sponsorisés des kartings (migration `…_track_bounties.sql`, écrans `src/app/bounty/[id].tsx` et
`src/app/admin/bounty.tsx`, section « Défis du karting » de la fiche circuit et onglet « Défis » de l'agenda) : un admin
karting lance « Bats 42.500 s ce mois-ci » avec un lot (`save_track_bounty` : temps cible, période de 3 mois max, lot,
1 à 100 gagnants ou illimité, code de retrait facultatif ; 5 défis en cours max par circuit ; pas de défi rétroactif ;
une fois commencé, temps, début et nombre de lots sont figés et la fin ne peut que reculer). Seuls les chronos certifiés
comptent : session Time Attack validée sur le circuit, check-in après le début, ticket avant la fin, meilleur tour ≤ temps
cible. Les qualifiés sont recalculés à chaque lecture (`bounty_qualifiers`, `track_bounties_list`) : un chrono annulé après
vérification sort du défi. Classement à l'heure du ticket, un pilote compte une fois ; comptes de démo, bannis et admins du
karting exclus. Les gagnants affichent leur code (`claim_bounty_prize`, jusqu'à 30 jours après la fin, table
`bounty_claims`) et le karting note chaque lot remis (`set_bounty_prize_handed`). Notifications : nouveau défi (pilotes du
circuit ayant accepté les promos), défi réussi (pilote), lot gagné (admins du karting). Un défi avec des qualifiés ne se
supprime plus, sauf par un admin appli (`delete_track_bounty`).

Badges (migration `…_badges.sql`) : « pilote vérifié » pour au moins un Time Attack validé par ticket
(`verified_pilots`, affiché à côté du pseudo) ; « karting officiel » quand la fiche a un admin karting
(`tracks.is_official`, tenu à jour par trigger sur `track_admins`).

Avis et météo (migration `…_track_reviews.sql`) : un avis par pilote et par circuit, notes de 1 à 5 (piste, karts,
accueil, prix) et commentaire (`save_track_review`), moyennes par circuit (`track_ratings`), signalement
(`report_track_review`, masqué après 3) traité dans l'écran Signalements. Météo des circuits outdoor via Open-Meteo
(gratuit, sans clé) avec l'état probable de la piste (sèche, humide, pluie annoncée).

Sessions ouvertes « Je roule samedi » (migration `…_open_sessions.sql`, écrans `src/app/sessions/`) : un pilote
annonce un créneau (`create_open_session` : circuit, date, 2 à 8 places, format, ouverte à tous ou aux coéquipiers et à
l'écurie), les autres le rejoignent (`join_open_session`, `leave_open_session`). À l'heure prévue (pg_cron
`start_due_sessions`, toutes les 5 min) ou sur « Lancer maintenant » (`start_open_session`) : 3 pilotes ou plus → course
avec tous les inscrits, 2 pilotes → défi déjà accepté, 1 pilote → session expirée.

Actualité (migration `…_feed.sql`, onglet `src/app/(tabs)/feed.tsx`, écrans `src/app/feed/`) : publications avec chrono
(temps, catégorie de kart, piste sèche / mouillée, poids), photo ou vidéo (bucket public `feed-media`, vidéo 30 s / 25 Mo recompressée,
lecture `expo-video` si le module natif est présent, sinon navigateur), circuit et texte (`create_post`). Chrono certifié
quand la publication est liée à un Time Attack validé, record s'il égale le record du circuit (toutes sources). Fil
`feed(p_filter)` : tout, coéquipiers, records, certifiés ; j'aime et réactions 🔥 👏 😤 (`toggle_reaction`), commentaires
(`add_comment`), signalement (`report_post`, masqué après 3) traité dans l'écran Signalements.

Notifications push (migration `…_push_notifications.sql`, `src/features/notifications/push.ts`) : à la connexion,
l'appli demande l'autorisation et enregistre le jeton Expo de l'appareil (`push_tokens`, `register_push_token`) ; il est
retiré à la déconnexion. Les envois partent de la base (déclencheurs → `send_push` → service de push d'Expo via `pg_net`) :
défi reçu / accepté / refusé, résultat à confirmer / validé / contesté, invitation et résultats de course, messages Radio
et support (un seul tant que la conversation n'est pas relue), demandes de coéquipier, invitations et candidatures
d'écurie, pilote qui rejoint une session, commentaire sur une publication, record du circuit battu (« 👑 Ton record est
tombé », à l'ancien détenteur, migrations `…_push_lap_record.sql` et `…_lap_records_all_sources.sql`). Toucher la notification ouvre l'écran concerné
(`data.url`). Module natif : nécessite un build (pas d'Expo Go).

Activité en direct Time Attack (iOS, `expo-widgets`, `src/features/time-attack/live-activity.ios.tsx`) : compte à
rebours des 90 min sur l'écran verrouillé et dans la Dynamic Island, démarré au check-in et terminé à la clôture de la
session (chrono validé affiché 10 min). Extension iOS `ExpoWidgetsTarget` (`fr.kartrivals.app.ExpoWidgetsTarget`,
groupe `group.fr.kartrivals.app`) générée par le plugin ; nécessite un build.

Widget « Ma licence » (iOS, `src/features/widgets/pilot-widget.ios.tsx`, déclaré dans `app.json`) : ELO, rang et
progression vers le rang suivant, place nationale et prochain défi (le prochain planifié, sinon celui qui attend une
action du pilote). Petit et moyen formats sur l'écran d'accueil, rectangulaire et en ligne sur l'écran verrouillé.
Mis à jour par l'appli à chaque changement de profil, de classement ou de défi ; vidé à la déconnexion. Toucher le
widget ouvre le défi. Même extension que l'activité en direct ; nécessite un build.

Classement Time Attack (migration `…_time_attack_leaderboard.sql`, onglet Podium, mode « Time Attack ») : par
circuit (circuit favori en premier), le meilleur tour certifié par ticket de chaque pilote, avec l'écart au premier
(`time_attack_tracks`, `time_attack_leaderboard` ; démo et bannis exclus).

Records du tour (migration `…_lap_records_all_sources.sql`, vue `lap_times_private`) : un seul record par circuit,
calculé sur tous les chronos validés (défis quel que soit le format, courses de groupe, Time Attack), comptes de démo
exclus. Utilisé par la fiche circuit, le profil, la liste des circuits, le badge « Record » de l'Actu et la notification
« Ton record est tombé ».

Progression par circuit (migration `…_lap_progress.sql`, `src/features/lap-progress/`) : courbe des chronos validés du
pilote (défis, courses de groupe, Time Attack) sur chaque circuit, plus rapide = plus haut, avec la phrase d'accroche
« −1,2 s en 2 mois sur Inwall Kart » (premier chrono → record). Sur l'accueil et sa propre fiche (un circuit à choisir)
et sur la fiche d'un circuit. `my_lap_progress()` ne renvoie que les chronos du pilote connecté.

ELO : départ à 1000, K = 40 pendant les 10 premiers matchs, 24 ensuite, 16 au-delà de 1850.
Rangs : Novice < 1100 ≤ Bronze < 1250 ≤ Argent < 1400 ≤ Or < 1550 ≤ Platine < 1700 ≤ Diamant < 1850 ≤ Légende.

## Démarrer

```bash
npm install
cp .env.example .env              # renseigner l'URL et la clé anon Supabase
npx supabase login
npx supabase link --project-ref <TON_PROJECT_REF>
npx supabase db push              # applique les migrations
npx supabase gen types typescript --linked > src/types/database.types.ts
npx expo start
```

Mode démo (interface avec des données d'exemple, sans compte ni réseau) :

```bash
EXPO_PUBLIC_DEMO_MODE=true npx expo start
# démo qui commence par la création de licence :
EXPO_PUBLIC_DEMO_MODE=true EXPO_PUBLIC_DEMO_ONBOARDING=true npx expo start
```

## Design system

Direction « Motorsport / Gaming Premium », tout est centralisé dans [`src/theme/index.ts`](./src/theme/index.ts) :

- **Couleurs** : fond `#161920` (jamais de noir pur), cartes `#212631`, accent Volt `#DEFF00` réservé aux actions
  principales et aux onglets actifs (texte `#161920` dessus), texte `#FFFFFF` / `#8A95A5`, bordures 1px
  `rgba(255, 255, 255, 0.08)`.
- **Typo** : Oswald (condensée, majuscules) pour les titres et les gros chiffres, Inter pour le texte. Le composant
  `Text` choisit la bonne famille à partir de la graisse demandée : utiliser `fontWeight`, jamais `fontFamily` Inter à la main.
- **Formes** : boutons 6 px avec double barre oblique, cartes 12 px, étiquettes 4 px ; pas d'ombres ni de formes ovales.
- **Texture** : fibre de carbone à 3 % sur le fond des écrans (`CarbonBackdrop`, tuile `assets/images/carbon.png`).

## Structure

```
src/
  app/            routes Expo Router : (auth) connexion, onboarding, (tabs) Licence / Défis / Pilotes / Classement
  components/     UI partagée (ui/ : Button, Card, Input, Screen, Segmented, Icon…)
  features/       logique par domaine (auth, profile, challenges, nearby, leaderboard) : hooks TanStack Query + composants
  lib/            client Supabase, données de démo
  theme/          couleurs, espacements, rangs
  types/          modèles partagés
```

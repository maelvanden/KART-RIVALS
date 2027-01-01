export type RankTier = 'novice' | 'bronze' | 'argent' | 'or' | 'platine' | 'diamant' | 'legende';
export type ChallengeStatus = 'pending' | 'accepted' | 'declined' | 'cancelled' | 'expired' | 'completed';
export type RaceFormat = 'position' | 'lap_time';

export type Profile = {
  id: string;
  username: string;
  avatar_url: string | null;
  kart_number: number | null;
  home_track_id: string | null;
  elo: number;
  rank: RankTier;
  wins: number;
  losses: number;
  draws: number;
  matches_played: number;
  is_discoverable: boolean;
  /** Notifications promos et événements des kartings : null tant que le pilote n'a pas répondu. */
  promo_push: boolean | null;
  home_track: Track | null;
  race_count: number;
  race_wins: number;
  race_podiums: number;
};

export type Track = { id: string; name: string; city: string };

/** Circuit complet avec coordonnées (vue tracks_map). */
export type TrackDetails = Track & {
  address: string | null;
  postal_code: string | null;
  region: string | null;
  is_indoor: boolean;
  length_m: number | null;
  kart_power: string | null;
  is_verified: boolean;
  lat: number;
  lng: number;
  /** Fiche complète (renseignée par l'équipe depuis le tableau de bord). */
  description?: string | null;
  booking_url?: string | null;
  website?: string | null;
  phone?: string | null;
  instagram_url?: string | null;
  facebook_url?: string | null;
  tiktok_url?: string | null;
  youtube_url?: string | null;
  layout_url?: string | null;
  /** Fiche tenue par au moins un admin karting (exploitant validé). */
  is_official?: boolean;
  /** Photo principale en haut de la fiche. */
  cover_url?: string | null;
};

/** Photo d'un circuit postée par un pilote (bucket public track-photos). */
export type TrackPhoto = {
  id: string;
  track_id: string;
  author_id: string;
  path: string;
  width: number | null;
  height: number | null;
  caption: string | null;
  created_at: string;
  /** Adresse de l'image (publique, ou locale en démo). */
  url: string;
  author?: Pick<Profile, 'username'> | null;
};

export type TrackLeaderboardEntry = Pick<Profile, 'id' | 'username' | 'elo' | 'rank'> & {
  wins: number;
  matches: number;
};

export type PilotMatch = {
  match_id: string;
  confirmed_at: string;
  opponent_id: string;
  opponent_username: string;
  track_name: string;
  format: RaceFormat;
  outcome: 'win' | 'loss' | 'draw';
  elo_delta: number | null;
};

export type MatchStatus = 'awaiting_confirmation' | 'confirmed' | 'disputed';

export type Match = {
  id: string;
  submitted_by: string;
  status: MatchStatus;
  winner_id: string | null;
  challenger_position: number | null;
  opponent_position: number | null;
  challenger_best_lap_ms: number | null;
  opponent_best_lap_ms: number | null;
  challenger_confirmed_at: string | null;
  opponent_confirmed_at: string | null;
  dispute_reason: string | null;
};

export type Challenge = {
  id: string;
  challenger_id: string;
  opponent_id: string;
  status: ChallengeStatus;
  format: RaceFormat;
  scheduled_at: string | null;
  message: string | null;
  created_at: string;
  expires_at: string;
  challenger: Pick<Profile, 'id' | 'username' | 'elo' | 'rank'>;
  opponent: Pick<Profile, 'id' | 'username' | 'elo' | 'rank'>;
  track: Track;
  match: Match | null;
  /** Duel d'un tableau de tournoi (pas d'égalité, abandon au lieu d'annulation). */
  tournament_id?: string | null;
};

export type NearbyPilot = Pick<Profile, 'id' | 'username' | 'avatar_url' | 'elo' | 'rank' | 'wins' | 'losses'> & {
  distance_km: number;
};

export type LeaderboardEntry = Pick<Profile, 'id' | 'username' | 'avatar_url' | 'elo' | 'rank' | 'wins' | 'losses'> & {
  position: number;
};

/** Classement de saison : ELO gagné pendant le trimestre. */
export type SeasonEntry = LeaderboardEntry & { season_elo: number; season_matches: number };

export type EloPoint = { delta: number; elo_after: number; created_at: string; match_id?: string };

export type HeadToHead = {
  my_wins: number;
  their_wins: number;
  draws: number;
  matches: number;
  elo_net: number;
  last_played_at: string | null;
  last_outcome: 'win' | 'loss' | 'draw' | null;
  last_track: string | null;
  /** Circuit et format du dernier duel (revanche). Absents tant que la migration 96 n'est pas appliquée. */
  last_track_id?: string | null;
  last_format?: RaceFormat | null;
};

/** Statistiques brutes (pilot_badge_stats) à partir desquelles les badges sont calculés. */
export type BadgeStats = {
  matches: number;
  wins: number;
  best_streak: number;
  current_streak: number;
  tracks_raced: number;
  lap_time_matches: number;
  peak_elo: number;
  giant_kills: number;
  crowned_tracks: string[];
} & TrophyStats;

/** Statistiques des trophées de course, de Time Attack, de records et de tournoi (pilot_trophy_stats). */
export type TrophyStats = {
  race_wins: number;
  race_podiums: number;
  /** Circuits où le pilote a roulé, tous modes confondus. */
  tracks_all: number;
  time_attack_validated: number;
  records_held: number;
  tournaments_won: number;
  /** Fins de saison dans le top 3, et à la 1re place (season_results). */
  season_podiums: number;
  season_titles: number;
};

export type TrackLapRecord = {
  position: number;
  pilot_id: string;
  username: string;
  avatar_url: string | null;
  rank: RankTier;
  lap_ms: number;
  set_at: string;
  /** D'où vient le chrono : 'challenge', 'race', 'time_attack' ou 'timing_import' (importé du circuit, non certifié). */
  source?: string | null;
  source_id?: string | null;
};

export type PilotLapRecord = {
  track_id: string;
  track_name: string;
  lap_ms: number;
  set_at: string;
  position: number;
  pilots: number;
};

/** Un chrono validé du pilote connecté (défi, course de groupe ou Time Attack), pour sa courbe de progression. */
export type LapProgressPoint = {
  track_id: string;
  track_name: string;
  lap_ms: number;
  driven_at: string;
  source: 'challenge' | 'race' | 'time_attack';
};

/** Circuit qui a au moins un chrono Time Attack validé (sélecteur du classement Time Attack). */
export type TimeAttackTrack = { track_id: string; track_name: string; city: string | null; pilots: number; best_lap_ms: number };

/** Ligne du classement Time Attack d'un circuit : le meilleur tour certifié de chaque pilote. */
export type TimeAttackLeaderboardEntry = Pick<Profile, 'username' | 'avatar_url' | 'rank'> & {
  position: number;
  pilot_id: string;
  lap_ms: number;
  set_at: string;
  sessions: number;
  /** Meilleur tour importé du circuit (non certifié par ticket). */
  imported?: boolean;
};

export type TrackRecord = { track_id: string; lap_ms: number; username: string };

export type RaceStatus = 'open' | 'awaiting_confirmation' | 'confirmed' | 'disputed' | 'cancelled';
export type RaceEntryStatus = 'invited' | 'accepted' | 'declined';

export type RaceEntry = {
  pilot_id: string;
  status: RaceEntryStatus;
  position: number | null;
  best_lap_ms: number | null;
  confirmed_at: string | null;
  pilot: Pick<Profile, 'id' | 'username' | 'avatar_url' | 'elo' | 'rank'>;
};

export type Race = {
  id: string;
  organizer_id: string;
  scheduled_at: string | null;
  format: RaceFormat;
  message: string | null;
  status: RaceStatus;
  submitted_at: string | null;
  confirmed_at: string | null;
  dispute_reason: string | null;
  created_at: string;
  track: Track;
  entries: RaceEntry[];
};

export type TimeAttackStatus = 'on_track' | 'pending_review' | 'validated' | 'dnf' | 'rejected';

export type TimeAttackSession = {
  id: string;
  status: TimeAttackStatus;
  /** Heure du check-in, prise par le serveur. */
  check_in_at: string;
  /** check_in_at + 90 min : au-delà, la session passe en DNF. */
  deadline_at: string;
  /** Heure de session lue sur le ticket validé. */
  ticket_at: string | null;
  best_lap_ms: number | null;
  validated_at: string | null;
  rejection_count: number;
  /** Tickets lus par l'OCR pour cette session (10 au maximum). */
  ticket_attempts: number;
  last_rejection_code: string | null;
  last_rejected_ticket_at: string | null;
  dnf_at: string | null;
  elo_penalty: number | null;
  /** Vérification manuelle demandée (par le pilote ou d'office à l'échéance). */
  review_requested_at: string | null;
  /** Motif laissé par l'admin en cas de refus ou de DNF après vérification. */
  rejected_reason: string | null;
  track: Track;
};

// ---------- Social : coéquipiers, écuries, Radio Paddock ----------

export type PilotSummary = Pick<Profile, 'id' | 'username' | 'avatar_url' | 'elo' | 'rank'>;

export type FriendshipStatus = 'pending' | 'accepted' | 'declined';

/** Relation avec un autre pilote, vue depuis le pilote connecté. */
export type Friendship = {
  id: string;
  status: FriendshipStatus;
  /** true si c'est moi qui ai envoyé la demande. */
  outgoing: boolean;
  created_at: string;
  pilot: PilotSummary;
};

export type TeamRole = 'team_principal' | 'directeur_sportif' | 'pilote_officiel';

export type TeamMember = { role: TeamRole; joined_at: string; pilot: PilotSummary };

export type Team = {
  id: string;
  name: string;
  tag: string;
  logo_url: string | null;
  /** Couleur de l'écurie (palette TEAM_COLORS). */
  color: string;
  /** Recrutement ouvert : les pilotes sans écurie peuvent postuler. */
  recruiting: boolean;
  recruiting_message: string | null;
  created_at: string;
  /** ELO moyen des pilotes. */
  elo: number;
  /** Place au classement des écuries. */
  position: number;
  members: TeamMember[];
  conversation_id: string | null;
};

export type TeamInvite = {
  id: string;
  created_at: string;
  team: { id: string; name: string; tag: string; logo_url: string | null; color: string };
  invited_by: { username: string } | null;
};

export type Conversation = {
  id: string;
  /** support : conversation du pilote avec l'équipe Kart Rivals. */
  /** tournament : discussion des inscrits d'un tournoi. */
  kind: 'direct' | 'team' | 'support' | 'tournament';
  team_id: string | null;
  title: string;
  tag: string | null;
  avatar_url: string | null;
  other_id: string | null;
  last_message: string | null;
  last_message_at: string | null;
  unread: number;
};

export type ShareType = 'challenge' | 'race' | 'lap_record' | 'time_attack';

/** Carte partagée dans la Radio : défi, course, record du tour ou session Time Attack. */
export type SharePayload = {
  type: ShareType;
  /** Id de l'objet partagé (circuit pour un record). */
  id: string;
  title: string;
  subtitle?: string;
  /** Chiffre mis en avant (chrono, position…). */
  highlight?: string;
};

export type PollPayload = { question: string; options: string[] };

export type ImagePayload = { path: string; width?: number; height?: number };

export type MessageKind = 'text' | 'share' | 'poll' | 'image';

export type Message = {
  id: string;
  conversation_id: string;
  sender_id: string;
  kind: MessageKind;
  /** Texte, ou légende d'une photo ; null pour un partage ou un sondage. */
  body: string | null;
  payload: SharePayload | PollPayload | ImagePayload | null;
  created_at: string;
  /** Masqué pour tous après 3 signalements. */
  hidden_at?: string | null;
  sender?: Pick<Profile, 'username' | 'avatar_url'>;
};

export type ReportReason = 'harassment' | 'spam' | 'cheating' | 'inappropriate' | 'other';

export type PollVote = { message_id: string; profile_id: string; option_index: number };

/** Membre d'une conversation et jusqu'où il a lu (indicateur « Vu »). */
export type ConversationReader = { profile_id: string; last_read_at: string; username: string };

/** Écurie vue de l'extérieur (classement des écuries, page publique). */
export type TeamSummary = Pick<Team, 'id' | 'name' | 'tag' | 'logo_url' | 'color' | 'recruiting' | 'recruiting_message' | 'elo' | 'position'> & {
  member_count: number;
};

export type TeamApplication = {
  id: string;
  team_id: string;
  message: string | null;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  created_at: string;
  applicant: PilotSummary;
  team: Pick<Team, 'id' | 'name' | 'tag' | 'logo_url' | 'color'>;
};

export type TournamentStatus = 'registration' | 'running' | 'completed' | 'cancelled';
export type TournamentSize = 4 | 8 | 16 | 32;

export type TournamentEntry = {
  pilot_id: string;
  seed: number | null;
  joined_at: string;
  pilot: PilotSummary;
};

/** Une case du tableau. round 1 = premier tour ; le dernier round est la finale. */
export type TournamentMatch = {
  id: string;
  round: number;
  slot: number;
  pilot_a: string | null;
  pilot_b: string | null;
  challenge_id: string | null;
  winner_id: string | null;
  /** race : duel validé ; forfeit : abandon ou forfait ; bye : qualifié d'office. */
  outcome: 'race' | 'forfeit' | 'bye' | null;
  decided_at: string | null;
  /** Score du duel validé, recopié sur le tableau (selon le format du tournoi). */
  a_position: number | null;
  b_position: number | null;
  a_best_lap_ms: number | null;
  b_best_lap_ms: number | null;
  /** Échéance du duel (délai par tour), null sans délai. */
  deadline_at: string | null;
};

export type Tournament = {
  id: string;
  organizer_id: string;
  name: string;
  size: TournamentSize;
  format: RaceFormat;
  starts_at: string | null;
  message: string | null;
  status: TournamentStatus;
  champion_id: string | null;
  runner_up_id: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  /** Bannière choisie par l'organisateur (sinon la photo du circuit, sinon un fond par défaut). */
  banner_url: string | null;
  /** Privé : visible et ouvert aux seuls invités. */
  is_private: boolean;
  /** Lot affiché pour le vainqueur. */
  prize: string | null;
  /** Organisé par le karting lui-même (admin de la fiche circuit) : mis en avant, toujours public. */
  is_official: boolean;
  /** true : le tableau se lance tout seul quand il est plein. false : l'organisateur le lance, et un tableau plein
   *  accepte des remplaçants. */
  auto_start: boolean;
  /** Conditions d'entrée : fourchette d'ELO (null = pas de borne). */
  min_elo: number | null;
  max_elo: number | null;
  /** Petite finale : duel pour la 3e place (case « dernier tour, slot 1 » du tableau). */
  third_place: boolean;
  third_place_id: string | null;
  /** Délai pour jouer chaque duel, en jours (null = pas de délai). */
  round_days: number | null;
  /** Clôture des inscriptions : le tableau est tiré automatiquement à cette heure. */
  registration_closes_at: string | null;
  /** Sur place : l'organisateur saisit lui-même les résultats (ELO compté seulement si officiel). */
  on_site: boolean;
  track: Track & { cover_url: string | null };
  entries: TournamentEntry[];
  /** Remplaçants, dans l'ordre d'arrivée. */
  waitlist: { pilot_id: string; joined_at: string; pilot: PilotSummary }[];
  matches: TournamentMatch[];
};

/** Invitation à un tournoi, en attente ou refusée. */
export type TournamentInvite = {
  pilot_id: string;
  invited_by: string;
  status: 'pending' | 'declined';
  created_at: string;
  pilot: PilotSummary;
  inviter: { username: string } | null;
};

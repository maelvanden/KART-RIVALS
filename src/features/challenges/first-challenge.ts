/** Premier défi guidé : réglages par défaut et condition d'affichage (logique pure, testée). */

/** Créneau proposé par défaut : demain à 19 h (heure locale), l'un des créneaux habituels de l'écran de défi. */
export function defaultFirstSlot(now = new Date()): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + 1);
  d.setHours(19);
  return d.getTime();
}

const slotFormat = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', hour: 'numeric' });
/** « demain à 19 h », « samedi à 19 h »… */
export function slotLabel(slot: number, now = new Date()): string {
  const tomorrow = defaultFirstSlot(now);
  if (slot === tomorrow) return 'demain à 19 h';
  const [day, hour] = slotFormat.format(new Date(slot)).split(' ');
  return `${day} à ${hour} h`;
}

/** Circuit du premier défi : le circuit favori du pilote s'il existe, sinon le premier de la liste. */
export function pickFirstTrack(homeTrackId: string | null | undefined, tracks: { id: string }[] | undefined): string | null {
  if (!tracks || tracks.length === 0) return null;
  return tracks.find((t) => t.id === homeTrackId)?.id ?? tracks[0].id;
}

/**
 * Ce que le guide du premier défi affiche à l'accueil :
 *  - 'rivals' : des rivaux à défier ;
 *  - 'invite' : personne à proposer (aucun pilote de son niveau près de lui) : on l'invite à faire venir un ami ;
 *  - null : rien (pilote déjà lancé, ou données pas encore chargées : pas de clignotement).
 * Le guide ne concerne qu'un pilote sans match ni défi en cours.
 */
export function firstChallengeMode(input: {
  matchesPlayed: number;
  openChallenges: number | undefined;
  rivals: number;
  rivalsLoaded: boolean;
}): 'rivals' | 'invite' | null {
  if (input.matchesPlayed !== 0 || input.openChallenges !== 0 || !input.rivalsLoaded) return null;
  return input.rivals > 0 ? 'rivals' : 'invite';
}

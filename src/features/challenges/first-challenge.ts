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

/** Le guide ne s'affiche qu'à un pilote qui n'a encore joué aucun match ni aucun défi en cours, et seulement s'il y a des rivaux à lui proposer. */
export function showFirstChallenge(input: { matchesPlayed: number; openChallenges: number | undefined; rivals: number }): boolean {
  return input.matchesPlayed === 0 && input.openChallenges === 0 && input.rivals > 0;
}

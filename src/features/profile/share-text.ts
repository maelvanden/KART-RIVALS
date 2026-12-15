import type { HeadToHead } from '@/types/models';
import type { EloSummary } from '@/features/profile/elo-stats';

const signed = (n: number) => `${n >= 0 ? '+' : ''}${n}`;

/** Ajoute le lien de la boutique, quand les admins l'ont renseigné. */
export function withStoreLink(message: string, storeUrl: string | null | undefined): string {
  const url = storeUrl?.trim();
  return url ? `${message}\n${url}` : message;
}

/** Texte de partage du bilan d'un face-à-face ; `null` tant qu'ils ne se sont jamais affrontés. */
export function duelShareText(h2h: HeadToHead, rival: string): string | null {
  if (h2h.matches === 0) return null;
  const verdict =
    h2h.my_wins > h2h.their_wins ? 'Je mène le duel' : h2h.my_wins < h2h.their_wins ? `${rival} me mène` : 'Égalité parfaite';
  return `🏁 Face-à-face contre ${rival} : ${h2h.my_wins}–${h2h.their_wins} (${h2h.matches} match${h2h.matches > 1 ? 's' : ''}). ${verdict}, ${signed(h2h.elo_net)} ELO. Une revanche ? Kart Rivals`;
}

/** Texte de partage de la progression ELO sur une période. */
export function eloShareText(s: EloSummary, periodLabel: string): string {
  return `📈 ${signed(s.net)} ELO sur ${periodLabel.toLowerCase()} (${s.matches} match${s.matches > 1 ? 's' : ''}) : je suis à ${s.current}, record ${s.peak}. Kart Rivals`;
}

/** Invitation d'un ami : son pseudo permet de me retrouver dans l'onglet Pilotes une fois l'app installée. */
export function inviteText(username: string): string {
  return `🏁 Viens me défier sur Kart Rivals ! Crée ta licence, puis cherche « ${username} » dans l'onglet Pilotes : on voit qui est le plus rapide sur la piste.`;
}

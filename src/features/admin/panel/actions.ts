import { useQuery } from '@tanstack/react-query';

import { demo } from '@/features/admin/panel/demo-store';
import { rpc } from '@/features/admin/panel/shared';
import { isDemoMode } from '@/lib/demo';

/** Panel admin : dernières actions de l'équipe et leur libellé (journal, accueil du panel). */

export type AdminAction = {
  id: number;
  action: string;
  created_at: string;
  admin: string | null;
  pilot: string | null;
  track: string | null;
  details: Record<string, unknown> | null;
};

/** Journal de démonstration, pour les filtres de l'écran Journal. */
export const demoActionLog = (): AdminAction[] => demo.actions;

export function useAdminRecentActions(enabled: boolean, limit = 30) {
  return useQuery({
    queryKey: ['admin-actions', limit],
    enabled,
    queryFn: async (): Promise<AdminAction[]> => {
      if (isDemoMode) return demo.actions.slice(0, limit);
      return rpc<AdminAction[]>('admin_recent_actions', { p_limit: limit });
    },
  });
}

// Pilotes

/** Libellé lisible d'une action du journal. */
export function actionLabel(a: Pick<AdminAction, 'action' | 'details'>): string {
  const d = a.details ?? {};
  switch (a.action) {
    case 'resolve_match':
    case 'resolve_race': {
      const what = a.action === 'resolve_match' ? 'Défi contesté' : 'Course contestée';
      const verdict = { validate: 'validé', correct: 'corrigé', cancel: 'annulé' }[d.decision as string] ?? 'tranché';
      return `${what} : résultat ${verdict}`;
    }
    case 'cancel_match':
      return 'Défi annulé, ELO rendu';
    case 'cancel_race':
      return 'Course annulée, ELO rendu';
    case 'approve_time_attack':
      return 'Time Attack vérifié et confirmé';
    case 'reject_time_attack':
      return 'Time Attack refusé';
    case 'review_validate_time_attack':
      return 'Ticket vérifié à la main : chrono validé';
    case 'review_dnf_time_attack':
      return 'Ticket vérifié à la main : DNF (−15 ELO)';
    case 'review_cancel_time_attack':
      return 'Ticket vérifié à la main : annulé sans pénalité';
    case 'track_correction':
      return `Remontée ${d.decision === 'applied' ? 'appliquée (+20 pts)' : 'rejetée'}`;
    case 'warn':
      return `Avertissement n°${d.number ?? '?'}`;
    case 'suspend':
      return `Suspension ${d.days ? `de ${d.days} j` : ''}`.trim();
    case 'unsuspend':
      return 'Suspension levée';
    case 'ban':
      return 'Bannissement';
    case 'unban':
      return 'Bannissement levé';
    case 'revoke_verified':
      return 'Badge vérifié retiré';
    case 'restore_verified':
      return 'Badge vérifié rétabli';
    case 'set_elo':
      return `ELO corrigé ${d.before ?? '?'} → ${d.after ?? '?'}`;
    case 'create_track':
      return 'Circuit créé';
    case 'hide_track':
      return 'Circuit masqué';
    case 'show_track':
      return 'Circuit réaffiché';
    case 'merge_track':
      return `Doublon fusionné${d.merged ? ` (${d.merged})` : ''}`;
    case 'hide_content':
    case 'show_content': {
      const kind = { post: 'Publication', comment: 'Commentaire', photo: 'Photo', review: 'Avis' }[d.kind as string] ?? 'Contenu';
      return `${kind} ${a.action === 'hide_content' ? 'masqué' : 'rétabli'}${d.kind === 'post' || d.kind === 'photo' ? 'e' : ''}${d.excerpt ? ` : « ${d.excerpt} »` : ''}`;
    }
    case 'cancel_tournament':
      return `Tournoi annulé${d.name ? ` : « ${d.name} »` : ''}`;
    case 'remove_tournament_pilot':
      return `Inscription retirée${d.name ? ` de « ${d.name} »` : ''}`;
    case 'tournament_walkover':
      return `Forfait prononcé${d.label ? ` (${d.label})` : ''}${d.winner ? `, ${d.winner} qualifié` : ''}${d.name ? ` · « ${d.name} »` : ''}`;
    case 'tournament_official':
      return `Tournoi passé officiel${d.name ? ` : « ${d.name} »` : ''}`;
    case 'tournament_unofficial':
      return `Statut officiel retiré${d.name ? ` : « ${d.name} »` : ''}`;
    case 'rename_team':
      return `Écurie renommée ${d.before ?? '?'} → ${d.after ?? '?'}`;
    case 'team_remove_logo':
      return `Blason retiré${d.name ? ` : ${d.name}` : ''}`;
    case 'team_clear_message':
      return `Message de recrutement effacé${d.name ? ` : ${d.name}` : ''}${d.excerpt ? ` (« ${d.excerpt} »)` : ''}`;
    case 'transfer_team':
      return `Écurie confiée à un nouveau Team Principal${d.name ? ` : ${d.name}` : ''}${d.before ? `, à la place de ${d.before}` : ''}`;
    case 'dissolve_team':
      return `Écurie dissoute${d.name ? ` : ${d.name}` : ''}${d.members ? ` (${d.members} pilotes)` : ''}`;
    case 'app_settings': {
      const changes = (d.changes ?? {}) as Record<string, { before: unknown; after: unknown }>;
      const labels: Record<string, (after: unknown) => string> = {
        time_attack_enabled: (v) => (v ? 'Time Attack rouvert' : 'Time Attack mis en pause'),
        maintenance: (v) => (v ? 'maintenance activée' : 'maintenance terminée'),
        min_version: (v) => (v ? `version minimale ${v}` : 'version minimale retirée'),
        time_attack_message: () => 'message du Time Attack',
        maintenance_message: () => 'message de maintenance',
        ios_store_url: () => 'lien App Store',
        android_store_url: () => 'lien Google Play',
      };
      const parts = Object.entries(changes).map(([key, c]) => labels[key]?.(c.after) ?? key);
      return `Réglages de l’appli${parts.length > 0 ? ` : ${parts.join(', ')}` : ''}`;
    }
    case 'adjust_points': {
      const amount = Number(d.amount ?? 0);
      return `${amount >= 0 ? 'Points offerts' : 'Points retirés'} : ${amount > 0 ? '+' : '−'}${Math.abs(amount)} (solde ${d.before ?? '?'} → ${d.after ?? '?'})`;
    }
    case 'grant_item':
      return `Objet offert${d.item ? ` : « ${d.item} »` : ''}`;
    case 'revoke_item':
      return `Objet retiré du garage${d.item ? ` : « ${d.item} »` : ''}`;
    case 'set_gear_price':
      return `Prix modifié${d.item ? ` : « ${d.item} »` : ''} ${d.before ?? '?'} → ${d.after ?? '?'} pts`;
    case 'delete_review_reply':
      return `Réponse à un avis retirée${d.excerpt ? ` : « ${d.excerpt} »` : ''}`;
    case 'reset_username':
      return `Pseudo réinitialisé ${d.before ?? '?'} → ${d.after ?? '?'}`;
    case 'reset_avatar':
      return 'Photo de profil retirée';
    case 'view_message_context':
      return 'Contexte d’un message signalé consulté';
    case 'resolve_report': {
      const verdict = d.status === 'dismissed' ? 'rejeté' : 'traité';
      const content = d.hidden === true ? ', contenu masqué' : d.hidden === false ? ', contenu rétabli' : '';
      return `Signalement ${verdict}${content}`;
    }
    case 'appeal_accepted':
      return `Recours accepté : sanction levée${d.kind === 'ban' ? ' (bannissement)' : ''}`;
    case 'appeal_rejected':
      return `Recours refusé${d.kind === 'ban' ? ' (bannissement)' : ''}`;
    case 'add_moderator':
      return 'Nommé modérateur';
    case 'remove_moderator':
      return 'Rôle de modérateur retiré';
    case 'app_error':
      return `Plantage ${d.resolved ? 'marqué corrigé' : 'rouvert'}${d.message ? ` : « ${String(d.message).slice(0, 80)} »` : ''}`;
    case 'announcement':
      return `Annonce ${d.starts_at ? 'programmée' : 'publiée'}${d.region ? ` (${d.region})` : ''}${d.title ? ` : « ${d.title} »` : ''}`;
    default:
      return a.action;
  }
}

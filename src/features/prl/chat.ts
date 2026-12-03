import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { useAuth } from '@/features/auth/auth-provider';
import { socialError } from '@/features/social/errors';
import { demoProfile, isDemoMode } from '@/lib/demo';
import { supabase } from '@/lib/supabase';
import type { PilotSummary } from '@/types/models';

export type PrlChatMessage = {
  id: string;
  author_id: string;
  body: string;
  created_at: string;
  author: Pick<PilotSummary, 'id' | 'username' | 'avatar_url' | 'rank' | 'elo'> | null;
};

/** Longueur maximale d'un message (la base refuse au-delà). */
export const CHAT_MAX = 500;
const CHAT_KEY = ['prl', 'chat'];
const PAGE = 100;

// ---------- Mode démo ----------
const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const demoAuthor = (id: string, username: string, rank: PilotSummary['rank'], elo: number) => ({ id, username, avatar_url: null, rank, elo });
const demoChat: PrlChatMessage[] = [
  { id: 'c3', author_id: 'dp2', body: 'Qui est chaud pour les essais libres avant Spa ?', created_at: minutesAgo(3), author: demoAuthor('dp2', 'Late Braker', 'argent', 1400) },
  { id: 'c2', author_id: 'dp1', body: 'Moi ! Je règle mon setup ce soir.', created_at: minutesAgo(9), author: demoAuthor('dp1', 'Apex Hunter', 'or', 1500) },
  { id: 'c1', author_id: 'dp3', body: 'Bienvenue dans la discussion de la PRL 🏁', created_at: minutesAgo(42), author: demoAuthor('dp3', 'Slipstream', 'bronze', 1300) },
];

/** Derniers messages de la discussion, du plus récent au plus ancien. */
export function usePrlChat() {
  return useQuery({
    queryKey: CHAT_KEY,
    queryFn: async (): Promise<PrlChatMessage[]> => {
      if (isDemoMode) return [...demoChat];
      const { data, error } = await supabase
        .from('prl_chat_messages')
        .select('id, author_id, body, created_at, author:profiles!prl_chat_messages_author_id_fkey (id, username, avatar_url, rank, elo)')
        .order('created_at', { ascending: false })
        .limit(PAGE);
      if (error) throw error;
      return data as unknown as PrlChatMessage[];
    },
  });
}

/** Nouveaux messages et suppressions en direct, tant que l'écran de discussion est ouvert. */
export function usePrlChatRealtime() {
  const client = useQueryClient();
  useEffect(() => {
    if (isDemoMode) return;
    const refresh = () => void client.invalidateQueries({ queryKey: CHAT_KEY });
    const channel = supabase
      .channel('prl-chat')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'prl_chat_messages' }, refresh)
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'prl_chat_messages' }, refresh)
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [client]);
}

export function useSendPrlMessage() {
  const { userId } = useAuth();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (body: string) => {
      const text = body.trim();
      if (!text) return;
      if (isDemoMode) {
        demoChat.unshift({
          id: `c-${Date.now()}`,
          author_id: demoProfile.id,
          body: text,
          created_at: new Date().toISOString(),
          author: demoAuthor(demoProfile.id, demoProfile.username, demoProfile.rank, demoProfile.elo),
        });
        return;
      }
      const { error } = await supabase.from('prl_chat_messages').insert({ author_id: userId!, body: text });
      if (error) throw socialError(error);
    },
    onSuccess: () => client.invalidateQueries({ queryKey: CHAT_KEY }),
  });
}

export function useDeletePrlMessage() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      if (isDemoMode) {
        const i = demoChat.findIndex((m) => m.id === id);
        if (i >= 0) demoChat.splice(i, 1);
        return;
      }
      const { error } = await supabase.from('prl_chat_messages').delete().eq('id', id);
      if (error) throw socialError(error);
    },
    onSuccess: () => client.invalidateQueries({ queryKey: CHAT_KEY }),
  });
}

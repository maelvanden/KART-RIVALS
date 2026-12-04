import { useQueryClient } from '@tanstack/react-query';

import { socialError } from '@/features/social/errors';
import { supabase } from '@/lib/supabase';

/** Outils communs aux modules du panel admin. */

export function useInvalidate(...keys: string[]) {
  const queryClient = useQueryClient();
  return () => keys.forEach((k) => queryClient.invalidateQueries({ queryKey: [k] }));
}

export async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw socialError(error);
  return data as T;
}

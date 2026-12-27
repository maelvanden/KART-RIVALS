import { useMemo } from 'react';

import { useAuth } from '@/features/auth/auth-provider';
import { useGarage } from '@/features/garage/api';
import { driverLook } from '@/features/garage/driver';

/** Le pilote connecté, habillé de son équipement, à asseoir dans le kart. */
export function useDriverLook() {
  const { userId } = useAuth();
  const { data } = useGarage(userId ?? undefined);
  return useMemo(() => driverLook(data?.equipped), [data]);
}

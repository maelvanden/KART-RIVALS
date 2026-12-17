import { requireOptionalNativeModule } from 'expo';

/**
 * iOS : l'activité en direct n'existe que si le module natif ExpoWidgets est dans l'appli.
 * Expo Go ne l'a pas : on charge alors une version vide au lieu de planter au démarrage.
 */
const useLiveActivityImpl: (enabled: boolean) => void = requireOptionalNativeModule('ExpoWidgets')
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports -- chargement seulement si le module natif existe
    require('./live-activity-native').useTimeAttackLiveActivity
  : () => {};

export function useTimeAttackLiveActivity(enabled: boolean) {
  useLiveActivityImpl(enabled);
}

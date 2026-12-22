import { requireOptionalNativeModule } from 'expo';

/**
 * iOS : le widget d'écran d'accueil n'existe que si le module natif ExpoWidgets est dans l'appli.
 * Expo Go ne l'a pas : on charge alors une version vide au lieu de planter au démarrage.
 */
const usePilotWidgetImpl: (enabled: boolean) => void = requireOptionalNativeModule('ExpoWidgets')
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports -- chargement seulement si le module natif existe
    require('./pilot-widget-native').usePilotWidget
  : () => {};

export function usePilotWidget(enabled: boolean) {
  usePilotWidgetImpl(enabled);
}

import { Platform, Share } from 'react-native';

import { useAppSettings } from '@/features/settings/app-settings';
import { withStoreLink } from '@/features/profile/share-text';

/** Ouvre la feuille de partage du système, avec le lien de la boutique de la plateforme si les admins l'ont renseigné. */
export function useShare() {
  const settings = useAppSettings().data;
  const storeUrl = Platform.OS === 'ios' ? settings?.ios_store_url : settings?.android_store_url;
  return (message: string) => Share.share({ message: withStoreLink(message, storeUrl) });
}

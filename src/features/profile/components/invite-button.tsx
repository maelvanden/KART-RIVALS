import { Button } from '@/components/ui/button';
import { useMyProfile } from '@/features/profile/api';
import { inviteText } from '@/features/profile/share-text';
import { useShare } from '@/features/profile/use-share';

/** Ouvre la feuille de partage du téléphone avec une invitation à rejoindre Kart Rivals (pseudo + lien de la boutique). */
export function InviteButton({ title = 'Inviter un ami', variant = 'secondary' }: { title?: string; variant?: 'primary' | 'secondary' | 'ghost' | 'quiet' }) {
  const profile = useMyProfile();
  const share = useShare();
  if (!profile.data) return null;
  return <Button title={title} variant={variant} onPress={() => share(inviteText(profile.data!.username))} />;
}

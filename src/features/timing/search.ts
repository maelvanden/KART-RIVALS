type Searchable = { id: string; name: string; city: string | null; postal_code: string | null };

// Sans import : le module reste lisible tel quel par les tests (`node --test`).
const words = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[\s’'–-]+/).filter(Boolean);

/**
 * Circuits compatibles à afficher : ceux dont le nom, la ville ou le code postal contiennent tous les mots tapés (sans
 * tenir compte des accents ni des majuscules), le circuit favori du pilote en tête.
 */
export function searchTimingTracks<T extends Searchable>(tracks: T[], query: string, homeTrackId: string | null): T[] {
  const wanted = words(query);
  const found = tracks.filter((t) => {
    const hay = words(`${t.name} ${t.city ?? ''} ${t.postal_code ?? ''}`).join(' ');
    return wanted.every((w) => hay.includes(w));
  });
  return found.sort((a, b) => Number(b.id === homeTrackId) - Number(a.id === homeTrackId));
}

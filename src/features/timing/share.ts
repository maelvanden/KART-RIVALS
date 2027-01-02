import { splitLap } from '@/features/feed/format';
import { formatLapTime } from '@/lib/format';

/** Ouvre « Publier » avec le chrono du circuit prérempli. Il reste un temps déclaré, jamais « certifié ». */
export function shareLapHref(trackId: string, trackName: string, lapMs: number) {
  const { main, ms } = splitLap(lapMs);
  return {
    pathname: '/feed/new' as const,
    params: { trackId, lap: `${main}${ms}`, caption: `Nouveau record perso à ${trackName} : ${formatLapTime(lapMs)} ⏱️` },
  };
}

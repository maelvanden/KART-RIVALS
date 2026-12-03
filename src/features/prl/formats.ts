/** Listes de choix et libellés des manches PRL (jeux, classes, formats de course et de qualifications). */

export const GAMES = [
  'F1 25',
  'Assetto Corsa',
  'Assetto Corsa Competizione',
  'Le Mans Ultimate',
  'iRacing',
  'Gran Turismo 7',
  'rFactor 2',
  'Automobilista 2',
] as const;

export const CAR_CLASSES = ['F1', 'F2', 'F3', 'GT3', 'GT4', 'GTE', 'Hypercar', 'LMP1', 'LMP2', 'LMP3'] as const;

/** Valeur du sélecteur quand le jeu ou la classe n'est pas dans la liste (texte libre). */
export const OTHER = '__other__';

/** Les jeux F1 ont leurs propres formats de course (tours ou % de distance) et de qualifications. */
export const isF1Game = (game: string | null | undefined) => !!game && /^f1\b/i.test(game.trim());

export const F1_RACE_LENGTHS = [
  { value: 'laps:3', label: '3 tours' },
  { value: 'laps:5', label: '5 tours' },
  { value: 'pct:25', label: '25 %' },
  { value: 'pct:35', label: '35 %' },
  { value: 'pct:50', label: '50 %' },
  { value: 'pct:100', label: '100 %' },
];

export const F1_QUALIFYING = [
  { value: 'f1-q123', label: 'Q1 18 min · Q2 15 min · Q3 12 min' },
  { value: 'f1-long', label: 'Qualifications de 18-20 min' },
  { value: 'f1-1lap', label: 'Qualifications en 1 tour' },
];

/** « laps:5 » → « 5 tours », « pct:35 » → « 35 % de la distance ». */
export function raceLabel(code: string | null | undefined): string | null {
  const m = /^(laps|pct):(\d+)$/.exec(code ?? '');
  if (!m) return null;
  return m[1] === 'laps' ? `${m[2]} tour${Number(m[2]) > 1 ? 's' : ''}` : `${m[2]} % de la distance`;
}

/** « min:20 » → « 20 min », codes F1 → leur libellé. */
export function qualiLabel(code: string | null | undefined): string | null {
  const f1 = F1_QUALIFYING.find((q) => q.value === code);
  if (f1) return f1.label;
  const m = /^min:(\d+)$/.exec(code ?? '');
  return m ? `${m[1]} min` : null;
}

/** Le nombre contenu dans un code « laps:12 » / « min:20 » (pour préremplir un champ), sinon ''. */
export const codeNumber = (code: string | null | undefined, kind: 'laps' | 'min') =>
  new RegExp(`^${kind}:(\\d+)$`).exec(code ?? '')?.[1] ?? '';

type RoundLike = {
  game: string | null;
  car_class: string | null;
  circuit: string | null;
  race_format: string | null;
  quali_format: string | null;
  format: string | null;
};

/** Résumé d'une manche : jeu, classe, circuit d'un côté ; qualifs et course de l'autre (ancien texte libre en repli). */
export function roundSummary(r: RoundLike): { setup: string | null; format: string | null } {
  const setup = [r.game, r.car_class, r.circuit].filter(Boolean).join(' · ') || null;
  const quali = qualiLabel(r.quali_format);
  const race = raceLabel(r.race_format);
  const parts = [quali ? `Qualifs : ${quali}` : null, race ? `Course : ${race}` : null].filter(Boolean);
  return { setup, format: parts.length ? parts.join(' · ') : r.format };
}

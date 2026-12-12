// Faux client Supabase et faux ticket partagés par les tests de time-attack-ticket.
import { fileURLToPath } from 'node:url';
import { loadFunction } from '../../_test/harness.mjs';

export const PILOT = '33333333-3333-4333-8333-333333333333';
export const SESSION = '44444444-4444-4444-8444-444444444444';
export const TRACK = { name: 'Circuit Zeta', city: 'Lyon' };
export const PATH = `${PILOT}/${SESSION}/ticket.jpg`;

/** Date « JJ/MM/AAAA » et heure « HH:MM » à Paris pour un instant donné. */
export function parisStamp(at) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .formatToParts(at).map((x) => [x.type, x.value]));
  return { date: `${p.day}/${p.month}/${p.year}`, time: `${p.hour}:${p.minute}` };
}

/** Texte OCR d'un ticket valide, imprimé à l'instant `printedAt`. */
export function ticketText(printedAt, { name = 'DUPONT', lap = '35.123' } = {}) {
  const { date, time } = parisStamp(printedAt);
  return [
    'KARTING CIRCUIT ZETA LYON',
    `Session course ${date} ${time}`,
    'Pilote   Meilleur tour',
    `${name} Jean ${lap}`,
    'MARTIN Paul 36.456',
    'BLANC Luc 37.001',
  ].join('\n');
}

/** Faux client : l'état est dans `state`, les appels dans `state.calls`. */
export function makeState() {
  return { calls: [], user: { id: PILOT }, session: null, sessionError: null, attempts: 1, file: new Blob(['photo'], { type: 'image/jpeg' }), downloadError: null, record: { ok: true }, recordError: null, attemptError: null };
}

export function makeClient(state) {
  return {
    auth: { getUser: async (token) => { state.calls.push(['getUser', token]); return state.user ? { data: { user: state.user }, error: null } : { data: { user: null }, error: { message: 'bad jwt' } }; } },
    from: (table) => ({ select: () => ({ eq: () => ({ maybeSingle: async () => { state.calls.push(['from', table]); return { data: state.session, error: state.sessionError }; } }) }) }),
    rpc: async (name, args) => {
      state.calls.push(['rpc', name, args]);
      if (name === 'register_ticket_attempt') return { data: state.attempts, error: state.attemptError };
      return { data: state.record, error: state.recordError };
    },
    storage: { from: (bucket) => ({ download: async (path) => { state.calls.push(['download', bucket, path]); return state.downloadError ? { data: null, error: state.downloadError } : { data: state.file, error: null }; } }) },
  };
}

export const load = (state, env = {}) =>
  loadFunction(
    fileURLToPath(new URL('../index.ts', import.meta.url)),
    { SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_ROLE_KEY: 'service', OCR_SPACE_API_KEY: 'ocr-key', ...env },
    () => makeClient(state),
  );

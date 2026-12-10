// Charge une Edge Function Deno sous Node pour la tester :
//   - `Deno.env` et `Deno.serve` sont simulés (le gestionnaire enregistré est renvoyé) ;
//   - `npm:@supabase/supabase-js@…` est remplacé par un faux `createClient` : chaque test fournit le client simulé.
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';

const STUB = 'kart-test:supabase-js';

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('npm:@supabase/supabase-js')) return { url: STUB, shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === STUB) {
      return {
        format: 'module',
        shortCircuit: true,
        source: 'export const createClient = (...args) => globalThis.__createClient(...args);',
      };
    }
    return next(url, context);
  },
});

/**
 * @param {string} indexPath chemin absolu du index.ts de la fonction
 * @param {Record<string, string>} env variables d'environnement vues par la fonction
 * @param {(url: string, key: string, options?: object) => object} createClient fabrique de clients simulés
 * @returns le gestionnaire HTTP `(Request) => Promise<Response>`
 */
export async function loadFunction(indexPath, env, createClient) {
  let handler;
  globalThis.Deno = { env: { get: (key) => env[key] }, serve: (fn) => { handler = fn; } };
  globalThis.__createClient = createClient;
  await import(pathToFileURL(indexPath).href);
  if (!handler) throw new Error('La fonction n’a pas appelé Deno.serve');
  return handler;
}

/** Requête POST JSON avec jeton Bearer (le jeton peut être omis avec `token: null`). */
export const post = (body, { token = 'tok', raw } = {}) =>
  new Request('https://fn.example/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: raw ?? JSON.stringify(body),
  });

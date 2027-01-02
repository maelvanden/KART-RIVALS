// Edge Function timing-email-ocr : lit le texte d'une capture d'un mail de résultats (OCR.space).
//
// Appel (depuis l'app, utilisateur connecté) : POST { image } (JPEG en base64, 1 Mo maximum).
// Réponse : 200 { text } — 4xx/5xx { code }.
// L'image n'est ni stockée ni journalisée ; le texte est analysé sur le téléphone du pilote.
import { createClient } from 'npm:@supabase/supabase-js@2.117.3';

import { readTicketText } from '../_shared/ocr-space.ts';

const OCR_SPACE_API_KEY = Deno.env.get('OCR_SPACE_API_KEY') ?? '';
/** Quota OCR partagé par tous les pilotes. */
const MAX_SCANS_PER_DAY = 10;
const MAX_BYTES = 1_000_000;

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json(405, { code: 'BAD_REQUEST' });

  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return json(401, { code: 'UNAUTHORIZED' });
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  if (authError || !auth.user) return json(401, { code: 'UNAUTHORIZED' });

  let bytes: Uint8Array<ArrayBuffer>;
  try {
    const { image } = (await req.json()) as { image?: unknown };
    if (typeof image !== 'string' || image.length > (MAX_BYTES * 4) / 3 + 4) return json(400, { code: 'BAD_IMAGE' });
    bytes = Uint8Array.from(atob(image), (c) => c.charCodeAt(0));
  } catch {
    return json(400, { code: 'BAD_IMAGE' });
  }
  // Signature JPEG.
  if (bytes.length > MAX_BYTES || bytes[0] !== 0xff || bytes[1] !== 0xd8) return json(400, { code: 'BAD_IMAGE' });

  if (!OCR_SPACE_API_KEY) return json(503, { code: 'OCR_UNAVAILABLE' });
  const { data: scans, error: scanError } = await admin.rpc('register_chrono_scan', { p_pilot_id: auth.user.id });
  if (scanError) throw scanError;
  if (typeof scans !== 'number' || scans > MAX_SCANS_PER_DAY) return json(429, { code: 'TOO_MANY_SCANS' });

  try {
    return json(200, { text: await readTicketText(new Blob([bytes], { type: 'image/jpeg' }), OCR_SPACE_API_KEY) });
  } catch (e) {
    console.error('ocr error', e);
    return json(503, { code: 'OCR_UNAVAILABLE' });
  }
});

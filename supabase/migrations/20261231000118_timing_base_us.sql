-- Kart Rivals : Base US Karting (Étrechet) devient un circuit compatible avec la synchronisation Apex Timing.
-- Identifiant de centre (670) relevé dans l'adresse de sa page de connexion Apex (`login.php?center=670`).
-- Ne remplace pas un réglage déjà fait dans Admin → Synchronisation des chronos.
update public.tracks set timing_provider = 'apex', timing_external_id = '670'
 where lower(name) = 'base us karting' and city = 'Étrechet' and timing_provider is null
   and not exists (select 1 from public.tracks t where t.timing_provider = 'apex' and t.timing_external_id = '670');
